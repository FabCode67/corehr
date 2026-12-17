import type { ReactNode } from "react"

import { DonutChart } from "@/app/admin/hr-analytics/donut-chart"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { Select } from "@/components/ui/select"
import { fetchBranches } from "@/lib/api/branches"
import { fetchDepartments } from "@/lib/api/departments"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { fetchLeaveUtilization } from "@/lib/api/hr-analytics"
import {
  fetchBalanceExtremes,
  fetchCurrentlyOnLeave,
  fetchLeaveTypes,
  fetchMonthlyTrends,
  fetchTypeDistribution,
  fetchUpcomingLeave,
  fetchUtilizationByBranch,
  fetchUtilizationByDepartment,
  fetchUtilizationByGender,
} from "@/lib/api/leave"
import { getSession } from "@/lib/get-session"

import { LeaveTabs } from "../leave-tabs"
import { MonthlyLeaveChart, RankedDaysChart } from "./leave-charts"

interface SearchParams {
  departmentId?: string
  branchId?: string
  year?: string
}

const LIST_LIMIT = 8

function StatTile({ label, value, subtitle, accent, children }: { label: string; value: string; subtitle?: string; accent: string; children?: ReactNode }) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="h-1 w-full" style={{ backgroundColor: accent }} />
      <CardContent className="flex flex-col gap-2 py-4">
        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className="text-3xl leading-tight font-bold tracking-tight text-foreground tabular-nums">{value}</p>
        {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
        {children}
      </CardContent>
    </Card>
  )
}

/** One ratio against its whole — a meter, not a pie. */
function Meter({ percent, color }: { percent: number; color: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="meter" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, percent))}%`, backgroundColor: color }} />
    </div>
  )
}

function Initials({ first, last }: { first: string; last: string }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
      {(first[0] ?? "").toUpperCase()}
      {(last[0] ?? "").toUpperCase()}
    </span>
  )
}

function formatDay(iso: string) {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
}

function MoreNote({ total }: { total: number }) {
  return total > LIST_LIMIT ? <p className="pt-1 text-xs text-muted-foreground">+{total - LIST_LIMIT} more</p> : null
}

function ErrorText({ message }: { message: string }) {
  return <p className="py-4 text-center text-sm text-destructive">{message}</p>
}

export default async function AdminLeaveAnalyticsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filters = await searchParams
  const session = await getSession()
  const actingEmployeeId = session?.employeeId ?? ""

  const currentYear = new Date().getUTCFullYear()
  const parsedYear = filters.year && /^\d{4}$/.test(filters.year) ? Number(filters.year) : undefined
  const year = parsedYear ?? currentYear
  const analyticsFilters = { departmentId: filters.departmentId || undefined, branchId: filters.branchId || undefined, year }

  const [
    departmentsResult,
    branchesResult,
    leaveTypesResult,
    byDepartmentResult,
    byBranchResult,
    byGenderResult,
    monthlyResult,
    typeDistributionResult,
    balanceExtremesResult,
    upcomingResult,
    currentlyOnLeaveResult,
    utilizationResult,
  ] = await Promise.all([
    fetchDepartments(),
    fetchBranches(),
    fetchLeaveTypes(true),
    fetchUtilizationByDepartment(analyticsFilters),
    fetchUtilizationByBranch(analyticsFilters),
    fetchUtilizationByGender(analyticsFilters),
    fetchMonthlyTrends(analyticsFilters),
    fetchTypeDistribution(analyticsFilters),
    fetchBalanceExtremes(analyticsFilters, 5),
    fetchUpcomingLeave(analyticsFilters, 30),
    fetchCurrentlyOnLeave(analyticsFilters),
    // Annual-leave utilization from HR Analytics — counts every employee in
    // scope (not just those with a balance row).
    fetchLeaveUtilization({ departmentId: analyticsFilters.departmentId, branchId: analyticsFilters.branchId, year: String(year) }, actingEmployeeId),
  ])

  const departments = departmentsResult.ok ? departmentsResult.data : []
  const branches = branchesResult.ok ? branchesResult.data : []
  // Stable color per leave type (alphabetical), shared by the donut and the
  // monthly stacked chart so a type is the same color in both.
  const leaveTypeColorOrder = leaveTypesResult.ok ? [...leaveTypesResult.data].sort((a, b) => a.name.localeCompare(b.name)).map((t) => t.id) : []

  const yearOptions = Array.from({ length: 6 }, (_, i) => currentYear + 1 - i)
  if (!yearOptions.includes(year)) yearOptions.push(year)

  const types = typeDistributionResult.ok ? typeDistributionResult.data : []
  const daysTaken = types.reduce((s, t) => s + t.days, 0)
  const requestCount = types.reduce((s, t) => s + t.requests, 0)
  const topType = [...types].sort((a, b) => b.days - a.days)[0]
  const onLeave = currentlyOnLeaveResult.ok ? currentlyOnLeaveResult.data : []
  const upcoming = upcomingResult.ok ? upcomingResult.data : []
  const util = utilizationResult.ok ? utilizationResult.data : null

  const exportParams = new URLSearchParams()
  if (analyticsFilters.departmentId) exportParams.set("departmentId", analyticsFilters.departmentId)
  if (analyticsFilters.branchId) exportParams.set("branchId", analyticsFilters.branchId)
  exportParams.set("year", String(year))
  const isFiltered = Boolean(analyticsFilters.departmentId || analyticsFilters.branchId || parsedYear)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Leave Management</h1>
          <p className="text-sm text-muted-foreground">Approve or reject leave requests, review policy, and track the leave calendar.</p>
        </div>
        <div className="flex gap-2">
          <a
            href={`/api/leave/analytics/export?${exportParams.toString()}&format=xlsx`}
            className="inline-flex h-9 items-center rounded-lg border border-input px-3 text-sm font-medium text-foreground hover:bg-muted"
          >
            Export XLSX
          </a>
          <a
            href={`/api/leave/analytics/export?${exportParams.toString()}&format=csv`}
            className="inline-flex h-9 items-center rounded-lg border border-input px-3 text-sm font-medium text-foreground hover:bg-muted"
          >
            Export CSV
          </a>
          <a
            href={`/api/leave/analytics/export?${exportParams.toString()}&format=pptx`}
            className="inline-flex h-9 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/80"
          >
            Export PowerPoint
          </a>
        </div>
      </div>

      <LeaveTabs />

      <Card>
        <CardContent className="pt-6">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">Department</label>
              <SearchableSelect
                options={departments.map((department) => ({ value: department.id, label: department.name }))}
                name="departmentId"
                defaultValue={analyticsFilters.departmentId ?? ""}
                placeholder="All departments"
                searchPlaceholder="Search departments…"
                className="w-48"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">Branch</label>
              <SearchableSelect
                options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
                name="branchId"
                defaultValue={analyticsFilters.branchId ?? ""}
                placeholder="All branches"
                searchPlaceholder="Search branches…"
                className="w-48"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">Year</label>
              <Select name="year" defaultValue={String(year)} className="w-28">
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
            <button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80">
              Apply
            </button>
            {isFiltered ? (
              <a href="/admin/leave/analytics" className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm font-medium text-foreground hover:bg-muted">
                Reset
              </a>
            ) : null}
            <p className="ml-auto self-center text-xs text-muted-foreground">Approved leave, by start date, in {year}.</p>
          </form>
        </CardContent>
      </Card>

      {/* ---- Headline numbers ---- */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Leave days taken"
          value={daysTaken.toLocaleString()}
          subtitle={`${requestCount} approved request${requestCount === 1 ? "" : "s"}${topType ? ` · mostly ${topType.leaveTypeName}` : ""}`}
          accent="#2563B8"
        />
        <StatTile
          label="Annual leave used"
          value={util ? `${util.utilizationPercent}%` : "—"}
          subtitle={util ? `${util.totalTaken.toLocaleString()} of ${util.totalEntitlement.toLocaleString()} entitled days` : "Utilization unavailable"}
          accent="#00A3A3"
        >
          {util ? <Meter percent={util.utilizationPercent} color="#00A3A3" /> : null}
        </StatTile>
        <StatTile label="On leave today" value={String(onLeave.length)} subtitle={onLeave.length === 1 ? "employee away" : "employees away"} accent="#E07A2E" />
        <StatTile label="Starting in 30 days" value={String(upcoming.length)} subtitle="approved upcoming leave" accent="#6A5ACD" />
      </div>

      {/* ---- Monthly trend (combined chart) ---- */}
      <Card>
        <CardHeader>
          <CardTitle>Monthly trend</CardTitle>
          <CardDescription>Approved leave days per month, by leave type, against the monthly average.</CardDescription>
        </CardHeader>
        <CardContent>
          {monthlyResult.ok ? <MonthlyLeaveChart data={monthlyResult.data} colorOrder={leaveTypeColorOrder} /> : <ErrorText message={monthlyResult.error} />}
        </CardContent>
      </Card>

      {/* ---- Composition ---- */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Leave type distribution</CardTitle>
            <CardDescription>Share of approved days by leave type.</CardDescription>
          </CardHeader>
          <CardContent>
            {typeDistributionResult.ok ? (
              <DonutChart centerLabel="days" colorOrder={leaveTypeColorOrder} rows={types.map((t) => ({ key: t.leaveTypeId, label: t.leaveTypeName, value: t.days }))} />
            ) : (
              <ErrorText message={typeDistributionResult.error} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Utilization by gender</CardTitle>
            <CardDescription>Approved days taken by women and men.</CardDescription>
          </CardHeader>
          <CardContent>
            {byGenderResult.ok ? (
              <DonutChart
                centerLabel="days"
                colorOrder={["MALE", "FEMALE"]}
                rows={byGenderResult.data.map((g) => ({ key: g.gender, label: formatEnumLabel(g.gender), value: g.days }))}
              />
            ) : (
              <ErrorText message={byGenderResult.error} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Utilization by department</CardTitle>
            <CardDescription>Approved days taken · hover for request counts.</CardDescription>
          </CardHeader>
          <CardContent>
            {byDepartmentResult.ok ? (
              <RankedDaysChart rows={byDepartmentResult.data.map((d) => ({ label: d.departmentName, days: d.days, requests: d.requests }))} />
            ) : (
              <ErrorText message={byDepartmentResult.error} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Utilization by branch</CardTitle>
            <CardDescription>Share of approved days by branch.</CardDescription>
          </CardHeader>
          <CardContent>
            {byBranchResult.ok ? (
              <DonutChart centerLabel="days" rows={byBranchResult.data.map((b) => ({ key: b.branchId, label: b.branchName, value: b.days }))} />
            ) : (
              <ErrorText message={byBranchResult.error} />
            )}
          </CardContent>
        </Card>
      </div>

      {/* ---- People ---- */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Currently on leave</CardTitle>
            <CardDescription>{onLeave.length === 0 ? "No one is away today." : `${onLeave.length} away today, soonest back first.`}</CardDescription>
          </CardHeader>
          <CardContent>
            {!currentlyOnLeaveResult.ok ? (
              <ErrorText message={currentlyOnLeaveResult.error} />
            ) : onLeave.length > 0 ? (
              <ul className="flex flex-col gap-3 text-sm">
                {onLeave.slice(0, LIST_LIMIT).map((entry) => (
                  <li key={entry.id} className="flex items-center gap-3">
                    <Initials first={entry.employee.firstName} last={entry.employee.lastName} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">
                        {entry.employee.firstName} {entry.employee.lastName}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {entry.employee.position?.department.name ?? "—"} · {entry.leaveType.name}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">back {formatDay(entry.endDate)}</span>
                  </li>
                ))}
                <MoreNote total={onLeave.length} />
              </ul>
            ) : (
              <p className="py-4 text-center text-sm text-muted-foreground">Everyone is in today.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming leave</CardTitle>
            <CardDescription>Approved leave starting in the next 30 days.</CardDescription>
          </CardHeader>
          <CardContent>
            {!upcomingResult.ok ? (
              <ErrorText message={upcomingResult.error} />
            ) : upcoming.length > 0 ? (
              <ul className="flex flex-col gap-3 text-sm">
                {upcoming.slice(0, LIST_LIMIT).map((entry) => (
                  <li key={entry.id} className="flex items-center gap-3">
                    <Initials first={entry.employee.firstName} last={entry.employee.lastName} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">
                        {entry.employee.firstName} {entry.employee.lastName}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {entry.leaveType.name} · {entry.numberOfDays} day{entry.numberOfDays === 1 ? "" : "s"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      {formatDay(entry.startDate)} – {formatDay(entry.endDate)}
                    </span>
                  </li>
                ))}
                <MoreNote total={upcoming.length} />
              </ul>
            ) : (
              <p className="py-4 text-center text-sm text-muted-foreground">Nothing coming up.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ---- Balances ---- */}
      <Card>
        <CardHeader>
          <CardTitle>Annual leave balances</CardTitle>
          <CardDescription>Employees with the most and the fewest annual leave days remaining in {year}.</CardDescription>
        </CardHeader>
        <CardContent>
          {!balanceExtremesResult.ok ? (
            <ErrorText message={balanceExtremesResult.error} />
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {(
                [
                  ["Most days remaining", balanceExtremesResult.data.highest, "Consider encouraging leave", "#00A3A3"],
                  ["Fewest days remaining", balanceExtremesResult.data.lowest, "Watch for exhausted balances", "#E07A2E"],
                ] as const
              ).map(([title, rows, hint, color]) => {
                const max = Math.max(1, ...rows.map((r) => Math.abs(r.remainingDays)))
                return (
                  <div key={title} className="flex flex-col gap-2">
                    <div className="flex items-baseline justify-between">
                      <p className="text-sm font-medium text-foreground">{title}</p>
                      <p className="text-xs text-muted-foreground">{hint}</p>
                    </div>
                    {rows.length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground">No balances recorded.</p>
                    ) : (
                      rows.map((r) => (
                        <div key={`${r.employeeId}-${r.leaveTypeName}`} className="flex items-center gap-3 text-sm">
                          <span className="w-40 shrink-0 truncate text-foreground" title={r.employeeName}>
                            {r.employeeName}
                          </span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (Math.max(0, r.remainingDays) / max) * 100)}%`, backgroundColor: color }} />
                          </div>
                          <span className={`w-16 shrink-0 text-right font-medium tabular-nums ${r.remainingDays < 0 ? "text-destructive" : "text-foreground"}`}>
                            {r.remainingDays} d
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
