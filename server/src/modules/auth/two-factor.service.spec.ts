import { JwtService } from "@nestjs/jwt"

import { TwoFactorService } from "./two-factor.service"
import { encryptSecret, generateTotpSecret, hashCode, totpAt } from "./totp.util"

jest.mock("qrcode", () => ({ toDataURL: jest.fn().mockResolvedValue("data:image/png;base64,QR") }))

type Row = Record<string, unknown>

/** Tiny in-memory stand-in for the parts of Prisma this service uses. */
function setup(employee: Row | null) {
  const emp: Row | null = employee && {
    isActive: true,
    twoFactorMethod: null,
    twoFactorSecret: null,
    twoFactorLastStep: null,
    twoFactorFailedAttempts: 0,
    twoFactorLockedUntil: null,
    ...employee,
  }
  const challenges = new Map<string, Row>()
  const key = (w: { employeeNumber_purpose: { employeeNumber: string; purpose: string } }) => `${w.employeeNumber_purpose.employeeNumber}|${w.employeeNumber_purpose.purpose}`
  const prisma = {
    employee: {
      findUnique: jest.fn(async () => emp),
      update: jest.fn(async ({ data }: { data: Row }) => {
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === "object" && "increment" in (v as object)) emp![k] = (emp![k] as number) + (v as { increment: number }).increment
          else emp![k] = v
        }
        return emp
      }),
    },
    twoFactorChallenge: {
      findUnique: jest.fn(async ({ where }: { where: never }) => challenges.get(key(where)) ?? null),
      upsert: jest.fn(async ({ where, create, update }: { where: never; create: Row; update: Row }) => {
        const existing = challenges.get(key(where))
        const row = { id: "c1", createdAt: new Date(), ...(existing ? { ...existing, ...update } : create) }
        challenges.set(key(where), row)
        return row
      }),
      delete: jest.fn(async () => challenges.clear()),
      deleteMany: jest.fn(async () => challenges.clear()),
    },
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  }
  const mailer = { send: jest.fn().mockResolvedValue(undefined) }
  const jwt = new JwtService({ secret: "session-secret" })
  const service = new TwoFactorService(prisma as never, jwt, mailer as never)
  return { service, prisma, mailer, jwt, emp: emp!, challenges }
}

const base = { employeeNumber: "E1", email: "ann@example.com" }

describe("TwoFactorService", () => {
  describe("what happens after a correct password", () => {
    it("asks a user with no 2FA to set it up", async () => {
      const { service } = setup(base)
      const res = await service.beginForEmployee({ ...base, twoFactorMethod: null })
      expect(res).toMatchObject({ twoFactorSetupRequired: true })
    })

    it("asks an authenticator-app user for a code without sending any email", async () => {
      const { service, mailer } = setup(base)
      const res = await service.beginForEmployee({ ...base, twoFactorMethod: "TOTP" })
      expect(res).toMatchObject({ twoFactorRequired: true, method: "TOTP" })
      expect(mailer.send).not.toHaveBeenCalled()
    })

    it("emails a code to an email-method user and stores only its hash", async () => {
      const { service, mailer, challenges } = setup(base)
      const res = await service.beginForEmployee({ ...base, twoFactorMethod: "EMAIL" })
      expect(res).toMatchObject({ twoFactorRequired: true, method: "EMAIL", emailHint: "a**@example.com" })
      const sent = mailer.send.mock.calls[0][0]
      const code = /\b(\d{6})\b/.exec(sent.subject)![1]
      const stored = challenges.get("E1|EMAIL_LOGIN")!
      expect(stored.codeHash).toBe(hashCode(code))
      expect(JSON.stringify(stored)).not.toContain(code)
    })
  })

  describe("challenge tokens", () => {
    it("rejects a token of the wrong kind", async () => {
      const { service } = setup(base)
      const setupToken = service.signToken("E1", "setup")
      await expect(service.verifyLogin(setupToken, "123456")).rejects.toThrow(/expired/i)
    })

    it("rejects a normal session token (different secret)", async () => {
      const { service, jwt } = setup(base)
      const sessionToken = jwt.sign({ sub: "E1", kind: "verify" }) // signed with the session secret
      await expect(service.verifyLogin(sessionToken, "123456")).rejects.toThrow(/expired/i)
    })
  })

  describe("verifying a code at login", () => {
    it("accepts a correct authenticator code once, then rejects replay", async () => {
      const secret = generateTotpSecret()
      const { service, emp } = setup({ ...base, twoFactorMethod: "TOTP", twoFactorSecret: encryptSecret(secret) })
      const token = service.signToken("E1", "verify")
      const code = totpAt(secret, Date.now())

      await expect(service.verifyLogin(token, code)).resolves.toBe("E1")
      expect(emp.twoFactorLastStep).not.toBeNull()
      await expect(service.verifyLogin(token, code)).rejects.toThrow(/incorrect/i)
    })

    it("counts wrong codes and locks the account after five", async () => {
      const secret = generateTotpSecret()
      const { service, emp } = setup({ ...base, twoFactorMethod: "TOTP", twoFactorSecret: encryptSecret(secret) })
      const token = service.signToken("E1", "verify")
      for (let i = 0; i < 5; i++) await expect(service.verifyLogin(token, "000000")).rejects.toThrow(/incorrect/i)
      expect(emp.twoFactorLockedUntil).toBeInstanceOf(Date)
      await expect(service.verifyLogin(token, totpAt(secret, Date.now()))).rejects.toThrow(/too many/i)
    })

    it("accepts the emailed code once and rejects a wrong one", async () => {
      const { service, mailer } = setup({ ...base, twoFactorMethod: "EMAIL" })
      const res = (await service.beginForEmployee({ ...base, twoFactorMethod: "EMAIL" })) as { challengeToken: string }
      const code = /\b(\d{6})\b/.exec(mailer.send.mock.calls[0][0].subject)![1]
      const wrong = code === "000000" ? "111111" : "000000"

      await expect(service.verifyLogin(res.challengeToken, wrong)).rejects.toThrow(/incorrect/i)
      await expect(service.verifyLogin(res.challengeToken, code)).resolves.toBe("E1")
      await expect(service.verifyLogin(res.challengeToken, code)).rejects.toThrow(/expired/i) // single use
    })

    it("rejects an expired emailed code", async () => {
      const { service, challenges } = setup({ ...base, twoFactorMethod: "EMAIL" })
      challenges.set("E1|EMAIL_LOGIN", { id: "c1", codeHash: hashCode("123456"), expiresAt: new Date(Date.now() - 1000), createdAt: new Date() })
      await expect(service.verifyLogin(service.signToken("E1", "verify"), "123456")).rejects.toThrow(/expired/i)
    })

    it("limits the resend button to once a minute", async () => {
      const { service } = setup({ ...base, twoFactorMethod: "EMAIL" })
      const token = service.signToken("E1", "verify")
      await service.beginForEmployee({ ...base, twoFactorMethod: "EMAIL" })
      await expect(service.resendLoginCode(token)).rejects.toThrow(/wait/i)
    })
  })

  describe("first-time setup", () => {
    it("returns a QR code and secret for the authenticator method", async () => {
      const { service } = setup(base)
      const res = await service.setupStart(service.signToken("E1", "setup"), "TOTP")
      expect(res).toMatchObject({ method: "TOTP", qrDataUrl: expect.stringContaining("data:image") })
      expect((res as { secret: string }).secret).toMatch(/^[A-Z2-7]{32}$/)
    })

    it("turns on the authenticator method only after a correct code", async () => {
      const { service, emp, challenges } = setup(base)
      const setupToken = service.signToken("E1", "setup")
      const { secret } = (await service.setupStart(setupToken, "TOTP")) as { secret: string }

      await expect(service.setupConfirm(setupToken, "TOTP", "000000")).rejects.toThrow(/incorrect/i)
      expect(emp.twoFactorMethod).toBeNull()

      await expect(service.setupConfirm(setupToken, "TOTP", totpAt(secret, Date.now()))).resolves.toBe("E1")
      expect(emp.twoFactorMethod).toBe("TOTP")
      expect(typeof emp.twoFactorSecret).toBe("string")
      expect(emp.twoFactorSecret).not.toBe(secret) // stored encrypted
      expect(challenges.size).toBe(0)
    })

    it("turns on the email method after the emailed code is entered", async () => {
      const { service, emp, mailer } = setup(base)
      const setupToken = service.signToken("E1", "setup")
      await service.setupStart(setupToken, "EMAIL")
      const code = /\b(\d{6})\b/.exec(mailer.send.mock.calls[0][0].subject)![1]
      await expect(service.setupConfirm(setupToken, "EMAIL", code)).resolves.toBe("E1")
      expect(emp.twoFactorMethod).toBe("EMAIL")
    })

    it("refuses setup when 2FA is already on", async () => {
      const { service } = setup({ ...base, twoFactorMethod: "EMAIL" })
      await expect(service.setupStart(service.signToken("E1", "setup"), "EMAIL")).rejects.toThrow(/already/i)
    })

    it("reports a clear error when the email cannot be sent", async () => {
      const { service, mailer } = setup(base)
      mailer.send.mockRejectedValue(new Error("smtp down"))
      await expect(service.setupStart(service.signToken("E1", "setup"), "EMAIL")).rejects.toThrow(/could not send/i)
    })
  })

  it("rejects an inactive account", async () => {
    const { service } = setup({ ...base, isActive: false, twoFactorMethod: "TOTP" })
    await expect(service.verifyLogin(service.signToken("E1", "verify"), "123456")).rejects.toThrow(/expired/i)
  })
})
