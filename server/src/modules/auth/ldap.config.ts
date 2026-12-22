import { readFileSync } from "fs"
import type { ConnectionOptions } from "tls"

/**
 * On-premises Active Directory sign-in settings (see .env.example, section
 * "Active Directory sign-in"). Read once at startup; a misconfiguration in
 * AD mode fails fast with a clear message instead of on someone's login.
 *
 * AUTH_MODE=local (default) keeps NEXA's own passwords. AUTH_MODE=ldap
 * makes AD the password authority for everyone except the emails listed in
 * LDAP_LOCAL_LOGIN_EMAILS (break-glass accounts that keep a NEXA password,
 * so an AD outage can't lock HR out).
 */
export interface LdapConfig {
  urls: string[]
  bindDn: string
  bindPassword: string
  baseDn: string
  /** "mail" (default): AD mail/userPrincipalName ↔ Employee.email.
   *  "employeeID": AD employeeID ↔ Employee.employeeNumber. */
  matchBy: "mail" | "employeeID"
  /** Optional: only members of this group (nested membership counts) may sign in. */
  requiredGroupDn: string | null
  /** Upgrade ldap:// connections with StartTLS. */
  startTls: boolean
  tlsOptions: ConnectionOptions
  timeoutMs: number
  localLoginEmails: Set<string>
}

export type AuthMode = "local" | "ldap"

export function authMode(): AuthMode {
  return (process.env.AUTH_MODE ?? "local").trim().toLowerCase() === "ldap" ? "ldap" : "local"
}

/** True when this email signs in with a NEXA password even in AD mode. */
export function usesLocalPassword(email: string | null | undefined): boolean {
  if (authMode() !== "ldap") return true
  return Boolean(email) && loadLdapConfig().localLoginEmails.has(String(email).trim().toLowerCase())
}

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)

let cached: LdapConfig | null = null

/** Tests only: forget the cached settings so the next call re-reads env. */
export function resetLdapConfigCache() {
  cached = null
}

export function loadLdapConfig(): LdapConfig {
  if (cached) return cached
  const env = process.env
  const missing = ["LDAP_URL", "LDAP_BIND_DN", "LDAP_BIND_PASSWORD", "LDAP_BASE_DN"].filter((k) => !env[k]?.trim())
  if (missing.length) {
    throw new Error(`AUTH_MODE=ldap but ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not set — see .env.example.`)
  }

  const urls = list(env.LDAP_URL)
  const startTls = env.LDAP_STARTTLS === "true"
  const allowInsecure = env.LDAP_ALLOW_INSECURE === "true"
  for (const url of urls) {
    if (!/^ldaps?:\/\//i.test(url)) throw new Error(`LDAP_URL entry "${url}" must start with ldaps:// or ldap://.`)
    // Passwords cross this connection: plain ldap:// is only allowed with
    // StartTLS, or explicitly for a non-production test lab.
    if (/^ldap:\/\//i.test(url) && !startTls) {
      if (!allowInsecure || env.NODE_ENV === "production") {
        throw new Error(`LDAP_URL "${url}" is unencrypted. Use ldaps:// (port 636) or set LDAP_STARTTLS=true.`)
      }
    }
  }

  const tlsOptions: ConnectionOptions = { rejectUnauthorized: env.LDAP_TLS_REJECT_UNAUTHORIZED !== "false" }
  if (env.LDAP_TLS_CA_FILE?.trim()) {
    tlsOptions.ca = [readFileSync(env.LDAP_TLS_CA_FILE.trim())]
  }
  if (tlsOptions.rejectUnauthorized === false && env.NODE_ENV === "production") {
    throw new Error("LDAP_TLS_REJECT_UNAUTHORIZED=false is not allowed in production — set LDAP_TLS_CA_FILE to your domain's CA certificate instead.")
  }

  const matchBy = env.LDAP_MATCH_BY?.trim() === "employeeID" ? "employeeID" : "mail"
  cached = {
    urls,
    bindDn: env.LDAP_BIND_DN!.trim(),
    bindPassword: env.LDAP_BIND_PASSWORD!,
    baseDn: env.LDAP_BASE_DN!.trim(),
    matchBy,
    requiredGroupDn: env.LDAP_REQUIRED_GROUP_DN?.trim() || null,
    startTls,
    tlsOptions,
    timeoutMs: Number(env.LDAP_TIMEOUT_MS) > 0 ? Number(env.LDAP_TIMEOUT_MS) : 5000,
    localLoginEmails: new Set(list(env.LDAP_LOCAL_LOGIN_EMAILS).map((e) => e.toLowerCase())),
  }
  return cached
}
