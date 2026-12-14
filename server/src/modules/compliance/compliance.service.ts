import { ForbiddenException, Injectable } from "@nestjs/common"

import { isAdminOrHasRole } from "../../common/role-access.util"
import { PrismaService } from "../../prisma/prisma.service"

const COMPLETED = ["VERIFIED", "CLOSED"] as const
const AWAITING = ["PENDING_VERIFICATION", "COMPLETED_BY_EMPLOYEE"] as const
const DAY = 86_400_000

@Injectable()
export class ComplianceService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAccess(actingEmployeeId: string) {
    if (!(await isAdminOrHasRole(this.prisma, actingEmployeeId, "COMPLIANCE_MANAGER"))) {
      throw new ForbiddenException("Only a Compliance Manager or an HR administrator can view this.")
    }
  }

  async dashboard(actingEmployeeId: string) {
    await this.assertAccess(actingEmployeeId)
    const now = new Date()
    const in90 = new Date(now.getTime() + 90 * DAY)

    const [assignments, departments, certs, pendingEducation, pendingCertifications, bnrMissing, cases, grievances, clearances] = await Promise.all([
      this.prisma.courseAssignment.findMany({
        where: { isMandatory: true },
        select: { departmentId: true, status: true, dueDate: true },
      }),
      this.prisma.department.findMany({ select: { id: true, name: true } }),
      this.prisma.employeeCertification.findMany({
        where: { expiryDate: { not: null, lte: in90 }, employee: { employmentStatus: "ACTIVE" } },
        orderBy: { expiryDate: "asc" },
        take: 200,
        select: { id: true, name: true, expiryDate: true, employee: { select: { employeeNumber: true, firstName: true, lastName: true } } },
      }),
      this.prisma.employeeEducation.count({ where: { verificationStatus: "PENDING_REVIEW" } }),
      this.prisma.employeeCertification.count({ where: { verificationStatus: "PENDING_REVIEW" } }),
      this.prisma.employee.findMany({
        where: { employmentStatus: "ACTIVE", bnrApprovalRequired: true, bnrApprovalDate: null },
        take: 100,
        select: { employeeNumber: true, firstName: true, lastName: true, position: { select: { title: true } } },
      }),
      this.prisma.disciplinaryCase.groupBy({ by: ["status"], where: { status: { notIn: ["CLOSED", "DRAFT"] } }, _count: { _all: true } }),
      this.prisma.grievance.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
      this.prisma.exitClearanceFormAssignment.findMany({ where: { status: "PENDING" }, select: { dueDate: true } }),
    ])

    const deptName = new Map(departments.map((d) => [d.id, d.name]))
    const byDept = new Map<string, { assigned: number; completed: number; awaiting: number; overdue: number }>()
    let totalAssigned = 0
    let totalCompleted = 0
    let totalOverdue = 0
    for (const a of assignments) {
      if (a.status === "REJECTED") continue
      const key = a.departmentId ?? "unassigned"
      const row = byDept.get(key) ?? { assigned: 0, completed: 0, awaiting: 0, overdue: 0 }
      const done = (COMPLETED as readonly string[]).includes(a.status)
      const awaiting = (AWAITING as readonly string[]).includes(a.status)
      row.assigned += 1
      if (done) row.completed += 1
      else if (awaiting) row.awaiting += 1
      else if (a.dueDate && a.dueDate < now) row.overdue += 1
      byDept.set(key, row)
      totalAssigned += 1
      if (done) totalCompleted += 1
      else if (!awaiting && a.dueDate && a.dueDate < now) totalOverdue += 1
    }
    const trainingByDepartment = [...byDept.entries()]
      .map(([id, r]) => ({
        departmentId: id,
        departmentName: deptName.get(id) ?? "Unassigned",
        ...r,
        percent: r.assigned === 0 ? null : Math.round((r.completed / r.assigned) * 100),
      }))
      .sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101))

    const expired = certs.filter((c) => c.expiryDate && c.expiryDate < now)
    const expiring = certs.filter((c) => c.expiryDate && c.expiryDate >= now)
    const openCases = cases.reduce((s, c) => s + c._count._all, 0)

    return {
      generatedAt: now.toISOString(),
      kpis: {
        mandatoryCompliancePercent: totalAssigned === 0 ? null : Math.round((totalCompleted / totalAssigned) * 100),
        overdueMandatoryTraining: totalOverdue,
        expiredCertifications: expired.length,
        expiringCertifications: expiring.length,
        pendingVerification: pendingEducation + pendingCertifications,
        bnrApprovalMissing: bnrMissing.length,
        openDisciplinaryCases: openCases,
        openGrievances: grievances,
        overdueExitClearances: clearances.filter((c) => c.dueDate < now).length,
      },
      trainingByDepartment,
      certificationAlerts: certs.slice(0, 25).map((c) => ({
        id: c.id,
        name: c.name,
        expiryDate: c.expiryDate,
        expired: Boolean(c.expiryDate && c.expiryDate < now),
        employeeNumber: c.employee.employeeNumber,
        employeeName: `${c.employee.firstName} ${c.employee.lastName}`.trim(),
      })),
      bnrMissing: bnrMissing.slice(0, 25).map((e) => ({
        employeeNumber: e.employeeNumber,
        employeeName: `${e.firstName} ${e.lastName}`.trim(),
        jobTitle: e.position?.title ?? null,
      })),
      caseBreakdown: cases.map((c) => ({ status: c.status, count: c._count._all })),
    }
  }
}
