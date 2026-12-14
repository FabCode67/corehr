import type { PortalRole } from "@prisma/client"

import type { PrismaService } from "../prisma/prisma.service"

/** True when the employee is an HR admin, or holds any of the given portal roles. */
export async function isAdminOrHasRole(prisma: PrismaService, employeeNumber: string, ...roles: PortalRole[]): Promise<boolean> {
  const employee = await prisma.employee.findUnique({
    where: { employeeNumber },
    select: { isAdmin: true, isActive: true, portalRoles: { select: { role: true } } },
  })
  if (!employee || !employee.isActive) return false
  return employee.isAdmin || employee.portalRoles.some((r) => roles.includes(r.role))
}
