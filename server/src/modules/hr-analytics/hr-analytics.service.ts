import { Injectable } from "@nestjs/common"
import { ContractType, Prisma } from "@prisma/client"

import { PrismaService } from "../../prisma/prisma.service"
import { resolveLeaveEntitlementCategory } from "../leave/leave-balances/leave-entitlement.util"

import {
  buildEmployeeDimensionWhere,
  dateRangeCondition,
  headcountAsOf,
  headcountWhere,
  resolveDateRange,
  resolveReferenceYear,
  type HrAnalyticsFilters,
} from "./hr-analytics-filters.util"

const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25

function ageInYears(dateOfBirth: Date, at: Date = new Date()): number {
  return (at.getTime() - dateOfBirth.getTime()) / MS_PER_YEAR
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * KPI cards and the charts that have no existing analytics service to
 * delegate to (Exit Summary, Employee Demographics, Org Structure,
 * Employee Experience, Band Distribution, Position Fill Rate, Employee
 * Distribution by Department). See HrAnalyticsDelegatedService for the
 * sections that reuse Leave/Performance/Recruitment/Learning's existing
 * analytics services instead.
 *
 * "Total Approved Positions" is read as: every active Position row IS an
 * approved organizational seat (this schema has no separate headcount-
 * planning concept for an already-created Position — WorkforcePlan is
 * future/requested headcount, a different thing). "Filled" = has at least
 * one ACTIVE employee currently assigned to it.
 */
@Injectable()
export class HrAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  // ==== KPI Cards ================================================================

  /** Total Staff Count: active headcount + joiners/exits during the filtered period.
   *  "Compared to previous year" uses filters.year when given (so a user
   *  looking at 2024 sees 2024-vs-2023), otherwise the current calendar year. */
  async totalStaff(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const { from, to } = resolveDateRange(filters)
    const referenceYear = resolveReferenceYear(filters)
    const asOfLastYear = new Date(Date.UTC(referenceYear, 0, 1))
    const joinedRange = dateRangeCondition(from, to)

    const [activeCount, newJoined, exited, activeCountLastYear] = await Promise.all([
      this.prisma.employee.count({ where: headcountWhere(dimensionWhere, filters) }),
      this.prisma.employee.count({
        where: { AND: [dimensionWhere, joinedRange ? { employmentStartDate: joinedRange } : {}] },
      }),
      this.prisma.employee.count({
        where: { AND: [dimensionWhere, { employmentStatus: "EXIT" }, joinedRange ? { exitDate: joinedRange } : {}] },
      }),
      this.prisma.employee.count({
        where: {
          AND: [
            dimensionWhere,
            { employmentStartDate: { lt: asOfLastYear } },
            { OR: [{ employmentStatus: "ACTIVE", exitDate: null }, { exitDate: { gte: asOfLastYear } }] },
          ],
        },
      }),
    ])

    const changePercent = activeCountLastYear === 0 ? null : round1(((activeCount - activeCountLastYear) / activeCountLastYear) * 100)

    return { activeCount, newJoined, exited, changePercent }
  }

  /** Average Employee Age: org-wide, by department, and a 5-year trend.
   *
   *  Fetches the dimension-scoped population once (not once for "currently
   *  active" and again for "every year since" — those two used to be two
   *  separate full-table `findMany`s pulling largely overlapping rows) and
   *  derives both the current snapshot and the historical trend from that
   *  single result set in memory. */
  async averageAge(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const employees = await this.prisma.employee.findMany({
      where: dimensionWhere,
      select: {
        dateOfBirth: true,
        employmentStatus: true,
        employmentStartDate: true,
        exitDate: true,
        position: { select: { department: { select: { id: true, name: true } } } },
      },
    })

    // Same population rules as headcountWhere(), applied in memory to the
    // single fetch above.
    const { from: periodStart, to: periodEnd } = resolveDateRange(filters)
    const asOf = headcountAsOf(filters)
    const activeNow =
      filters.employmentStatus === "EXIT"
        ? employees.filter(
            (e) => e.employmentStatus === "EXIT" && (!periodStart || (e.exitDate && e.exitDate >= periodStart)) && (!periodEnd || (e.exitDate && e.exitDate <= periodEnd))
          )
        : periodEnd
          ? employees.filter(
              (e) => (!e.employmentStartDate || e.employmentStartDate <= periodEnd) && (e.exitDate ? e.exitDate > periodEnd : e.employmentStatus === "ACTIVE")
            )
          : employees.filter((e) => e.employmentStatus === "ACTIVE")
    const overall = activeNow.length === 0 ? null : round1(activeNow.reduce((sum, e) => sum + ageInYears(e.dateOfBirth, asOf), 0) / activeNow.length)

    const byDeptTotals = new Map<string, { name: string; sum: number; count: number }>()
    for (const e of activeNow) {
      const dept = e.position?.department
      const key = dept?.id ?? "unassigned"
      const entry = byDeptTotals.get(key) ?? { name: dept?.name ?? "Unassigned", sum: 0, count: 0 }
      entry.sum += ageInYears(e.dateOfBirth, asOf)
      entry.count += 1
      byDeptTotals.set(key, entry)
    }
    const byDepartment = Array.from(byDeptTotals.entries())
      .map(([departmentId, v]) => ({ departmentId, departmentName: v.name, averageAge: round1(v.sum / v.count) }))
      .sort((a, b) => b.averageAge - a.averageAge)

    // Trend: current average age "as of" each of the last 5 years, computed
    // from employees who were active then (joined by then, hadn't exited yet)
    // — reuses the same fetch above instead of a second full-table query.
    const currentYear = new Date().getFullYear()
    const trendYears = Array.from({ length: 5 }, (_, i) => currentYear - 4 + i)
    const trend = trendYears.map((year) => {
      const asOf = new Date(Date.UTC(year, 11, 31))
      const activeThen = employees.filter((e) => e.employmentStartDate && e.employmentStartDate <= asOf && (!e.exitDate || e.exitDate > asOf))
      return {
        year,
        averageAge: activeThen.length === 0 ? null : round1(activeThen.reduce((sum, e) => sum + ageInYears(e.dateOfBirth, asOf), 0) / activeThen.length),
      }
    })

    return { overall, byDepartment, trend }
  }

  /** Band Distribution — headcount + percent share across every Band.
   *  Counted with a DB-level `groupBy` rather than pulling one row per
   *  employee into Node just to tally them — this table only ever needs the
   *  per-band counts, never the individual rows. */
  async bandDistribution(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const [bands, grouped] = await Promise.all([
      this.prisma.band.findMany({ where: { isActive: true }, orderBy: { rank: "asc" } }),
      this.prisma.employee.groupBy({
        by: ["bandId"],
        where: headcountWhere(dimensionWhere, filters),
        _count: { _all: true },
      }),
    ])

    const total = grouped.reduce((sum, g) => sum + g._count._all, 0)
    const countByBand = new Map<string, number>()
    for (const g of grouped) {
      const key = g.bandId ?? "unassigned"
      countByBand.set(key, (countByBand.get(key) ?? 0) + g._count._all)
    }

    const rows = bands.map((band) => ({
      bandId: band.id,
      bandName: band.name,
      rank: band.rank,
      count: countByBand.get(band.id) ?? 0,
      percent: total === 0 ? 0 : round1(((countByBand.get(band.id) ?? 0) / total) * 100),
    }))
    const unassignedCount = countByBand.get("unassigned") ?? 0
    if (unassignedCount > 0) {
      rows.push({ bandId: "unassigned", bandName: "Unassigned", rank: 9999, count: unassignedCount, percent: round1((unassignedCount / total) * 100) })
    }

    return rows
  }

  /** Attrition Rate = exits during period / average headcount during period. */
  async attritionRate(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const year = resolveReferenceYear(filters)
    const { from, to } = resolveDateRange(filters)

    // Headcount at an instant: started on/before it, not exited before it.
    const rosterAt = (at: Date) =>
      this.prisma.employee.count({
        where: {
          AND: [
            dimensionWhere,
            { OR: [{ employmentStartDate: null }, { employmentStartDate: { lte: at } }] },
            { OR: [{ employmentStatus: "ACTIVE", exitDate: null }, { exitDate: { gte: at } }] },
          ],
        },
      })

    const compute = async (periodFrom: Date, periodTo: Date) => {
      const [exits, startCount, endCount] = await Promise.all([
        this.prisma.employee.count({ where: { AND: [dimensionWhere, { exitDate: { gte: periodFrom, lte: periodTo } }] } }),
        rosterAt(periodFrom),
        rosterAt(periodTo),
      ])
      const average = (startCount + endCount) / 2
      return { exits, rate: average === 0 ? 0 : round2((exits / average) * 100) }
    }

    // A one-sided date range is completed from the reference year rather
    // than silently replaced by the whole calendar year.
    const currentRange = {
      from: from ?? new Date(Date.UTC(year, 0, 1)),
      to: to ?? (filters.dateFrom ? new Date() : new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999))),
    }
    const previousRange = { from: new Date(Date.UTC(year - 1, 0, 1)), to: new Date(Date.UTC(year - 1, 11, 31, 23, 59, 59, 999)) }

    const [current, previous] = await Promise.all([compute(currentRange.from, currentRange.to), compute(previousRange.from, previousRange.to)])

    const exitedEmployees = await this.prisma.employee.findMany({
      where: { AND: [dimensionWhere, { exitDate: { gte: currentRange.from, lte: currentRange.to } }] },
      select: {
        contractType: true,
        bandId: true,
        band: { select: { name: true } },
        branchId: true,
        branch: { select: { name: true } },
        position: { select: { departmentId: true, department: { select: { name: true, functionId: true, function: { select: { name: true } } } } } },
      },
    })

    const groupBy = (items: typeof exitedEmployees, keyOf: (e: (typeof exitedEmployees)[number]) => { key: string; label: string } | null) => {
      const counts = new Map<string, { label: string; count: number }>()
      for (const e of items) {
        const grouped = keyOf(e)
        if (!grouped) continue
        const entry = counts.get(grouped.key) ?? { label: grouped.label, count: 0 }
        entry.count += 1
        counts.set(grouped.key, entry)
      }
      return Array.from(counts.entries()).map(([key, v]) => ({ key, label: v.label, count: v.count })).sort((a, b) => b.count - a.count)
    }

    return {
      rate: current.rate,
      exits: current.exits,
      previousYearRate: previous.rate,
      changePercent: round2(current.rate - previous.rate),
      breakdown: {
        byDepartment: groupBy(exitedEmployees, (e) => (e.position?.department ? { key: e.position.departmentId!, label: e.position.department.name } : null)),
        byFunction: groupBy(exitedEmployees, (e) => (e.position?.department?.function ? { key: e.position.department.functionId!, label: e.position.department.function.name } : null)),
        byBranch: groupBy(exitedEmployees, (e) => (e.branch ? { key: e.branchId!, label: e.branch.name } : null)),
        byContractType: groupBy(exitedEmployees, (e) => (e.contractType ? { key: e.contractType, label: e.contractType } : null)),
        byBand: groupBy(exitedEmployees, (e) => (e.band ? { key: e.bandId!, label: e.band.name } : null)),
      },
    }
  }

  /** Position Fill Rate — org-wide + the "by department" chart in one call. */
  async positionFillRate(filters: HrAnalyticsFilters) {
    // Position has no owner/employee field to run through
    // buildEmployeeDimensionWhere's scope mechanism, so role-scoping is
    // applied directly here: a non-admin is restricted to the department(s)
    // they head, same restriction as everywhere else in this module. An
    // explicit departmentId filter outside that set is intersected away
    // rather than honored — a non-admin can't widen their own scope by
    // picking a different department in the filter bar. A non-admin who
    // heads no department at all (an individual contributor / plain
    // manager) sees zero positions here, since org structure isn't
    // meaningful at the individual level for this particular chart.
    const scopedDepartmentIds =
      filters.scopeAllowAll === false
        ? filters.departmentId && filters.scopeDepartmentIds?.includes(filters.departmentId)
          ? [filters.departmentId]
          : (filters.scopeDepartmentIds ?? [])
        : filters.departmentId
          ? [filters.departmentId]
          : null

    const where = {
      isActive: true,
      ...(scopedDepartmentIds ? { departmentId: { in: scopedDepartmentIds } } : {}),
      ...(filters.positionId ? { id: filters.positionId } : {}),
      ...(filters.unitId ? { unitId: filters.unitId } : {}),
      ...(filters.levelId ? { levelId: filters.levelId } : {}),
      ...(filters.functionId ? { department: { functionId: filters.functionId } } : {}),
    }

    const positions = await this.prisma.position.findMany({
      where,
      select: {
        id: true,
        departmentId: true,
        department: { select: { name: true, functionId: true, function: { select: { name: true } } } },
        unitId: true,
        unit: { select: { name: true } },
        employees: { where: { employmentStatus: "ACTIVE" }, select: { employeeNumber: true } },
      },
    })

    const total = positions.length
    const filled = positions.filter((p) => p.employees.length > 0).length
    const fillRate = total === 0 ? 0 : round1((filled / total) * 100)

    const byDept = new Map<string, { name: string; filled: number; total: number }>()
    const byUnit = new Map<string, { name: string; filled: number; total: number }>()
    const byFunction = new Map<string, { name: string; filled: number; total: number }>()
    for (const p of positions) {
      const isFilled = p.employees.length > 0
      const deptEntry = byDept.get(p.departmentId) ?? { name: p.department.name, filled: 0, total: 0 }
      deptEntry.total += 1
      if (isFilled) deptEntry.filled += 1
      byDept.set(p.departmentId, deptEntry)

      if (p.unitId) {
        const unitEntry = byUnit.get(p.unitId) ?? { name: p.unit?.name ?? "Unknown", filled: 0, total: 0 }
        unitEntry.total += 1
        if (isFilled) unitEntry.filled += 1
        byUnit.set(p.unitId, unitEntry)
      }

      const fnEntry = byFunction.get(p.department.functionId) ?? { name: p.department.function.name, filled: 0, total: 0 }
      fnEntry.total += 1
      if (isFilled) fnEntry.filled += 1
      byFunction.set(p.department.functionId, fnEntry)
    }

    const toRows = (m: Map<string, { name: string; filled: number; total: number }>, idKey: string) =>
      Array.from(m.entries())
        .map(([id, v]) => ({ [idKey]: id, name: v.name, filled: v.filled, total: v.total, fillRate: v.total === 0 ? 0 : round1((v.filled / v.total) * 100) }))
        .sort((a, b) => a.fillRate - b.fillRate)

    return {
      fillRate,
      filled,
      total,
      byDepartment: toRows(byDept, "departmentId"),
      byUnit: toRows(byUnit, "unitId"),
      byFunction: toRows(byFunction, "functionId"),
    }
  }

  /** Leave Utilization Summary KPI card — entitlement/taken/remaining, direct
   *  from LeaveBalance (LeaveAnalyticsService doesn't expose entitlement
   *  totals, only days-taken aggregates, so this is computed independently
   *  rather than bolted onto that service). */
  /**
   * Annual-leave utilization for every employee in scope — not just those
   * who happen to have a LeaveBalance row.
   *
   * Balance rows are created lazily (on employee create/update, a visit to
   * their Leave page, or a request), and rows written outside that flow
   * (seed/imports) can carry a stale 0 entitlement. Summing rows therefore
   * undercounted both sides of this card. Instead:
   *
   * - Population: employees matching the filters who were employed at some
   *   point in the year (started by its end, not exited before its start).
   * - Entitlement: the HR-configured LeaveEntitlementRule for each person's
   *   category (same rule LeaveBalancesService applies, via the shared
   *   resolveLeaveEntitlementCategory()), plus carried-forward and
   *   adjustment days from their balance row when one exists. Not prorated
   *   for mid-year joiners/leavers — same as the balances themselves.
   * - Taken: approved/completed Annual-category leave requests starting in
   *   the year — the requests are the source of truth; the balance's
   *   takenDays counter is derived from them. (Like the balances, a request
   *   spanning New Year counts toward its start year.)
   */
  async leaveUtilizationSummary(filters: HrAnalyticsFilters) {
    // Balances are yearly, so a month/quarter/range maps to the year it falls in.
    const year = resolveReferenceYear(filters)
    const yearStart = new Date(Date.UTC(year, 0, 1))
    const yearEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999))
    const dimensionWhere = buildEmployeeDimensionWhere(filters)

    const employedInYear: Prisma.EmployeeWhereInput = {
      AND: [
        dimensionWhere,
        { OR: [{ employmentStartDate: null }, { employmentStartDate: { lte: yearEnd } }] },
        { OR: [{ employmentStatus: "ACTIVE", exitDate: null }, { exitDate: { gte: yearStart } }] },
      ],
    }

    // "On leave right now" — same APPROVED + startDate<=today<=endDate rule
    // as LeaveAnalyticsService.currentlyOnLeave(), scoped by dimensionWhere.
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)

    const [currentlyOnLeaveCount, employees, annualTypes] = await Promise.all([
      this.prisma.leaveRequest.count({
        where: { status: "APPROVED", startDate: { lte: today }, endDate: { gte: today }, employee: dimensionWhere },
      }),
      this.prisma.employee.findMany({
        where: employedInYear,
        select: {
          employeeNumber: true,
          gender: true,
          contractType: true,
          branchId: true,
          branch: { select: { name: true } },
          position: { select: { departmentId: true, department: { select: { name: true } }, level: { select: { code: true } } } },
        },
      }),
      this.prisma.leaveType.findMany({
        where: { category: "ANNUAL", isActive: true },
        select: { id: true, genderRestriction: true, entitlementRules: { select: { employeeCategory: true, days: true } } },
      }),
    ])

    const employeeIds = employees.map((e) => e.employeeNumber)
    const annualTypeIds = annualTypes.map((t) => t.id)

    const [balances, takenByEmployee] = await Promise.all([
      employeeIds.length && annualTypeIds.length
        ? this.prisma.leaveBalance.findMany({
            where: { year, employeeId: { in: employeeIds }, leaveTypeId: { in: annualTypeIds } },
            select: { employeeId: true, carriedForwardDays: true, adjustmentDays: true },
          })
        : Promise.resolve([]),
      employeeIds.length
        ? this.prisma.leaveRequest.groupBy({
            by: ["employeeId"],
            where: {
              employeeId: { in: employeeIds },
              status: { in: ["APPROVED", "COMPLETED"] },
              startDate: { gte: yearStart, lte: yearEnd },
              leaveType: { category: "ANNUAL" },
            },
            _sum: { numberOfDays: true },
          })
        : Promise.resolve([]),
    ])

    const extraByEmployee = new Map<string, number>()
    for (const b of balances) {
      extraByEmployee.set(b.employeeId, (extraByEmployee.get(b.employeeId) ?? 0) + b.carriedForwardDays + b.adjustmentDays)
    }
    const takenMap = new Map(takenByEmployee.map((r) => [r.employeeId, r._sum.numberOfDays ?? 0]))

    const byDept = new Map<string, { name: string; entitlement: number; taken: number }>()
    const byBranch = new Map<string, { name: string; entitlement: number; taken: number }>()
    let totalEntitlement = 0
    let totalTaken = 0
    let employeesWithoutEntitlementRule = 0

    for (const e of employees) {
      const category = resolveLeaveEntitlementCategory(e.contractType, e.position?.level?.code ?? null)
      let ruleDays = 0
      for (const type of annualTypes) {
        if (type.genderRestriction && type.genderRestriction !== e.gender) continue
        ruleDays += (category ? type.entitlementRules.find((r) => r.employeeCategory === category)?.days : undefined) ?? 0
      }
      if (ruleDays === 0) employeesWithoutEntitlementRule++

      const entitlement = ruleDays + (extraByEmployee.get(e.employeeNumber) ?? 0)
      const taken = takenMap.get(e.employeeNumber) ?? 0
      totalEntitlement += entitlement
      totalTaken += taken

      const dept = e.position?.department
      if (dept && e.position?.departmentId) {
        const entry = byDept.get(e.position.departmentId) ?? { name: dept.name, entitlement: 0, taken: 0 }
        entry.entitlement += entitlement
        entry.taken += taken
        byDept.set(e.position.departmentId, entry)
      }
      if (e.branch && e.branchId) {
        const entry = byBranch.get(e.branchId) ?? { name: e.branch.name, entitlement: 0, taken: 0 }
        entry.entitlement += entitlement
        entry.taken += taken
        byBranch.set(e.branchId, entry)
      }
    }

    const totalRemaining = totalEntitlement - totalTaken
    const utilizationPercent = totalEntitlement === 0 ? 0 : round1((totalTaken / totalEntitlement) * 100)

    const toRows = (m: Map<string, { name: string; entitlement: number; taken: number }>, idKey: string) =>
      Array.from(m.entries()).map(([id, v]) => ({
        [idKey]: id,
        name: v.name,
        entitlement: v.entitlement,
        taken: v.taken,
        utilizationPercent: v.entitlement === 0 ? 0 : round1((v.taken / v.entitlement) * 100),
      }))

    return {
      year,
      totalEntitlement,
      totalTaken,
      totalRemaining,
      utilizationPercent,
      currentlyOnLeaveCount,
      employeeCount: employees.length,
      /** Employees with no matching Annual Leave rule (usually no contract
       *  type set) — they count with 0 entitled days. */
      employeesWithoutEntitlementRule,
      byDepartment: toRows(byDept, "departmentId"),
      byBranch: toRows(byBranch, "branchId"),
    }
  }

  // ==== Charts (no existing service to delegate to) ==============================

  /** Employee Distribution by Department — pie/donut chart. */
  async employeeDistributionByDepartment(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const employees = await this.prisma.employee.findMany({
      where: headcountWhere(dimensionWhere, filters),
      select: { position: { select: { department: { select: { id: true, name: true } } } } },
    })

    const total = employees.length
    const counts = new Map<string, { name: string; count: number }>()
    for (const e of employees) {
      const dept = e.position?.department
      const key = dept?.id ?? "unassigned"
      const entry = counts.get(key) ?? { name: dept?.name ?? "Unassigned", count: 0 }
      entry.count += 1
      counts.set(key, entry)
    }

    return Array.from(counts.entries())
      .map(([departmentId, v]) => ({ departmentId, departmentName: v.name, count: v.count, percent: total === 0 ? 0 : round1((v.count / total) * 100) }))
      .sort((a, b) => b.count - a.count)
  }

  /** Exit Summary — count, reasons, trend, and breakdowns. */
  async exitSummary(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const { from, to } = resolveDateRange(filters)

    const exited = await this.prisma.employee.findMany({
      where: { AND: [dimensionWhere, { exitDate: dateRangeCondition(from, to) ?? { not: null } }] },
      select: {
        exitDate: true,
        exitReason: true,
        exitType: true,
        contractType: true,
        branch: { select: { id: true, name: true } },
        position: { select: { department: { select: { id: true, name: true } } } },
      },
    })

    const byReason = this.countBy(exited, (e) => (e.exitReason ? { key: e.exitReason, label: e.exitReason } : null))
    const byType = this.countBy(exited, (e) => (e.exitType ? { key: e.exitType, label: e.exitType } : null))
    const byDepartment = this.countBy(exited, (e) => (e.position?.department ? { key: e.position.department.id, label: e.position.department.name } : null))
    const byBranch = this.countBy(exited, (e) => (e.branch ? { key: e.branch.id, label: e.branch.name } : null))
    const byContractType = this.countBy(exited, (e) => (e.contractType ? { key: e.contractType, label: e.contractType } : null))

    // Multi-year trend — last 5 years by default, or the exact `years` list
    // when the caller is doing a multi-year compare.
    // The window ends at the year being looked at (e.g. picking 2022 shows
    // 2018-2022), not always at the current year.
    const endYear = resolveReferenceYear(filters)
    const trendYears = filters.years?.length ? filters.years : Array.from({ length: 5 }, (_, i) => endYear - 4 + i)
    const allExits = await this.prisma.employee.findMany({ where: { AND: [dimensionWhere, { exitDate: { not: null } }] }, select: { exitDate: true } })
    const trend = trendYears.map((year) => ({
      year,
      exits: allExits.filter((e) => e.exitDate!.getUTCFullYear() === year).length,
    }))

    return { totalExits: exited.length, byReason, byType, byDepartment, byBranch, byContractType, trend }
  }

  /** Hiring vs Exit Trend — one point per year, hires (employmentStartDate)
   *  against exits (exitDate). Defaults to every year the actual data spans
   *  (earliest recorded hire through the current year, capped at 10 years
   *  back so one bad legacy-import date can't blow out the chart's x-axis)
   *  rather than a fixed lookback window, since this is meant to show "all
   *  years" of real hiring/exit history — not just a recent-years compare
   *  like exitSummary()'s own trend. An explicit `years` filter still wins. */
  async hiringExitTrend(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const employees = await this.prisma.employee.findMany({
      where: dimensionWhere,
      select: { employmentStartDate: true, exitDate: true, employmentStatus: true },
    })

    // Headcount at an instant — same rule as attritionRate()'s rosterAt():
    // started on/before it (or no start date) and not exited before it.
    const rosterAt = (at: Date) =>
      employees.filter(
        (e) =>
          (!e.employmentStartDate || e.employmentStartDate <= at) &&
          ((e.employmentStatus === "ACTIVE" && !e.exitDate) || (e.exitDate !== null && e.exitDate >= at))
      ).length

    const currentYear = new Date().getUTCFullYear()
    let trendYears: number[]
    if (filters.years?.length) {
      trendYears = filters.years
    } else {
      const hireYears = employees
        .map((e) => e.employmentStartDate?.getUTCFullYear())
        .filter((y): y is number => y !== undefined && y !== null)
      const earliestYear = hireYears.length > 0 ? Math.min(...hireYears) : currentYear
      const startYear = Math.max(earliestYear, currentYear - 10)
      trendYears = Array.from({ length: currentYear - startYear + 1 }, (_, i) => startYear + i)
    }

    return trendYears.map((year) => {
      const exits = employees.filter((e) => e.exitDate?.getUTCFullYear() === year).length
      // Turnover % = exits in the year / average of the headcount on 1 Jan
      // and 31 Dec × 100 — the same formula as the Attrition Rate KPI, so
      // the latest point matches that card. null when nobody was employed.
      const averageHeadcount = (rosterAt(new Date(Date.UTC(year, 0, 1))) + rosterAt(new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)))) / 2
      return {
        year,
        hires: employees.filter((e) => e.employmentStartDate?.getUTCFullYear() === year).length,
        exits,
        turnoverPercent: averageHeadcount > 0 ? round2((exits / averageHeadcount) * 100) : null,
      }
    })
  }

  /** Employee Demographics — age histogram, gender, contract type.
   *  Gender/contract-type are tallied with DB-level `groupBy` (no need for
   *  individual rows there); the age histogram still pulls one column
   *  (`dateOfBirth`) per active employee since bucketing a computed age
   *  isn't expressible as a plain Prisma aggregate — that fetch is bounded
   *  by active headcount, not by an ever-growing history table, so it's a
   *  much smaller concern than the counts used to be. */
  async employeeDemographics(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const activeWhere = headcountWhere(dimensionWhere, filters)

    const [dobRows, genderGroups, contractGroups, totalActive] = await Promise.all([
      this.prisma.employee.findMany({ where: activeWhere, select: { dateOfBirth: true } }),
      this.prisma.employee.groupBy({ by: ["gender"], where: activeWhere, _count: { _all: true } }),
      this.prisma.employee.groupBy({ by: ["contractType"], where: activeWhere, _count: { _all: true } }),
      this.prisma.employee.count({ where: activeWhere }),
    ])

    const buckets = [
      { label: "Under 25", min: 0, max: 25 },
      { label: "25-35", min: 25, max: 35 },
      { label: "35-45", min: 35, max: 45 },
      { label: "45+", min: 45, max: Infinity },
    ]
    const asOf = headcountAsOf(filters)
    const ageHistogram = buckets.map((bucket) => ({
      bucket: bucket.label,
      count: dobRows.filter((e) => {
        const age = ageInYears(e.dateOfBirth, asOf)
        return age >= bucket.min && age < bucket.max
      }).length,
    }))

    const genderDistribution = genderGroups
      .map((g) => ({ key: g.gender, label: g.gender, count: g._count._all }))
      .sort((a, b) => b.count - a.count)
    const contractTypeDistribution = contractGroups
      .filter((g) => g.contractType !== null)
      .map((g) => ({ key: g.contractType as string, label: g.contractType as string, count: g._count._all }))
      .sort((a, b) => b.count - a.count)

    return { ageHistogram, genderDistribution, contractTypeDistribution, totalActive }
  }

  /** Organizational Structure Analytics. */
  async orgStructureAnalytics(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const [employeesByFunction, employeesByDepartment, employeesByUnit, positions] = await Promise.all([
      this.prisma.employee.findMany({
        where: headcountWhere(dimensionWhere, filters),
        select: { position: { select: { department: { select: { functionId: true, function: { select: { name: true } } } } } } },
      }),
      this.employeeDistributionByDepartment(filters),
      this.prisma.employee.findMany({
        where: { AND: [headcountWhere(dimensionWhere, filters), { position: { is: { unitId: { not: null } } } }] },
        select: { position: { select: { unit: { select: { id: true, name: true } } } } },
      }),
      this.prisma.position.findMany({
        where: { isActive: true },
        select: { id: true, title: true, reportsToPositionId: true, employees: { where: { employmentStatus: "ACTIVE" }, select: { employeeNumber: true, firstName: true, lastName: true } } },
      }),
    ])

    const byFunction = this.countBy(employeesByFunction, (e) => (e.position?.department?.function ? { key: e.position.department.functionId!, label: e.position.department.function.name } : null))
    const byUnit = this.countBy(employeesByUnit, (e) => (e.position?.unit ? { key: e.position.unit.id, label: e.position.unit.name } : null))

    const positionsWithReports = new Set(positions.filter((p) => p.reportsToPositionId).map((p) => p.reportsToPositionId!))
    const managerPositionIds = new Set(positions.filter((p) => positionsWithReports.has(p.id)).map((p) => p.id))
    let managers = 0
    let individualContributors = 0
    const spanOfControl: { employeeId: string; name: string; positionTitle: string; directReports: number }[] = []
    for (const p of positions) {
      const isManagerPosition = managerPositionIds.has(p.id)
      const headcount = p.employees.length
      if (isManagerPosition) managers += headcount
      else individualContributors += headcount

      if (isManagerPosition) {
        const reportCount = positions.filter((child) => child.reportsToPositionId === p.id).reduce((sum, child) => sum + child.employees.length, 0)
        for (const emp of p.employees) {
          spanOfControl.push({ employeeId: emp.employeeNumber, name: `${emp.firstName} ${emp.lastName}`, positionTitle: p.title, directReports: reportCount })
        }
      }
    }
    spanOfControl.sort((a, b) => b.directReports - a.directReports)

    return {
      byFunction,
      byDepartment: employeesByDepartment,
      byUnit,
      managersVsIndividualContributors: { managers, individualContributors },
      spanOfControl: spanOfControl.slice(0, 25),
      averageSpanOfControl: spanOfControl.length === 0 ? 0 : round1(spanOfControl.reduce((s, r) => s + r.directReports, 0) / spanOfControl.length),
    }
  }

  /** Employee Experience Analytics — tenure, banking experience, extremes. */
  async employeeExperienceAnalytics(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)
    const employees = await this.prisma.employee.findMany({
      where: { AND: [headcountWhere(dimensionWhere, filters), { employmentStartDate: { not: null } }] },
      select: {
        employeeNumber: true,
        firstName: true,
        lastName: true,
        employmentStartDate: true,
        dateOfBirth: true,
        previousBankingExperienceYears: true,
        position: { select: { title: true } },
      },
    })

    const now = new Date()
    const withTenure = employees.map((e) => ({
      ...e,
      tenureYears: ageInYears(e.employmentStartDate!, now),
    }))
    const withBankingExperience = withTenure.map((e) => ({ ...e, totalBankingExperienceYears: e.tenureYears + (e.previousBankingExperienceYears ?? 0) }))

    const averageTenureYears = withTenure.length === 0 ? 0 : round1(withTenure.reduce((s, e) => s + e.tenureYears, 0) / withTenure.length)
    const averageBankingExperienceYears = withBankingExperience.length === 0 ? 0 : round1(withBankingExperience.reduce((s, e) => s + e.totalBankingExperienceYears, 0) / withBankingExperience.length)

    const toSummary = (e: (typeof withTenure)[number]) => ({
      employeeId: e.employeeNumber,
      name: `${e.firstName} ${e.lastName}`,
      positionTitle: e.position?.title ?? null,
      tenureYears: round1(e.tenureYears),
    })

    const longestServing = [...withTenure].sort((a, b) => b.tenureYears - a.tenureYears).slice(0, 10).map(toSummary)
    const newest = [...withTenure].sort((a, b) => a.tenureYears - b.tenureYears).slice(0, 10).map(toSummary)

    // Rwanda's statutory retirement age is 65 — used only to flag employees
    // within 3 years of it, not to enforce anything.
    const RETIREMENT_AGE = 65
    const approachingRetirement = employees
      .map((e) => ({ employeeId: e.employeeNumber, name: `${e.firstName} ${e.lastName}`, age: round1(ageInYears(e.dateOfBirth)), yearsToRetirement: round1(RETIREMENT_AGE - ageInYears(e.dateOfBirth)) }))
      .filter((e) => e.yearsToRetirement <= 3 && e.yearsToRetirement >= 0)
      .sort((a, b) => a.yearsToRetirement - b.yearsToRetirement)

    return { averageTenureYears, averageBankingExperienceYears, longestServing, newest, approachingRetirement }
  }

  /**
   * Data for the single-page "HR Statistics Snapshot" PDF export — a
   * purpose-built aggregation for that one infographic layout (see
   * HrAnalyticsExportService.generateSnapshotPdf()), not a general-purpose
   * KPI method. The groupings here (decade age bands, tenure bands, banded
   * rank groups, Permanent-vs-Contractual turnover) are deliberately
   * different from employeeDemographics()'s Under25/25-35/35-45/45+
   * histogram and bandDistribution()'s per-band rows — this exists because
   * the snapshot's fixed visual layout needs exactly these buckets, not
   * because the existing ones were wrong for their own purposes.
   */
  async workforceSnapshot(filters: HrAnalyticsFilters) {
    const dimensionWhere = buildEmployeeDimensionWhere(filters)

    const active = await this.prisma.employee.findMany({
      where: headcountWhere(dimensionWhere, filters),
      select: { gender: true, contractType: true, dateOfBirth: true, employmentStartDate: true, band: { select: { rank: true } } },
    })

    const totalActive = active.length

    // --- Headcount by employment type ---
    const employmentTypeOrder: { key: ContractType; label: string }[] = [
      { key: "PERMANENT", label: "Permanent" },
      { key: "TEMPORARY", label: "Contract (DSA)" },
      { key: "GRADUATE_TRAINEE", label: "Graduate Trainee" },
      { key: "INTERN", label: "Intern" },
    ]
    const byEmploymentType = employmentTypeOrder.map(({ key, label }) => {
      const count = active.filter((e) => e.contractType === key).length
      return { key, label, count, percent: totalActive === 0 ? 0 : round1((count / totalActive) * 100) }
    })

    // --- Gender split ---
    const maleCount = active.filter((e) => e.gender === "MALE").length
    const femaleCount = active.filter((e) => e.gender === "FEMALE").length
    const gender = {
      male: { count: maleCount, percent: totalActive === 0 ? 0 : round1((maleCount / totalActive) * 100) },
      female: { count: femaleCount, percent: totalActive === 0 ? 0 : round1((femaleCount / totalActive) * 100) },
    }

    // --- Age distribution (decade buckets, matching the reference infographic) ---
    const ageBuckets = [
      { label: "20-29", min: 20, max: 30 },
      { label: "30-39", min: 30, max: 40 },
      { label: "40-49", min: 40, max: 50 },
      { label: "50-59", min: 50, max: 60 },
    ]
    const ageDistribution = ageBuckets.map((bucket) => {
      const count = active.filter((e) => {
        const age = ageInYears(e.dateOfBirth)
        return age >= bucket.min && age < bucket.max
      }).length
      return { bucket: bucket.label, count, percent: totalActive === 0 ? 0 : round1((count / totalActive) * 100) }
    })

    // --- Tenure distribution ---
    const tenureBuckets = [
      { label: "0-3 yrs", min: 0, max: 3 },
      { label: "4-6 yrs", min: 4, max: 6 },
      { label: "7-9 yrs", min: 7, max: 9 },
      { label: "10+ yrs", min: 10, max: Infinity },
    ]
    const withTenure = active.filter((e) => e.employmentStartDate)
    const tenureDistribution = tenureBuckets.map((bucket) => {
      const count = withTenure.filter((e) => {
        const years = ageInYears(e.employmentStartDate as Date)
        return years >= bucket.min && years < bucket.max + (bucket.max === Infinity ? 0 : 1)
      }).length
      return { bucket: bucket.label, count, percent: withTenure.length === 0 ? 0 : round1((count / withTenure.length) * 100) }
    })

    // --- Band groups — restricted to Permanent staff, matching the
    // reference infographic's "Based on N permanent staff" caption, since
    // Contractual Staff (DSA/GT/Intern) sit on their own band-11 rung
    // rather than the 1-10 ladder these groupings describe. ---
    const permanentWithBand = active.filter((e) => e.contractType === "PERMANENT" && e.band)
    const permanentStaffCount = permanentWithBand.length
    const bandGroups = [
      { label: "Band 1-3", min: 1, max: 3 },
      { label: "Band 4-6", min: 4, max: 6 },
      { label: "Band 7-8", min: 7, max: 8 },
      { label: "Band 9-10", min: 9, max: 10 },
    ]
    const bandDistributionGrouped = bandGroups.map((group) => {
      const count = permanentWithBand.filter((e) => e.band!.rank >= group.min && e.band!.rank <= group.max).length
      return { label: group.label, count, percent: permanentStaffCount === 0 ? 0 : round1((count / permanentStaffCount) * 100) }
    })

    // --- Turnover — grouped Permanent vs. Contractual (DSA/GT/Intern),
    // scoped to the resolved reporting period (defaults to the current
    // calendar year when no date filter is set, same convention as
    // totalStaff()'s referenceYear). ---
    const { from, to } = resolveDateRange(filters)
    const referenceYear = resolveReferenceYear(filters)
    const periodFrom = from ?? new Date(Date.UTC(referenceYear, 0, 1))
    const periodTo = to ?? new Date(Date.UTC(referenceYear, 11, 31, 23, 59, 59))

    const exited = await this.prisma.employee.findMany({
      where: { AND: [dimensionWhere, { exitDate: { gte: periodFrom, lte: periodTo } }] },
      select: { contractType: true, exitType: true },
    })
    const totalExits = exited.length
    const permanentExits = exited.filter((e) => e.contractType === "PERMANENT").length
    const contractualExits = totalExits - permanentExits
    const permanentBaseline = active.filter((e) => e.contractType === "PERMANENT").length + permanentExits
    const contractualBaseline = active.filter((e) => e.contractType !== "PERMANENT").length + contractualExits

    const turnover = {
      totalExits,
      overallRatePercent: totalActive + totalExits === 0 ? 0 : round1((totalExits / (totalActive + totalExits)) * 100),
      permanent: { exits: permanentExits, ratePercent: permanentBaseline === 0 ? 0 : round1((permanentExits / permanentBaseline) * 100) },
      contractual: { exits: contractualExits, ratePercent: contractualBaseline === 0 ? 0 : round1((contractualExits / contractualBaseline) * 100) },
    }

    // --- Regrettable vs. non-regrettable exits ---
    const regrettable = exited.filter((e) => e.exitType === "REGRETTABLE").length
    const nonRegrettable = exited.filter((e) => e.exitType === "NON_REGRETTABLE").length
    const classifiedExits = regrettable + nonRegrettable
    const exitType = {
      regrettable: { count: regrettable, percent: classifiedExits === 0 ? 0 : round1((regrettable / classifiedExits) * 100) },
      nonRegrettable: { count: nonRegrettable, percent: classifiedExits === 0 ? 0 : round1((nonRegrettable / classifiedExits) * 100) },
    }

    // --- Key takeaways — rule-based, same spirit as buildInsights()/
    // buildRecommendations() in hr-analytics-export.service.ts (not
    // LLM-generated; see that file's doc comments on why). ---
    const under40Count = active.filter((e) => ageInYears(e.dateOfBirth) < 40).length
    const under40Percent = totalActive === 0 ? 0 : round1((under40Count / totalActive) * 100)
    const earlyTenureCount = withTenure.filter((e) => ageInYears(e.employmentStartDate as Date) <= 3).length
    const earlyTenurePercent = withTenure.length === 0 ? 0 : round1((earlyTenureCount / withTenure.length) * 100)

    const keyTakeaways: string[] = [
      `${under40Percent}% of active staff are under 40, pointing to a relatively young workforce.`,
      `${earlyTenurePercent}% of staff have 3 years or less of tenure — a sizeable early-career cohort still building institutional knowledge.`,
      classifiedExits > 0
        ? `${exitType.regrettable.percent}% of this period's exits were regrettable, against an overall turnover rate of ${turnover.overallRatePercent}% — worth a closer look if that share keeps climbing.`
        : `Overall turnover for the period stands at ${turnover.overallRatePercent}%, with no exits recorded to classify as regrettable or not.`,
    ]

    return {
      totalActive,
      permanentStaffCount,
      periodLabel: String(referenceYear),
      byEmploymentType,
      gender,
      ageDistribution,
      tenureDistribution,
      bandDistributionGrouped,
      turnover,
      exitType,
      keyTakeaways,
    }
  }

  private countBy<T>(items: T[], keyOf: (item: T) => { key: string; label: string } | null) {
    const counts = new Map<string, { label: string; count: number }>()
    for (const item of items) {
      const grouped = keyOf(item)
      if (!grouped) continue
      const entry = counts.get(grouped.key) ?? { label: grouped.label, count: 0 }
      entry.count += 1
      counts.set(grouped.key, entry)
    }
    return Array.from(counts.entries())
      .map(([key, v]) => ({ key, label: v.label, count: v.count }))
      .sort((a, b) => b.count - a.count)
  }
}
