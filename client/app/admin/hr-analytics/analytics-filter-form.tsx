"use client"

import { useMemo, useState, useTransition, type ReactNode } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { Input } from "@/components/ui/input"
import { SearchableSelect, type SearchableSelectOption } from "@/components/ui/searchable-select"
import { Select } from "@/components/ui/select"

import { ANALYTICS_FILTER_KEYS, CONTRACT_TYPES, monthName, type AnalyticsFilterKey } from "./analytics-filters-utils"

export interface FilterOrgOptions {
  functions: { id: string; name: string }[]
  departments: { id: string; name: string; functionId: string }[]
  units: { id: string; name: string; departmentId: string; departmentName?: string }[]
  branches: { id: string; name: string }[]
  positions: { id: string; title: string; departmentId: string; departmentName?: string; unitId: string | null; levelId: string }[]
  levels: { id: string; name: string }[]
  bands: { id: string; name: string }[]
}

type Values = Partial<Record<AnalyticsFilterKey, string>>

const enumLabel = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ")

/**
 * The analytics filter form. A client component so that:
 *  - org pickers cascade (Function → Department → Unit → Position, and
 *    Position Level narrows Position) and a child that no longer fits its
 *    parent is cleared instead of silently producing an empty dashboard;
 *  - the date choices can't contradict each other (a date range replaces
 *    year/quarter/month; month and quarter are mutually exclusive);
 *  - Apply navigates to a clean URL with only the filters actually set,
 *    keeping any unrelated query params the page uses.
 *
 * Remounted (via `key` in AnalyticsFilters) whenever the applied filters
 * change, so it always starts from what the URL says.
 */
export function AnalyticsFilterForm({ initial, options, basePath }: { initial: Values; options: FilterOrgOptions; basePath: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [values, setValues] = useState<Values>(initial)

  const set = (patch: Values) => setValues((prev) => ({ ...prev, ...patch }))
  const v = (key: AnalyticsFilterKey) => values[key] ?? ""

  const hasRange = Boolean(values.dateFrom || values.dateTo)

  // ---- Cascading option lists ------------------------------------------------
  const departmentOptions = useMemo<SearchableSelectOption[]>(
    () =>
      options.departments
        .filter((d) => !values.functionId || d.functionId === values.functionId)
        .map((d) => ({ value: d.id, label: d.name })),
    [options.departments, values.functionId]
  )

  const allowedDepartmentIds = useMemo(() => new Set(departmentOptions.map((d) => d.value)), [departmentOptions])

  const unitOptions = useMemo<SearchableSelectOption[]>(
    () =>
      options.units
        .filter((u) => (values.departmentId ? u.departmentId === values.departmentId : allowedDepartmentIds.has(u.departmentId)))
        .map((u) => ({ value: u.id, label: u.name, description: values.departmentId ? undefined : u.departmentName })),
    [options.units, values.departmentId, allowedDepartmentIds]
  )

  const positionOptions = useMemo<SearchableSelectOption[]>(
    () =>
      options.positions
        .filter((p) => (values.departmentId ? p.departmentId === values.departmentId : allowedDepartmentIds.has(p.departmentId)))
        .filter((p) => !values.unitId || p.unitId === values.unitId)
        .filter((p) => !values.levelId || p.levelId === values.levelId)
        .map((p) => ({ value: p.id, label: p.title, description: p.departmentName })),
    [options.positions, values.departmentId, values.unitId, values.levelId, allowedDepartmentIds]
  )

  // Changing a parent drops children that no longer belong to it.
  function changeFunction(functionId: string) {
    const deptOk = (id?: string) => !id || !functionId || options.departments.find((d) => d.id === id)?.functionId === functionId
    setValues((prev) => {
      const next = { ...prev, functionId }
      if (!deptOk(prev.departmentId)) next.departmentId = ""
      const unit = options.units.find((u) => u.id === prev.unitId)
      if (unit && !deptOk(unit.departmentId)) next.unitId = ""
      const position = options.positions.find((p) => p.id === prev.positionId)
      if (position && !deptOk(position.departmentId)) next.positionId = ""
      return next
    })
  }

  function changeDepartment(departmentId: string) {
    setValues((prev) => {
      const next = { ...prev, departmentId }
      const unit = options.units.find((u) => u.id === prev.unitId)
      if (departmentId && unit && unit.departmentId !== departmentId) next.unitId = ""
      const position = options.positions.find((p) => p.id === prev.positionId)
      if (departmentId && position && position.departmentId !== departmentId) next.positionId = ""
      // Picking a department implies its function.
      const dept = options.departments.find((d) => d.id === departmentId)
      if (dept && prev.functionId && dept.functionId !== prev.functionId) next.functionId = dept.functionId
      return next
    })
  }

  function changeUnit(unitId: string) {
    setValues((prev) => {
      const next = { ...prev, unitId }
      const unit = options.units.find((u) => u.id === unitId)
      if (unit) next.departmentId = unit.departmentId
      const position = options.positions.find((p) => p.id === prev.positionId)
      if (unitId && position && position.unitId !== unitId) next.positionId = ""
      return next
    })
  }

  function changeLevel(levelId: string) {
    setValues((prev) => {
      const next = { ...prev, levelId }
      const position = options.positions.find((p) => p.id === prev.positionId)
      if (levelId && position && position.levelId !== levelId) next.positionId = ""
      return next
    })
  }

  function changePosition(positionId: string) {
    setValues((prev) => {
      const next = { ...prev, positionId }
      const position = options.positions.find((p) => p.id === positionId)
      // A position pins down its department/unit/level, so fill them in to
      // keep the chips and the other pickers consistent with it.
      if (position) {
        next.departmentId = position.departmentId
        next.unitId = position.unitId ?? ""
        if (prev.levelId) next.levelId = position.levelId
        const dept = options.departments.find((d) => d.id === position.departmentId)
        if (dept && prev.functionId) next.functionId = dept.functionId
      }
      return next
    })
  }

  // ---- Date choices ----------------------------------------------------------
  const currentYear = new Date().getFullYear()
  const yearOptions = useMemo(() => {
    const years = Array.from({ length: 12 }, (_, i) => currentYear + 1 - i)
    if (initial.year && !years.includes(Number(initial.year))) years.push(Number(initial.year))
    return years.sort((a, b) => b - a)
  }, [currentYear, initial.year])

  function changeRange(patch: { dateFrom?: string; dateTo?: string }) {
    const next = { ...values, ...patch }
    const rangeSet = Boolean(next.dateFrom || next.dateTo)
    setValues(rangeSet ? { ...next, year: "", quarter: "", month: "" } : next)
  }

  // ---- Submit ----------------------------------------------------------------
  function apply(nextValues: Values) {
    const params = new URLSearchParams(searchParams.toString())
    for (const key of ANALYTICS_FILTER_KEYS) params.delete(key)
    for (const key of ANALYTICS_FILTER_KEYS) {
      const value = nextValues[key]?.trim()
      if (value) params.set(key, value)
    }
    // Any page number belongs to the old result set.
    params.delete("page")
    const qs = params.toString()
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }))
  }

  function reset() {
    setValues({})
    startTransition(() => router.push(basePath, { scroll: false }))
  }

  const rangeInvalid = Boolean(values.dateFrom && values.dateTo && values.dateFrom > values.dateTo)

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!rangeInvalid) apply(values)
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Period</legend>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Year">
            <Select value={v("year")} onChange={(e) => set({ year: e.target.value })} disabled={hasRange} className="w-24">
              <option value="">Any</option>
              {yearOptions.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quarter">
            <Select value={v("quarter")} onChange={(e) => set({ quarter: e.target.value, month: e.target.value ? "" : values.month })} disabled={hasRange} className="w-24">
              <option value="">Any</option>
              {[1, 2, 3, 4].map((q) => (
                <option key={q} value={q}>
                  Q{q}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Month">
            <Select value={v("month")} onChange={(e) => set({ month: e.target.value, quarter: e.target.value ? "" : values.quarter })} disabled={hasRange} className="w-32">
              <option value="">Any</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </Select>
          </Field>
          <span className="pb-2 text-xs text-muted-foreground">or</span>
          <Field label="Date from">
            <Input type="date" value={v("dateFrom")} max={values.dateTo || undefined} onChange={(e) => changeRange({ dateFrom: e.target.value })} className="h-9 w-40" />
          </Field>
          <Field label="Date to">
            <Input type="date" value={v("dateTo")} min={values.dateFrom || undefined} onChange={(e) => changeRange({ dateTo: e.target.value })} className="h-9 w-40" />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">
          {hasRange
            ? "A date range replaces Year / Quarter / Month."
            : !values.year && (values.month || values.quarter)
              ? `No year picked — ${values.month ? monthName(values.month) : `Q${values.quarter}`} of ${currentYear} will be used.`
              : "Headcount cards show the roster at the end of the selected period."}
        </p>
        {rangeInvalid ? <p className="text-xs text-destructive">“Date from” must be on or before “Date to”.</p> : null}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Organization</legend>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Function">
            <SearchableSelect
              options={options.functions.map((f) => ({ value: f.id, label: f.name }))}
              value={v("functionId")}
              onValueChange={changeFunction}
              placeholder="All functions"
              searchPlaceholder="Search functions…"
              className="w-44"
            />
          </Field>
          <Field label="Department">
            <SearchableSelect
              options={departmentOptions}
              value={v("departmentId")}
              onValueChange={changeDepartment}
              placeholder="All departments"
              searchPlaceholder="Search departments…"
              className="w-44"
            />
          </Field>
          <Field label="Unit">
            <SearchableSelect
              options={unitOptions}
              value={v("unitId")}
              onValueChange={changeUnit}
              placeholder="All units"
              searchPlaceholder="Search units…"
              emptyText="No units for this selection."
              className="w-40"
            />
          </Field>
          <Field label="Position">
            <SearchableSelect
              options={positionOptions}
              value={v("positionId")}
              onValueChange={changePosition}
              placeholder="All positions"
              searchPlaceholder="Search positions…"
              emptyText="No positions for this selection."
              className="w-48"
            />
          </Field>
          <Field label="Position level">
            <SearchableSelect
              options={options.levels.map((l) => ({ value: l.id, label: l.name }))}
              value={v("levelId")}
              onValueChange={changeLevel}
              placeholder="All levels"
              searchPlaceholder="Search levels…"
              className="w-36"
            />
          </Field>
          <Field label="Branch">
            <SearchableSelect
              options={options.branches.map((b) => ({ value: b.id, label: b.name }))}
              value={v("branchId")}
              onValueChange={(branchId) => set({ branchId })}
              placeholder="All branches"
              searchPlaceholder="Search branches…"
              className="w-40"
            />
          </Field>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">People</legend>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Band">
            <SearchableSelect
              options={options.bands.map((b) => ({ value: b.id, label: b.name }))}
              value={v("bandId")}
              onValueChange={(bandId) => set({ bandId })}
              placeholder="All bands"
              searchPlaceholder="Search bands…"
              className="w-32"
            />
          </Field>
          <Field label="Contract type">
            <Select value={v("contractType")} onChange={(e) => set({ contractType: e.target.value })} className="w-40">
              <option value="">All contract types</option>
              {CONTRACT_TYPES.map((c) => (
                <option key={c} value={c}>
                  {enumLabel(c)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Gender">
            <Select value={v("gender")} onChange={(e) => set({ gender: e.target.value })} className="w-28">
              <option value="">Any</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
            </Select>
          </Field>
          <Field label="Employee status">
            <Select value={v("employmentStatus")} onChange={(e) => set({ employmentStatus: e.target.value })} className="w-32">
              <option value="">Active</option>
              <option value="EXIT">Exited</option>
            </Select>
          </Field>

          <div className="ml-auto flex items-end gap-2">
            <button
              type="button"
              onClick={reset}
              disabled={pending}
              className="h-9 rounded-lg border border-border px-3 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
            >
              Reset
            </button>
            <button
              type="submit"
              disabled={pending || rangeInvalid}
              className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80 disabled:opacity-50"
            >
              {pending ? "Applying…" : "Apply filters"}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}
