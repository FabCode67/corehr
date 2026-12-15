import { describe, expect, it } from "vitest"

import { decodeSession } from "@/lib/session"

import { makeToken } from "./helpers"

describe("decodeSession", () => {
  it("returns null when there is no token", async () => {
    expect(await decodeSession(undefined)).toBeNull()
    expect(await decodeSession("")).toBeNull()
  })

  it("decodes a valid token and applies safe defaults", async () => {
    const user = await decodeSession(await makeToken())
    expect(user?.employeeId).toBe("E1")
    expect(user?.role).toBe("staff")
    expect(user?.mustChangePassword).toBe(false)
    expect(user?.roles).toEqual([])
    expect(user?.isDirector).toBe(false)
  })

  it("keeps portal roles from the token", async () => {
    const user = await decodeSession(await makeToken({ roles: ["PROFILE_MANAGER", "RISK_MANAGER"] }))
    expect(user?.roles).toEqual(["PROFILE_MANAGER", "RISK_MANAGER"])
  })

  it("rejects a token signed with a different secret", async () => {
    expect(await decodeSession(await makeToken({}, { secret: "another-secret-another-secret-another" }))).toBeNull()
  })

  it("rejects a tampered token", async () => {
    const token = await makeToken()
    const [h, , s] = token.split(".")
    const forgedPayload = Buffer.from(JSON.stringify({ id: "E1", employeeId: "E1", role: "admin" })).toString("base64url")
    expect(await decodeSession(`${h}.${forgedPayload}.${s}`)).toBeNull()
  })

  it("rejects an expired token", async () => {
    const past = Math.floor(Date.now() / 1000) - 60
    expect(await decodeSession(await makeToken({}, { expiresIn: past }))).toBeNull()
  })

  it("rejects a token with an unknown role", async () => {
    expect(await decodeSession(await makeToken({ role: "superuser" }))).toBeNull()
  })
})
