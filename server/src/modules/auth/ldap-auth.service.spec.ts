import { ServiceUnavailableException } from "@nestjs/common"

// ---- ldapts mock: a tiny fake directory -------------------------------------
const directory = {
  serviceDn: "CN=svc-nexa,OU=Service,DC=ncba,DC=local",
  servicePassword: "svc-secret",
  users: [
    { dn: "CN=Jean Mugisha,OU=Staff,DC=ncba,DC=local", password: "Winter2026!", sAMAccountName: "jmugisha", mail: "Jean.Mugisha@ncbarwanda.com", employeeID: "NCBA0042" },
  ],
  unreachable: new Set<string>(),
  lastFilter: "",
}

jest.mock("ldapts", () => {
  class InvalidCredentialsError extends Error {}
  class Client {
    constructor(private readonly opts: { url: string }) {}
    async startTLS() {}
    async bind(dn: string, password: string) {
      if (directory.unreachable.has(this.opts.url)) throw new Error("connect ECONNREFUSED")
      if (dn === directory.serviceDn && password === directory.servicePassword) return
      const user = directory.users.find((u) => u.dn === dn)
      if (user && user.password === password) return
      throw new InvalidCredentialsError("80090308: LdapErr: DSID-0C09044E, data 52e")
    }
    async search(_base: string, opts: { filter: string }) {
      directory.lastFilter = opts.filter
      const m = /\((?:sAMAccountName|mail)=([^)]*)\)/.exec(opts.filter)
      const needle = m?.[1]?.toLowerCase()
      const searchEntries = directory.users
        .filter((u) => u.sAMAccountName.toLowerCase() === needle || u.mail.toLowerCase() === needle)
        .map((u) => ({ dn: u.dn, sAMAccountName: u.sAMAccountName, mail: u.mail, userPrincipalName: u.mail, employeeID: u.employeeID }))
      return { searchEntries, searchReferences: [] }
    }
    async unbind() {}
  }
  return { Client, InvalidCredentialsError }
})

import { buildUserFilter, escapeFilterValue, LdapAuthService } from "./ldap-auth.service"
import { loadLdapConfig, resetLdapConfigCache } from "./ldap.config"

function configure(overrides: Record<string, string> = {}) {
  resetLdapConfigCache()
  Object.assign(process.env, {
    AUTH_MODE: "ldap",
    LDAP_URL: "ldaps://dc01.ncba.local:636,ldaps://dc02.ncba.local:636",
    LDAP_BIND_DN: directory.serviceDn,
    LDAP_BIND_PASSWORD: directory.servicePassword,
    LDAP_BASE_DN: "DC=ncba,DC=local",
    ...overrides,
  })
}

describe("LDAP filter building", () => {
  it("escapes characters that could change the filter", () => {
    expect(escapeFilterValue("a*b(c)d\\e\0")).toBe("a\\2ab\\28c\\29d\\5ce\\00")
  })

  it("never lets a typed value widen the search", () => {
    const filter = buildUserFilter("*)(objectClass=*", null)
    expect(filter).toContain("(sAMAccountName=\\2a\\29\\28objectClass=\\2a)")
    expect(filter).not.toContain("(objectClass=*")
  })

  it("matches email/UPN, DOMAIN\\user and bare usernames", () => {
    expect(buildUserFilter("jean.mugisha@ncbarwanda.com", null)).toContain("(|(mail=jean.mugisha@ncbarwanda.com)(userPrincipalName=jean.mugisha@ncbarwanda.com))")
    expect(buildUserFilter("NCBA\\jmugisha", null)).toContain("(sAMAccountName=jmugisha)")
    expect(buildUserFilter("jmugisha", null)).toContain("(sAMAccountName=jmugisha)")
  })

  it("excludes disabled accounts and can require a group", () => {
    const filter = buildUserFilter("jmugisha", "CN=NEXA Users,OU=Groups,DC=ncba,DC=local")
    expect(filter).toContain("(!(userAccountControl:1.2.840.113556.1.4.803:=2))")
    expect(filter).toContain("(memberOf:1.2.840.113556.1.4.1941:=CN=NEXA Users,OU=Groups,DC=ncba,DC=local)")
  })
})

describe("LdapAuthService.authenticate", () => {
  beforeEach(() => {
    directory.unreachable.clear()
    directory.lastFilter = ""
    configure()
  })

  const service = () => new LdapAuthService()

  it("accepts the right Windows password and returns the AD details", async () => {
    const user = await service().authenticate("NCBA\\jmugisha", "Winter2026!")
    expect(user).toMatchObject({ sAMAccountName: "jmugisha", mail: "jean.mugisha@ncbarwanda.com", employeeID: "NCBA0042" })
  })

  it("rejects a wrong password", async () => {
    await expect(service().authenticate("jmugisha", "wrong")).resolves.toBeNull()
  })

  it("never sends an empty password (AD would accept it unchecked)", async () => {
    await expect(service().authenticate("jmugisha", "")).resolves.toBeNull()
    expect(directory.lastFilter).toBe("")
  })

  it("rejects unknown users", async () => {
    await expect(service().authenticate("nobody", "Winter2026!")).resolves.toBeNull()
  })

  it("fails over to the next domain controller", async () => {
    directory.unreachable.add("ldaps://dc01.ncba.local:636")
    await expect(service().authenticate("jmugisha", "Winter2026!")).resolves.not.toBeNull()
  })

  it("reports 'unavailable', not 'wrong password', when no DC answers", async () => {
    directory.unreachable.add("ldaps://dc01.ncba.local:636")
    directory.unreachable.add("ldaps://dc02.ncba.local:636")
    await expect(service().authenticate("jmugisha", "Winter2026!")).rejects.toBeInstanceOf(ServiceUnavailableException)
  })

  it("refuses unencrypted ldap:// in production", () => {
    configure({ LDAP_URL: "ldap://dc01.ncba.local:389", NODE_ENV: "production", LDAP_ALLOW_INSECURE: "true" })
    expect(() => loadLdapConfig()).toThrow(/unencrypted/)
    process.env.NODE_ENV = "test"
    delete process.env.LDAP_ALLOW_INSECURE
  })
})
