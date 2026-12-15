import { isAdminOrHasRole } from "./role-access.util"

function prismaWith(employee: unknown) {
  return { employee: { findUnique: jest.fn().mockResolvedValue(employee) } } as never
}

describe("isAdminOrHasRole", () => {
  it("is false for an unknown employee", async () => {
    expect(await isAdminOrHasRole(prismaWith(null), "E1", "PROFILE_MANAGER" as never)).toBe(false)
  })

  it("is false for an inactive employee, even an admin", async () => {
    const p = prismaWith({ isAdmin: true, isActive: false, portalRoles: [] })
    expect(await isAdminOrHasRole(p, "E1", "PROFILE_MANAGER" as never)).toBe(false)
  })

  it("is true for an active HR admin with no portal role", async () => {
    const p = prismaWith({ isAdmin: true, isActive: true, portalRoles: [] })
    expect(await isAdminOrHasRole(p, "E1", "RISK_MANAGER" as never)).toBe(true)
  })

  it("is true when the employee holds one of the roles", async () => {
    const p = prismaWith({ isAdmin: false, isActive: true, portalRoles: [{ role: "COMPLIANCE_MANAGER" }] })
    expect(await isAdminOrHasRole(p, "E1", "COMPLIANCE_MANAGER" as never)).toBe(true)
  })

  it("is false when the employee holds a different role", async () => {
    const p = prismaWith({ isAdmin: false, isActive: true, portalRoles: [{ role: "RISK_MANAGER" }] })
    expect(await isAdminOrHasRole(p, "E1", "PROFILE_MANAGER" as never)).toBe(false)
  })
})
