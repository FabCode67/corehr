import type { HrAnalyticsFilters } from "@/lib/api/hr-analytics"

export type AnalyticsSearchParams = Record<string, string | string[] | undefined>

/** Every query-string key the shared analytics filter bar owns. Anything else
 *  in the URL (tabs, pagination…) is left alone when filters are applied. */
export const ANALYTICS_FILTER_KEYS = [
  "dateFrom",
  "dateTo",
  "years",
  "year",
  "quarter",
  "month",
  "functionId",
  "departmentId",
  "unitId",
  "branchId",
  "positionId",
  "levelId",
  "bandId",
  "contractType",
  "gender",
  "employmentStatus",
] as const satisfies readonly (keyof HrAnalyticsFilters)[]

export type AnalyticsFilterKey = (typeof ANALYTICS_FILTER_KEYS)[number]

export const CONTRACT_TYPES = ["PERMANENT", "TEMPORARY", "GRADUATE_TRAINEE", "INTERN"] as const
export const GENDERS = ["MALE", "FEMALE"] as const
export const EMPLOYMENT_STATUSES = ["ACTIVE", "EXIT"] as const

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function first(value: string | string[] | undefined): string | undefined {
  const v = (Array.isArray(value) ? value[0] : value)?.trim()
  return v ? v : undefined
}

function intInRange(value: string | undefined, min: number, max: number): string | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined
  const n = Number(value)
  return n >= min && n <= max ? String(n) : undefined
}

function isoDate(value: string | undefined): string | undefined {
  if (!value || !ISO_DATE.test(value)) return undefined
  return Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) ? undefined : value
}

function oneOf(value: string | undefined, allowed: readonly string[]): string | undefined {
  const v = value?.toUpperCase()
  return v && allowed.includes(v) ? v : undefined
}

/**
 * Reads and cleans the shared analytics filter query params (see
 * AnalyticsFilters). Mirrors the API's parseHrAnalyticsQuery(): invalid
 * values are dropped, and conflicting date choices are resolved the same way
 * the API resolves them, so the chips always describe what the numbers show:
 *   - a date range (dateFrom/dateTo) wins over year/quarter/month,
 *   - month wins over quarter.
 */
export function parseAnalyticsFilters(raw: AnalyticsSearchParams): HrAnalyticsFilters {
  let dateFrom = isoDate(first(raw.dateFrom))
  let dateTo = isoDate(first(raw.dateTo))
  if (dateFrom && dateTo && dateFrom > dateTo) [dateFrom, dateTo] = [dateTo, dateFrom]
  const hasRange = Boolean(dateFrom || dateTo)

  const month = hasRange ? undefined : intInRange(first(raw.month), 1, 12)
  const quarter = hasRange || month ? undefined : intInRange(first(raw.quarter), 1, 4)

  const years = first(raw.years)
    ?.split(",")
    .map((y) => intInRange(y.trim(), 1900, 2100))
    .filter(Boolean)
    .join(",")

  const filters: HrAnalyticsFilters = {
    dateFrom,
    dateTo,
    years: years || undefined,
    year: hasRange ? undefined : intInRange(first(raw.year), 1900, 2100),
    month,
    quarter,
    functionId: first(raw.functionId),
    departmentId: first(raw.departmentId),
    unitId: first(raw.unitId),
    branchId: first(raw.branchId),
    positionId: first(raw.positionId),
    levelId: first(raw.levelId),
    bandId: first(raw.bandId),
    contractType: oneOf(first(raw.contractType), CONTRACT_TYPES),
    gender: oneOf(first(raw.gender), GENDERS),
    // ACTIVE is the API's default population, so only EXIT needs sending.
    employmentStatus: oneOf(first(raw.employmentStatus), EMPLOYMENT_STATUSES) === "EXIT" ? "EXIT" : undefined,
  }

  // Drop undefined keys so the object is safe to spread into a query string.
  return Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined)) as HrAnalyticsFilters
}

/** The cleaned filters as a plain string map — for saved views and links. */
export function analyticsFiltersToQuery(filters: HrAnalyticsFilters): Record<string, string> {
  const out: Record<string, string> = {}
  for (const key of ANALYTICS_FILTER_KEYS) {
    const value = filters[key]
    if (value) out[key] = value
  }
  return out
}

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2000, i, 1)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" }))

export function monthName(month: string | number): string {
  return MONTH_NAMES[Number(month) - 1] ?? String(month)
}

function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
}

/** One human label for the period the filters resolve to (same rules as the
 *  API's resolveDateRange), or undefined for "all time". */
export function describePeriod(filters: HrAnalyticsFilters, currentYear = new Date().getUTCFullYear()): string | undefined {
  if (filters.dateFrom && filters.dateTo) return `${formatDay(filters.dateFrom)} – ${formatDay(filters.dateTo)}`
  if (filters.dateFrom) return `From ${formatDay(filters.dateFrom)}`
  if (filters.dateTo) return `Up to ${formatDay(filters.dateTo)}`
  const year = filters.year ?? (filters.month || filters.quarter ? String(currentYear) : undefined)
  if (filters.month) return `${monthName(filters.month)} ${year}`
  if (filters.quarter) return `Q${filters.quarter} ${year}`
  return year
}
