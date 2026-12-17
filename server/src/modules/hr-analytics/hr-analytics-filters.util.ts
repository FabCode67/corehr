import { ContractType, EmploymentStatus, Gender, Prisma } from "@prisma/client"

/**
 * The dashboard's global filter set — every KPI/chart endpoint accepts this
 * same shape (spec: "global filters that affect all cards, charts, and
 * reports"). Follows this codebase's established analytics-filter
 * convention (plain interface + a parse step in the controller, see
 * PerformanceAnalyticsFilters/LearningAnalyticsFilters) rather than a
 * class-validator DTO, for consistency with the modules this one composes.
 *
 * Parse query strings with parseHrAnalyticsQuery() below — never by hand in
 * a controller — so every endpoint (dashboard + exports) validates the same
 * way and a bad value is dropped instead of turning into a Prisma error.
 */
export interface HrAnalyticsFilters {
  // --- Date dimension --- one of these wins, in this priority order:
  // dateFrom/dateTo > year+month > year+quarter > year.
  // month/quarter without a year mean "of the current year".
  dateFrom?: string // YYYY-MM-DD
  dateTo?: string // YYYY-MM-DD
  /** Multi-year compare, e.g. ?years=2024,2025,2026. When set, callers that
   *  build a single trend series (exitTrend, hiringExitTrend) use this
   *  directly instead of their default year window. */
  years?: number[]
  year?: number
  month?: number // 1-12
  quarter?: number // 1-4

  // --- Org dimensions ---
  departmentId?: string
  functionId?: string
  unitId?: string
  branchId?: string
  positionId?: string
  levelId?: string
  bandId?: string
  contractType?: ContractType
  gender?: Gender
  /** Which population the headcount/composition figures describe:
   *  ACTIVE (default) = the roster at the end of the period,
   *  EXIT = people who left (during the period, when one is set).
   *  Flow metrics (joiners, exits, attrition) ignore it — see headcountWhere(). */
  employmentStatus?: EmploymentStatus

  // --- Role-scoping (set by the controller from HrAnalyticsAccessService,
  // never accepted from the client query string) — restricts every Employee
  // query in this module to what a non-admin actor is allowed to see, on
  // top of whatever org-dimension filters they explicitly chose above. ---
  scopeAllowAll?: boolean
  scopeEmployeeIds?: string[]
  scopeDepartmentIds?: string[]
}

type RawQuery = Record<string, string | string[] | undefined>

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function first(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value
  const trimmed = v?.trim()
  return trimmed ? trimmed : undefined
}

function intInRange(value: string | string[] | undefined, min: number, max: number): number | undefined {
  const v = first(value)
  if (!v || !/^\d+$/.test(v)) return undefined
  const n = Number(v)
  return n >= min && n <= max ? n : undefined
}

function isoDate(value: string | string[] | undefined): string | undefined {
  const v = first(value)
  if (!v || !ISO_DATE.test(v)) return undefined
  return Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) ? undefined : v
}

function oneOf<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | undefined {
  const v = first(value)?.toUpperCase()
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : undefined
}

/** Query string → HrAnalyticsFilters (without the scope fields, which the
 *  controller adds). Invalid or empty values are dropped rather than passed
 *  through, so `?year=abc` or `?dateTo=17/12/2026` can't break every card. */
export function parseHrAnalyticsQuery(query: RawQuery): HrAnalyticsFilters {
  let dateFrom = isoDate(query.dateFrom)
  let dateTo = isoDate(query.dateTo)
  if (dateFrom && dateTo && dateFrom > dateTo) [dateFrom, dateTo] = [dateTo, dateFrom]

  const yearsRaw = first(query.years)
  const years = yearsRaw
    ?.split(",")
    .map((y) => intInRange(y, 1900, 2100))
    .filter((y): y is number => y !== undefined)

  return {
    dateFrom,
    dateTo,
    years: years?.length ? Array.from(new Set(years)).sort((a, b) => a - b) : undefined,
    year: intInRange(query.year, 1900, 2100),
    month: intInRange(query.month, 1, 12),
    quarter: intInRange(query.quarter, 1, 4),
    departmentId: first(query.departmentId),
    functionId: first(query.functionId),
    unitId: first(query.unitId),
    branchId: first(query.branchId),
    positionId: first(query.positionId),
    levelId: first(query.levelId),
    bandId: first(query.bandId),
    contractType: oneOf(query.contractType, Object.values(ContractType)),
    gender: oneOf(query.gender, Object.values(Gender)),
    employmentStatus: oneOf(query.employmentStatus, Object.values(EmploymentStatus)),
  }
}

/** Resolves the filter's date dimension into a concrete [from, to] range
 *  (inclusive, whole UTC days). Falls back to "all time" (undefined/
 *  undefined) when nothing is set; an open-ended range keeps the missing
 *  side undefined. */
export function resolveDateRange(filters: HrAnalyticsFilters): { from?: Date; to?: Date } {
  if (filters.dateFrom || filters.dateTo) {
    return {
      from: filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00.000Z`) : undefined,
      to: filters.dateTo ? new Date(`${filters.dateTo}T23:59:59.999Z`) : undefined,
    }
  }

  // A month or quarter on its own means "of the current year" — previously
  // they were silently ignored unless a year was also picked.
  const year = filters.year ?? (filters.month || filters.quarter ? new Date().getUTCFullYear() : undefined)
  if (!year) return {}

  // Month is the more specific choice, so it wins over quarter.
  if (filters.month) {
    return {
      from: new Date(Date.UTC(year, filters.month - 1, 1)),
      to: new Date(Date.UTC(year, filters.month, 0, 23, 59, 59, 999)),
    }
  }

  if (filters.quarter) {
    const startMonth = (filters.quarter - 1) * 3
    return {
      from: new Date(Date.UTC(year, startMonth, 1)),
      to: new Date(Date.UTC(year, startMonth + 3, 0, 23, 59, 59, 999)),
    }
  }

  return {
    from: new Date(Date.UTC(year, 0, 1)),
    to: new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)),
  }
}

/** The calendar year a filter set is "about" — used by year-based figures
 *  (leave balances, prior-year comparisons). Explicit year first, then the
 *  year the resolved period ends in (or starts in, for an open-ended range),
 *  else the current year. */
export function resolveReferenceYear(filters: HrAnalyticsFilters): number {
  if (filters.year) return filters.year
  const { from, to } = resolveDateRange(filters)
  return (to ?? from)?.getUTCFullYear() ?? new Date().getUTCFullYear()
}

/** The org-dimension + demographic portion of the filter set, as a Prisma
 *  EmployeeWhereInput fragment — shared by every query in this module that
 *  starts from Employee. Deliberately excludes the date dimension AND
 *  employmentStatus: callers decide whether a KPI's date range applies to
 *  employmentStartDate, exitDate or something else, and the status filter
 *  picks the headcount population (headcountWhere) rather than being ANDed
 *  into flow queries, where "exits among ACTIVE staff" would always be 0.
 *
 *  Combine it with other conditions via `{ AND: [dimensionWhere, {...}] }`,
 *  never `{ ...dimensionWhere, ... }` — spreading lets a later key (e.g.
 *  `position`, `employmentStatus`) silently overwrite a filter. */
export function buildEmployeeDimensionWhere(filters: HrAnalyticsFilters): Prisma.EmployeeWhereInput {
  const positionWhere: Prisma.PositionWhereInput = {
    ...(filters.positionId ? { id: filters.positionId } : {}),
    ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
    ...(filters.unitId ? { unitId: filters.unitId } : {}),
    ...(filters.levelId ? { levelId: filters.levelId } : {}),
    ...(filters.functionId ? { department: { functionId: filters.functionId } } : {}),
  }

  const dimensionWhere: Prisma.EmployeeWhereInput = {
    ...(filters.branchId ? { branchId: filters.branchId } : {}),
    ...(filters.bandId ? { bandId: filters.bandId } : {}),
    ...(filters.contractType ? { contractType: filters.contractType } : {}),
    ...(filters.gender ? { gender: filters.gender } : {}),
    ...(Object.keys(positionWhere).length ? { position: { is: positionWhere } } : {}),
  }

  // Role-scoping — see HrAnalyticsFilters' doc comment. Combined with an
  // explicit AND so a non-admin's scope restriction can never be widened by
  // whatever org-dimension filters they picked (those still narrow further).
  if (filters.scopeAllowAll === false) {
    const scopeOr: Prisma.EmployeeWhereInput[] = [
      ...(filters.scopeEmployeeIds?.length ? [{ employeeNumber: { in: filters.scopeEmployeeIds } }] : []),
      ...(filters.scopeDepartmentIds?.length ? [{ position: { is: { departmentId: { in: filters.scopeDepartmentIds } } } }] : []),
    ]
    return { AND: [dimensionWhere, scopeOr.length ? { OR: scopeOr } : { employeeNumber: "__no_access__" }] }
  }

  return dimensionWhere
}

/** Headcount population for a filter set — what every "how many / what mix"
 *  card counts (total staff, band, department, age, gender, contract type).
 *
 *  - Status ACTIVE or unset, no period: currently ACTIVE.
 *  - Status ACTIVE or unset, with a period: the roster as of the END of that
 *    period (started on or before it, not yet exited by then), so picking a
 *    year/month/range actually changes headcount figures.
 *  - Status EXIT: employees who have exited — within the period when one is
 *    set. (This used to be ANDed with the ACTIVE roster, so choosing
 *    "Exited" zeroed every card.) */
export function headcountWhere(dimensionWhere: Prisma.EmployeeWhereInput, filters: HrAnalyticsFilters): Prisma.EmployeeWhereInput {
  const { from, to } = resolveDateRange(filters)

  if (filters.employmentStatus === "EXIT") {
    return {
      AND: [dimensionWhere, { employmentStatus: "EXIT" }, ...(from || to ? [{ exitDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }] : [])],
    }
  }

  if (!to) return { AND: [dimensionWhere, { employmentStatus: "ACTIVE" }] }
  return {
    AND: [
      dimensionWhere,
      { OR: [{ employmentStartDate: null }, { employmentStartDate: { lte: to } }] },
      { OR: [{ employmentStatus: "ACTIVE", exitDate: null }, { exitDate: { gt: to } }] },
    ],
  }
}

/** The date the headcount population is measured at — period end when one
 *  is set (so ages/tenure are "as of" then), otherwise now. */
export function headcountAsOf(filters: HrAnalyticsFilters): Date {
  const { to } = resolveDateRange(filters)
  const now = new Date()
  return to && to < now ? to : now
}

/** Prisma date-range condition for an inclusive [from, to], or undefined
 *  when neither bound is set. */
export function dateRangeCondition(from?: Date, to?: Date): Prisma.DateTimeNullableFilter | undefined {
  if (!from && !to) return undefined
  return { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) }
}
