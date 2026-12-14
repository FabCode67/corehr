import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common"
import type { Prisma, RiskCategory, RiskStatus } from "@prisma/client"

import { isAdminOrHasRole } from "../../common/role-access.util"
import { PrismaService } from "../../prisma/prisma.service"

import type { CreateRiskDto, UpdateRiskDto } from "./dto/risk.dto"

const DAY = 86_400_000
const COMPLETED = ["VERIFIED", "CLOSED"]
const AWAITING = ["PENDING_VERIFICATION", "COMPLETED_BY_EMPLOYEE"]

const level = (rating: number) => (rating >= 15 ? "HIGH" : rating >= 8 ? "MEDIUM" : "LOW")

@Injectable()
export class RiskService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAccess(actingEmployeeId: string) {
    if (!(await isAdminOrHasRole(this.prisma, actingEmployeeId, "RISK_MANAGER"))) {
      throw new ForbiddenException("Only a Risk Manager or an HR administrator can view this.")
    }
  }

  // ==== Workforce risk dashboard ===================================================

  /**
   * Department risk score (0-100) = attrition (max 30) + vacancies (max 20) +
   * training gap (max 25) + open conduct cases (max 15) + expiring
   * certifications (max 10). HIGH >= 50, MEDIUM >= 25, otherwise LOW.
   */
  async dashboard(actingEmployeeId: string) {
    await this.assertAccess(actingEmployeeId)
    const now = new Date()
    const yearAgo = new Date(now.getTime() - 365 * DAY)
    const in90 = new Date(now.getTime() + 90 * DAY)

    const [departments, positions, activeEmployees, exits, assignments, cases, grievances, certs, register, clearances] = await Promise.all([
      this.prisma.department.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
      this.prisma.position.findMany({ where: { isActive: true }, select: { id: true, title: true, departmentId: true, employees: { where: { employmentStatus: "ACTIVE" }, select: { employeeNumber: true } } } }),
      this.prisma.employee.findMany({ where: { employmentStatus: "ACTIVE" }, select: { position: { select: { departmentId: true } } } }),
      this.prisma.employee.findMany({ where: { employmentStatus: "EXIT", exitDate: { gte: yearAgo } }, select: { position: { select: { departmentId: true } } } }),
      this.prisma.courseAssignment.findMany({ where: { isMandatory: true, status: { not: "REJECTED" } }, select: { departmentId: true, status: true, dueDate: true } }),
      this.prisma.disciplinaryCase.findMany({ where: { status: { notIn: ["CLOSED", "DRAFT"] } }, select: { employee: { select: { position: { select: { departmentId: true } } } } } }),
      this.prisma.grievance.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
      this.prisma.employeeCertification.findMany({ where: { expiryDate: { not: null, lte: in90 }, employee: { employmentStatus: "ACTIVE" } }, select: { employee: { select: { position: { select: { departmentId: true } } } } } }),
      this.prisma.riskRegisterEntry.findMany({ where: { status: { not: "CLOSED" } }, orderBy: { updatedAt: "desc" } }),
      this.prisma.exitClearanceFormAssignment.count({ where: { status: "PENDING", dueDate: { lt: now } } }),
    ])

    type Acc = { headcount: number; exits: number; positions: number; vacant: number; assigned: number; completed: number; overdue: number; cases: number; certs: number }
    const acc = new Map<string, Acc>()
    const get = (id: string | null | undefined): Acc => {
      const key = id ?? "unassigned"
      let row = acc.get(key)
      if (!row) acc.set(key, (row = { headcount: 0, exits: 0, positions: 0, vacant: 0, assigned: 0, completed: 0, overdue: 0, cases: 0, certs: 0 }))
      return row
    }
    for (const e of activeEmployees) get(e.position?.departmentId).headcount += 1
    for (const e of exits) get(e.position?.departmentId).exits += 1
    const vacantPositions: { title: string; departmentId: string }[] = []
    for (const p of positions) {
      const r = get(p.departmentId)
      r.positions += 1
      if (p.employees.length === 0) {
        r.vacant += 1
        vacantPositions.push({ title: p.title, departmentId: p.departmentId })
      }
    }
    for (const a of assignments) {
      const r = get(a.departmentId)
      r.assigned += 1
      if (COMPLETED.includes(a.status)) r.completed += 1
      else if (!AWAITING.includes(a.status) && a.dueDate && a.dueDate < now) r.overdue += 1
    }
    for (const c of cases) get(c.employee.position?.departmentId).cases += 1
    for (const c of certs) get(c.employee.position?.departmentId).certs += 1

    const name = new Map(departments.map((d) => [d.id, d.name]))
    const rows = [...acc.entries()]
      .filter(([id, r]) => id !== "unassigned" && (r.headcount > 0 || r.positions > 0))
      .map(([id, r]) => {
        const attritionRate = r.headcount + r.exits === 0 ? 0 : (r.exits / Math.max(r.headcount, 1)) * 100
        const vacancyRatio = r.positions === 0 ? 0 : r.vacant / r.positions
        const trainingPercent = r.assigned === 0 ? null : Math.round((r.completed / r.assigned) * 100)
        const score = Math.round(
          Math.min(attritionRate, 30) +
            vacancyRatio * 20 +
            (trainingPercent === null ? 0 : ((100 - trainingPercent) / 100) * 25) +
            (Math.min(r.cases, 5) / 5) * 15 +
            (Math.min(r.certs, 5) / 5) * 10
        )
        return {
          departmentId: id,
          departmentName: name.get(id) ?? "Unknown",
          headcount: r.headcount,
          exitsLast12Months: r.exits,
          attritionRate: Math.round(attritionRate * 10) / 10,
          vacantPositions: r.vacant,
          totalPositions: r.positions,
          trainingCompliancePercent: trainingPercent,
          overdueTraining: r.overdue,
          openConductCases: r.cases,
          expiringCertifications: r.certs,
          riskScore: score,
          riskLevel: score >= 50 ? "HIGH" : score >= 25 ? "MEDIUM" : "LOW",
        }
      })
      .sort((a, b) => b.riskScore - a.riskScore)

    const open = register.filter((r) => r.status !== "ACCEPTED")
    return {
      generatedAt: now.toISOString(),
      methodology:
        "Department score (0-100) = attrition (max 30) + vacant positions (max 20) + mandatory-training gap (max 25) + open conduct cases (max 15) + certifications expiring within 90 days (max 10). High is 50 or more, Medium is 25 or more.",
      kpis: {
        highRiskDepartments: rows.filter((r) => r.riskLevel === "HIGH").length,
        mediumRiskDepartments: rows.filter((r) => r.riskLevel === "MEDIUM").length,
        vacantPositions: vacantPositions.length,
        openConductCases: cases.length,
        openGrievances: grievances,
        overdueExitClearances: clearances,
        overdueMandatoryTraining: rows.reduce((s, r) => s + r.overdueTraining, 0),
        expiringCertifications: certs.length,
        openRegisterRisks: open.length,
        highRegisterRisks: open.filter((r) => r.likelihood * r.impact >= 15).length,
      },
      departments: rows,
      vacantPositions: vacantPositions.slice(0, 30).map((p) => ({ title: p.title, departmentName: name.get(p.departmentId) ?? "Unknown" })),
      topRegisterRisks: open
        .map((r) => ({ id: r.id, title: r.title, category: r.category, status: r.status, rating: r.likelihood * r.impact, level: level(r.likelihood * r.impact) }))
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 5),
    }
  }

  // ==== Risk register ================================================================

  async list(actingEmployeeId: string, params: { status?: RiskStatus; category?: RiskCategory }) {
    await this.assertAccess(actingEmployeeId)
    const where: Prisma.RiskRegisterEntryWhereInput = { ...(params.status ? { status: params.status } : {}), ...(params.category ? { category: params.category } : {}) }
    const rows = await this.prisma.riskRegisterEntry.findMany({ where, orderBy: { updatedAt: "desc" } })
    return this.decorate(rows)
  }

  async create(actingEmployeeId: string, dto: CreateRiskDto) {
    await this.assertAccess(actingEmployeeId)
    const row = await this.prisma.riskRegisterEntry.create({
      data: {
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        category: dto.category,
        departmentId: dto.departmentId || null,
        likelihood: dto.likelihood,
        impact: dto.impact,
        ownerId: dto.ownerId || null,
        mitigation: dto.mitigation?.trim() || null,
        status: dto.status ?? "OPEN",
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        createdById: actingEmployeeId,
      },
    })
    return (await this.decorate([row]))[0]
  }

  async update(actingEmployeeId: string, id: string, dto: UpdateRiskDto) {
    await this.assertAccess(actingEmployeeId)
    const existing = await this.prisma.riskRegisterEntry.findUnique({ where: { id } })
    if (!existing) throw new NotFoundException("Risk not found")
    const row = await this.prisma.riskRegisterEntry.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId || null } : {}),
        ...(dto.likelihood !== undefined ? { likelihood: dto.likelihood } : {}),
        ...(dto.impact !== undefined ? { impact: dto.impact } : {}),
        ...(dto.ownerId !== undefined ? { ownerId: dto.ownerId || null } : {}),
        ...(dto.mitigation !== undefined ? { mitigation: dto.mitigation.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate ? new Date(dto.dueDate) : null } : {}),
      },
    })
    return (await this.decorate([row]))[0]
  }

  async remove(actingEmployeeId: string, id: string) {
    await this.assertAccess(actingEmployeeId)
    await this.prisma.riskRegisterEntry.deleteMany({ where: { id } })
    return { success: true }
  }

  /** Adds department / owner names and the computed rating. */
  private async decorate(rows: Awaited<ReturnType<PrismaService["riskRegisterEntry"]["findMany"]>>) {
    const deptIds = [...new Set(rows.map((r) => r.departmentId).filter((v): v is string => Boolean(v)))]
    const ownerIds = [...new Set(rows.map((r) => r.ownerId).filter((v): v is string => Boolean(v)))]
    const [depts, owners] = await Promise.all([
      deptIds.length ? this.prisma.department.findMany({ where: { id: { in: deptIds } }, select: { id: true, name: true } }) : [],
      ownerIds.length ? this.prisma.employee.findMany({ where: { employeeNumber: { in: ownerIds } }, select: { employeeNumber: true, firstName: true, lastName: true } }) : [],
    ])
    const dn = new Map(depts.map((d) => [d.id, d.name]))
    const on = new Map(owners.map((o) => [o.employeeNumber, `${o.firstName} ${o.lastName}`.trim()]))
    return rows.map((r) => ({
      ...r,
      rating: r.likelihood * r.impact,
      level: level(r.likelihood * r.impact),
      departmentName: r.departmentId ? (dn.get(r.departmentId) ?? null) : null,
      ownerName: r.ownerId ? (on.get(r.ownerId) ?? r.ownerId) : null,
    }))
  }
}
