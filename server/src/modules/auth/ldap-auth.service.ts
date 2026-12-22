import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common"
import { Client, InvalidCredentialsError } from "ldapts"

import { loadLdapConfig, type LdapConfig } from "./ldap.config"

/** What AD tells us about a user whose password it just accepted. */
export interface AdUser {
  dn: string
  sAMAccountName: string | null
  mail: string | null
  userPrincipalName: string | null
  employeeID: string | null
}

/** userAccountControl flag: ACCOUNTDISABLE. */
const UAC_ACCOUNT_DISABLED = 0x2
/** Nested group membership (LDAP_MATCHING_RULE_IN_CHAIN). */
const IN_CHAIN = "1.2.840.113556.1.4.1941"

/** RFC 4515 escaping for a value placed inside an LDAP filter — the typed
 *  username must never be able to change the filter's meaning. */
export function escapeFilterValue(value: string): string {
  return value.replace(/[\\*()\0]/g, (c) => `\\${c.charCodeAt(0).toString(16).padStart(2, "0")}`)
}

/**
 * Turns what the user typed into an AD search filter. Accepts a work email
 * or UPN (jdoe@ncbarwanda.com), a down-level logon name (NCBA\jdoe) or a
 * bare username (jdoe). Only enabled user accounts match.
 */
export function buildUserFilter(identifier: string, requiredGroupDn: string | null): string {
  const raw = identifier.trim()
  const backslash = raw.lastIndexOf("\\")
  const id = escapeFilterValue(backslash >= 0 ? raw.slice(backslash + 1) : raw)
  const match = raw.includes("@") && backslash < 0 ? `(|(mail=${id})(userPrincipalName=${id}))` : `(sAMAccountName=${id})`
  const group = requiredGroupDn ? `(memberOf:${IN_CHAIN}:=${escapeFilterValue(requiredGroupDn)})` : ""
  return `(&(objectCategory=person)(objectClass=user)${match}(!(userAccountControl:1.2.840.113556.1.4.803:=${UAC_ACCOUNT_DISABLED}))${group})`
}

/** Reads an attribute from a search entry ignoring the name's letter case
 *  (directories don't all echo back the casing that was requested). */
const attr = (entry: Record<string, unknown>, name: string): unknown => {
  const values = Object.keys(entry)
    .filter((k) => k.toLowerCase() === name.toLowerCase())
    .map((k) => entry[k])
  // Prefer a filled value: some directories echo requested names back as
  // empty arrays alongside the real (differently-cased) attribute.
  return values.find((v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== "")) ?? values[0]
}

const first = (value: unknown): string | null => {
  const v = Array.isArray(value) ? value[0] : value
  if (v === undefined || v === null) return null
  const text = Buffer.isBuffer(v) ? v.toString("utf8") : String(v)
  return text.trim() || null
}

/**
 * Verifies a user's Windows (AD) password with the standard two-step
 * pattern:
 *   1. bind as the read-only service account and find the user's DN;
 *   2. bind as that DN with the typed password — AD accepts or rejects it
 *      (wrong password, disabled, locked or expired accounts all fail).
 * Passwords are never logged or stored.
 *
 * Returns null for any "wrong credentials" outcome; throws
 * ServiceUnavailableException when no domain controller can be reached, so
 * the user sees "try again shortly" instead of "wrong password".
 */
@Injectable()
export class LdapAuthService {
  private readonly logger = new Logger(LdapAuthService.name)

  async authenticate(identifier: string, password: string): Promise<AdUser | null> {
    // An empty password makes AD perform an "unauthenticated bind", which
    // SUCCEEDS without checking anything. Never send one.
    if (!identifier.trim() || !password) return null

    const config = loadLdapConfig()
    const user = await this.withDirectory(config, async (client) => {
      await client.bind(config.bindDn, config.bindPassword)
      const { searchEntries } = await client.search(config.baseDn, {
        scope: "sub",
        filter: buildUserFilter(identifier, config.requiredGroupDn),
        attributes: ["dn", "sAMAccountName", "mail", "userPrincipalName", "employeeID"],
        sizeLimit: 2,
      })
      // Zero = unknown/disabled/not in the group; more than one = ambiguous
      // (e.g. a shared mail address) — refuse rather than guess.
      if (searchEntries.length !== 1) return null
      const entry = searchEntries[0]
      return {
        dn: entry.dn,
        sAMAccountName: first(attr(entry, "sAMAccountName")),
        mail: first(attr(entry, "mail"))?.toLowerCase() ?? null,
        userPrincipalName: first(attr(entry, "userPrincipalName"))?.toLowerCase() ?? null,
        employeeID: first(attr(entry, "employeeID")),
      } satisfies AdUser
    })
    if (!user) return null

    const passwordOk = await this.withDirectory(config, async (client) => {
      try {
        await client.bind(user.dn, password)
        return true
      } catch (error) {
        if (error instanceof InvalidCredentialsError) return false
        throw error
      }
    })
    return passwordOk ? user : null
  }

  /** Service-account bind + optional user lookup, for the setup check
   *  script (npm run ldap:check). Never takes a user's password. */
  async checkConnection(identifier?: string): Promise<{ url: string; found: AdUser | null }> {
    const config = loadLdapConfig()
    let usedUrl = ""
    const found = await this.withDirectory(config, async (client, url) => {
      usedUrl = url
      await client.bind(config.bindDn, config.bindPassword)
      if (!identifier) return null
      const { searchEntries } = await client.search(config.baseDn, {
        scope: "sub",
        filter: buildUserFilter(identifier, config.requiredGroupDn),
        attributes: ["dn", "sAMAccountName", "mail", "userPrincipalName", "employeeID"],
        sizeLimit: 2,
      })
      const entry = searchEntries[0]
      return entry
        ? {
            dn: entry.dn,
            sAMAccountName: first(attr(entry, "sAMAccountName")),
            mail: first(attr(entry, "mail")),
            userPrincipalName: first(attr(entry, "userPrincipalName")),
            employeeID: first(attr(entry, "employeeID")),
          }
        : null
    })
    return { url: usedUrl, found }
  }

  /**
   * Runs `work` against the first reachable domain controller in LDAP_URL
   * (comma-separated list = failover). Credential errors pass straight
   * through; connection errors move on to the next DC, and if none answer
   * the user gets a 503.
   */
  private async withDirectory<T>(config: LdapConfig, work: (client: Client, url: string) => Promise<T>): Promise<T> {
    let lastError: unknown
    for (const url of config.urls) {
      const secure = url.toLowerCase().startsWith("ldaps://")
      // ldapts opens a TLS socket whenever tlsOptions is given, so pass it
      // only for ldaps://; plain ldap:// is upgraded with StartTLS instead.
      const client = new Client({ url, timeout: config.timeoutMs, connectTimeout: config.timeoutMs, ...(secure ? { tlsOptions: config.tlsOptions } : {}) })
      try {
        if (!secure && config.startTls) await client.startTLS(config.tlsOptions)
        return await work(client, url)
      } catch (error) {
        if (error instanceof InvalidCredentialsError) {
          // Only reachable from the service-account bind (user binds catch
          // it themselves): the service account's password is wrong.
          this.logger.error("AD service account bind was rejected — check LDAP_BIND_DN / LDAP_BIND_PASSWORD.")
          throw new ServiceUnavailableException("Sign-in is temporarily unavailable. Please try again shortly or contact IT.")
        }
        lastError = error
        this.logger.warn(`Domain controller ${url} failed: ${error instanceof Error ? error.message : String(error)}`)
      } finally {
        await client.unbind().catch(() => undefined)
      }
    }
    this.logger.error(`No domain controller reachable (${config.urls.join(", ")}): ${lastError instanceof Error ? lastError.message : String(lastError)}`)
    throw new ServiceUnavailableException("Sign-in is temporarily unavailable. Please try again shortly or contact IT.")
  }
}
