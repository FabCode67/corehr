import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common"
import type { PortalRole, Prisma } from "@prisma/client"

import { isAdminOrHasRole } from "../../common/role-access.util"
import { PrismaService } from "../../prisma/prisma.service"
import { AuthService } from "../auth/auth.service"

const PAGE_SIZE = 25

/**
 * Profile Manager / Compliance Manager / Risk Manager assignments.
 *
 * The Profile Manager (and, so the very first assignment is possible, any HR
 * admin) grants and revokes roles. Every change is written to RoleChangeLog.
 * Roles reach the session at login (see AuthService.login), so a user must
 * sign in again to see a newly granted role.
 */
@Injectable()
export class PortalRolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService
  ) {}

  async rolesFor(employeeNumber: string) {
    const rows = await this.prisma.employeeRole.findMany({ where: { employeeNumber }, select: { role: true } })
    return rows.map((r) => r.role)
  }

  /** HR admins and Profile Managers only. */
  async assertCanManage(actingEmployeeId: string) {
    if (!(await isAdminOrHasRole(this.prisma, actingEmployeeId, "PROFILE_MANAGER"))) {
      throw new ForbiddenException("Only a Profile Manager or an HR administrator can do this.")
    }
  }

  async directory(actingEmployeeId: string, params: { search?: string; role?: PortalRole; page?: number }) {
    await this.assertCanManage(actingEmployeeId)
    const search = params.search?.trim()
    const where: Prisma.EmployeeWhereInput = {
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: "insensitive" } },
              { lastName: { contains: search, mode: "insensitive" } },
              { employeeNumber: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(params.role ? { portalRoles: { some: { role: params.role } } } : {}),
    }
    const page = Math.max(1, params.page ?? 1)
    const [total, rows] = await Promise.all([
      this.prisma.employee.count({ where }),
      this.prisma.employee.findMany({
        where,
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          employeeNumber: true,
          firstName: true,
          lastName: true,
          email: true,
          isActive: true,
          isAdmin: true,
          employmentStatus: true,
          position: { select: { title: true, department: { select: { name: true } } } },
          portalRoles: { select: { role: true } },
        },
      }),
    ])
    return {
      total,
      page,
      pageSize: PAGE_SIZE,
      data: rows.map((e) => ({
        employeeNumber: e.employeeNumber,
        name: `${e.firstName} ${e.lastName}`.trim(),
        email: e.email,
        isActive: e.isActive,
        isAdmin: e.isAdmin,
        employmentStatus: e.employmentStatus,
        jobTitle: e.position?.title ?? null,
        department: e.position?.department?.name ?? null,
        roles: e.portalRoles.map((r) => r.role),
      })),
    }
  }

  async assign(actingEmployeeId: string, employeeId: string, role: PortalRole) {
    await this.assertCanManage(actingEmployeeId)
    const target = await this.prisma.employee.findUnique({ where: { employeeNumber: employeeId }, select: { employeeNumber: true, isActive: true } })
    if (!target) throw new NotFoundException(`Employee ${employeeId} not found`)
    if (!target.isActive) throw new BadRequestException("Roles can only be given to active employees.")

    const existing = await this.prisma.employeeRole.findUnique({ where: { employeeNumber_role: { employeeNumber: employeeId, role } } })
    if (existing) return { success: true }
    await this.prisma.$transaction([
      this.prisma.employeeRole.create({ data: { employeeNumber: employeeId, role, grantedById: actingEmployeeId } }),
      this.prisma.roleChangeLog.create({ data: { employeeNumber: employeeId, role, action: "GRANTED", performedById: actingEmployeeId } }),
    ])
    return { success: true }
  }

  async revoke(actingEmployeeId: string, employeeId: string, role: PortalRole) {
    await this.assertCanManage(actingEmployeeId)
    const existing = await this.prisma.employeeRole.findUnique({ where: { employeeNumber_role: { employeeNumber: employeeId, role } } })
    if (!existing) return { success: true }

    // Never leave the organisation with no Profile Manager *and* no way to
    // assign one: HR admins can always assign, so this is safe — but stop a
    // Profile Manager locking themselves out by accident.
    if (role === "PROFILE_MANAGER" && employeeId === actingEmployeeId) {
      const me = await this.prisma.employee.findUnique({ where: { employeeNumber: actingEmployeeId }, select: { isAdmin: true } })
      if (!me?.isAdmin) throw new BadRequestException("You can't remove your own Profile Manager role. Ask another Profile Manager or HR.")
    }
    await this.prisma.$transaction([
      this.prisma.employeeRole.delete({ where: { id: existing.id } }),
      this.prisma.roleChangeLog.create({ data: { employeeNumber: employeeId, role, action: "REVOKED", performedById: actingEmployeeId } }),
    ])
    return { success: true }
  }

  async audit(actingEmployeeId: string) {
    await this.assertCanManage(actingEmployeeId)
    const [roleLogs, securityLogs] = await Promise.all([
      this.prisma.roleChangeLog.findMany({ orderBy: { createdAt: "desc" }, take: 150 }),
      this.prisma.securityAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 150 }),
    ])
    const logs = [
      ...roleLogs.map((l) => ({ id: l.id, employeeNumber: l.employeeNumber, role: l.role as string, action: l.action as string, performedById: l.performedById, createdAt: l.createdAt })),
      ...securityLogs.map((l) => ({ id: l.id, employeeNumber: l.employeeNumber, role: "TWO_FACTOR", action: l.action, performedById: l.performedById, createdAt: l.createdAt })),
    ]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 150)
    const ids = [...new Set(logs.flatMap((l) => [l.employeeNumber, l.performedById]))]
    const people = await this.prisma.employee.findMany({ where: { employeeNumber: { in: ids } }, select: { employeeNumber: true, firstName: true, lastName: true } })
    const nameOf = new Map(people.map((p) => [p.employeeNumber, `${p.firstName} ${p.lastName}`.trim()]))
    return logs.map((l) => ({
      id: l.id,
      employeeNumber: l.employeeNumber,
      employeeName: nameOf.get(l.employeeNumber) ?? l.employeeNumber,
      role: l.role,
      action: l.action,
      performedById: l.performedById,
      performedByName: nameOf.get(l.performedById) ?? l.performedById,
      createdAt: l.createdAt,
    }))
  }

  /** Activate or deactivate an account. Deactivating also blocks sign-in (login checks isActive). */
  async setActive(actingEmployeeId: string, employeeId: string, active: boolean) {
    await this.assertCanManage(actingEmployeeId)
    if (employeeId === actingEmployeeId && !active) throw new BadRequestException("You can't deactivate your own account.")
    const target = await this.prisma.employee.findUnique({ where: { employeeNumber: employeeId }, select: { employeeNumber: true } })
    if (!target) throw new NotFoundException(`Employee ${employeeId} not found`)
    await this.prisma.employee.update({ where: { employeeNumber: employeeId }, data: { isActive: active } })
    return { success: true }
  }

  /**
   * Clears someone's two-factor setup (lost phone, changed number…). At their next sign-in they
   * enrol again. Cannot be used on yourself, and is written to the audit log.
   */
  async resetTwoFactor(actingEmployeeId: string, employeeId: string) {
    await this.assertCanManage(actingEmployeeId)
    if (employeeId === actingEmployeeId) throw new BadRequestException("Ask another administrator to reset your two-factor sign-in.")
    const target = await this.prisma.employee.findUnique({ where: { employeeNumber: employeeId }, select: { employeeNumber: true } })
    if (!target) throw new NotFoundException(`Employee ${employeeId} not found`)
    await this.prisma.$transaction([
      this.prisma.employee.update({
        where: { employeeNumber: employeeId },
        data: { twoFactorMethod: null, twoFactorSecret: null, twoFactorLastStep: null, twoFactorEnabledAt: null, twoFactorFailedAttempts: 0, twoFactorLockedUntil: null },
      }),
      this.prisma.twoFactorChallenge.deleteMany({ where: { employeeNumber: employeeId } }),
      this.prisma.securityAuditLog.create({ data: { employeeNumber: employeeId, action: "RESET", performedById: actingEmployeeId } }),
    ])
    return { success: true }
  }

  /** Emails the employee a password-reset link (the same flow as "Forgot password"), so nobody ever sees or sets their password. */
  async sendPasswordReset(actingEmployeeId: string, employeeId: string) {
    await this.assertCanManage(actingEmployeeId)
    const target = await this.prisma.employee.findUnique({ where: { employeeNumber: employeeId }, select: { email: true } })
    if (!target) throw new NotFoundException(`Employee ${employeeId} not found`)
    await this.authService.forgotPassword({ email: target.email })
    return { success: true }
  }
}
