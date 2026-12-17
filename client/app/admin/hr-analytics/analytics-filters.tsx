import { CollapsibleFilters, type FilterChip } from "@/components/collapsible-filters"
import { fetchBands } from "@/lib/api/bands"
import { fetchBranches } from "@/lib/api/branches"
import { fetchDepartments, fetchFunctions, fetchUnits } from "@/lib/api/departments"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { fetchSavedViews } from "@/lib/api/hr-analytics"
import { fetchPositionLevels, fetchPositions } from "@/lib/api/positions"

import { AnalyticsFilterForm, type FilterOrgOptions } from "./analytics-filter-form"
import { analyticsFiltersToQuery, describePeriod, parseAnalyticsFilters, type AnalyticsSearchParams } from "./analytics-filters-utils"
import { SavedViewsPanel } from "./saved-views-panel"

/**
 * The shared analytics filter form + saved views. Used by HR Analytics and
 * the Reports pages (Workforce Report, Data Exports) so the same filters
 * apply everywhere; each page passes its own `basePath` (for Reset) and the
 * current search params. Fetches its own dropdown data so pages that only
 * need filters don't each repeat those requests.
 *
 * The raw params are cleaned with parseAnalyticsFilters() — the same
 * function the page uses to build its API calls — so the form, the chips
 * and the numbers on the page always agree.
 */
export async function AnalyticsFilters({
  raw,
  basePath,
  actingEmployeeId,
  description = "Applies to every card, chart, and export on this page. Pick a year, quarter or month, or an explicit date range.",
}: {
  raw: AnalyticsSearchParams
  basePath: string
  actingEmployeeId: string
  description?: string
}) {
  const filters = parseAnalyticsFilters(raw)
  const applied = analyticsFiltersToQuery(filters)

  const [functionsResult, departmentsResult, unitsResult, branchesResult, positionsResult, levelsResult, bandsResult, savedViewsResult] =
    await Promise.all([
      fetchFunctions(),
      fetchDepartments(),
      fetchUnits(),
      fetchBranches(),
      fetchPositions(),
      fetchPositionLevels(),
      fetchBands(),
      fetchSavedViews(actingEmployeeId),
    ])

  // Inactive org records are hidden from the pickers, except one that is
  // currently selected (e.g. from an old saved view) so it still shows a name.
  const activeOr = (selectedId?: string) => (item: { id: string; isActive?: boolean }) => item.isActive !== false || item.id === selectedId

  const functions = functionsResult.ok ? functionsResult.data.filter(activeOr(filters.functionId)) : []
  const departments = departmentsResult.ok ? departmentsResult.data.filter(activeOr(filters.departmentId)) : []
  const units = unitsResult.ok ? unitsResult.data.filter(activeOr(filters.unitId)) : []
  const branches = branchesResult.ok ? branchesResult.data.filter(activeOr(filters.branchId)) : []
  const positions = positionsResult.ok ? positionsResult.data.filter(activeOr(filters.positionId)) : []
  const levels = levelsResult.ok ? levelsResult.data : []
  const bands = bandsResult.ok ? bandsResult.data.filter(activeOr(filters.bandId)) : []
  const savedViews = savedViewsResult.ok ? savedViewsResult.data : []

  const departmentName = new Map(departments.map((d) => [d.id, d.name]))
  const options: FilterOrgOptions = {
    functions: functions.map((f) => ({ id: f.id, name: f.name })),
    departments: departments.map((d) => ({ id: d.id, name: d.name, functionId: d.functionId })),
    units: units.map((u) => ({ id: u.id, name: u.name, departmentId: u.departmentId, departmentName: u.department?.name ?? departmentName.get(u.departmentId) })),
    branches: branches.map((b) => ({ id: b.id, name: b.name })),
    positions: positions
      .map((p) => ({
        id: p.id,
        title: p.title,
        departmentId: p.departmentId,
        departmentName: p.department?.name ?? departmentName.get(p.departmentId),
        unitId: p.unitId,
        levelId: p.levelId,
      }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    levels: levels.map((l) => ({ id: l.id, name: l.name })),
    bands: bands.map((b) => ({ id: b.id, name: b.name })),
  }

  const positionChip = (() => {
    const p = options.positions.find((x) => x.id === filters.positionId)
    return p ? (p.departmentName ? `${p.title} (${p.departmentName})` : p.title) : undefined
  })()

  const chipDefs: [string, string | undefined][] = [
    ["Period", describePeriod(filters)],
    ["Compare years", filters.years?.split(",").join(", ")],
    ["Function", options.functions.find((f) => f.id === filters.functionId)?.name],
    ["Department", options.departments.find((d) => d.id === filters.departmentId)?.name],
    ["Unit", options.units.find((u) => u.id === filters.unitId)?.name],
    ["Position", positionChip],
    ["Level", options.levels.find((l) => l.id === filters.levelId)?.name],
    ["Branch", options.branches.find((b) => b.id === filters.branchId)?.name],
    ["Band", options.bands.find((b) => b.id === filters.bandId)?.name],
    ["Contract", filters.contractType ? formatEnumLabel(filters.contractType) : undefined],
    ["Gender", filters.gender ? formatEnumLabel(filters.gender) : undefined],
    ["Status", filters.employmentStatus === "EXIT" ? "Exited" : undefined],
  ]
  const chips: FilterChip[] = chipDefs.filter((c): c is [string, string] => Boolean(c[1])).map(([label, value]) => ({ label, value }))

  // Remount the form whenever the applied filters change (Apply, Reset,
  // a saved view, "Clear all"), so its local state matches the URL.
  const formKey = new URLSearchParams(applied).toString()

  return (
    <CollapsibleFilters chips={chips} resetHref={basePath} description={description}>
      <div className="flex flex-col gap-4">
        <AnalyticsFilterForm key={formKey} initial={applied} options={options} basePath={basePath} />
        <SavedViewsPanel views={savedViews} currentQuery={applied} actingEmployeeId={actingEmployeeId} />
      </div>
    </CollapsibleFilters>
  )
}
