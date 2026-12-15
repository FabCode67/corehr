import { NextRequest } from "next/server"
import { describe, expect, it } from "vitest"

import { config, middleware } from "@/middleware"

import { makeToken } from "./helpers"

async function run(path: string, claims?: Record<string, unknown> | null) {
  const headers: Record<string, string> = {}
  if (claims !== null && claims !== undefined) headers.cookie = `ps_session=${await makeToken(claims)}`
  const res = await middleware(new NextRequest(`http://localhost:3000${path}`, { headers }))
  const location = res.headers.get("location")
  return { status: res.status, location: location ? new URL(location).pathname + new URL(location).search : null, passes: res.headers.get("x-middleware-next") === "1" }
}

const staff = { role: "staff" }
const admin = { role: "admin" }

describe("middleware: landing and login", () => {
  it("sends a signed-out visitor from / to the login page", async () => {
    expect((await run("/")).location).toBe("/login")
  })

  it("shows the login page to a signed-out visitor", async () => {
    expect((await run("/login")).passes).toBe(true)
  })

  it("sends a signed-in staff user from / and /login to the staff portal", async () => {
    expect((await run("/", staff)).location).toBe("/staff")
    expect((await run("/login", staff)).location).toBe("/staff")
  })

  it("sends a signed-in admin from / and /login to the admin portal", async () => {
    expect((await run("/", admin)).location).toBe("/admin")
    expect((await run("/login", admin)).location).toBe("/admin")
  })

  it("sends a user with a temporary password to change-password", async () => {
    expect((await run("/login", { ...staff, mustChangePassword: true })).location).toBe("/change-password")
  })

  it("treats a forged cookie as signed out", async () => {
    const res = await middleware(new NextRequest("http://localhost:3000/login", { headers: { cookie: "ps_session=garbage" } }))
    expect(res.headers.get("x-middleware-next")).toBe("1")
  })
})

describe("middleware: protected portals", () => {
  it("redirects signed-out users to login and remembers the page", async () => {
    expect((await run("/staff/leave")).location).toBe("/login?next=%2Fstaff%2Fleave")
    expect((await run("/admin")).location).toBe("/login?next=%2Fadmin")
  })

  it("keeps staff out of the admin portal", async () => {
    expect((await run("/admin/employees", staff)).location).toBe("/staff")
  })

  it("lets admins into both portals", async () => {
    expect((await run("/admin", admin)).passes).toBe(true)
    expect((await run("/staff", admin)).passes).toBe(true)
  })

  it("forces a temporary-password user to change it first", async () => {
    expect((await run("/staff", { ...staff, mustChangePassword: true })).location).toBe("/change-password")
  })
})

describe("middleware matcher", () => {
  it("covers the root, login and both portals but not public pages", () => {
    expect(config.matcher).toEqual(expect.arrayContaining(["/", "/login", "/staff/:path*", "/admin/:path*"]))
    expect(config.matcher.some((m: string) => m.startsWith("/jobs") || m.startsWith("/forgot") || m.startsWith("/reset"))).toBe(false)
  })
})
