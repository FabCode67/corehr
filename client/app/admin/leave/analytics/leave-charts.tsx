"use client"

import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

import { useChartPalette } from "@/app/admin/hr-analytics/chart-palette"
import { ChartTooltip } from "@/app/admin/hr-analytics/chart-tooltip"

const EMPTY = <p className="py-8 text-center text-sm text-muted-foreground">No approved leave for this selection.</p>
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Most leave types the monthly chart stacks before folding the rest into
 *  "Other" — keeps the stack readable and within the 6-color palette. */
const MAX_TYPES = 5

/**
 * Monthly leave — a combined chart: approved days per month as columns
 * stacked by leave type (so you can see what drives each month), with the
 * year's monthly average as a dashed line on the same days axis.
 *
 * Colors follow the leave type via `colorOrder` (the same order the leave
 * type donut uses), so a type is the same color in both charts.
 */
export function MonthlyLeaveChart({
  data,
  colorOrder,
}: {
  data: { month: number; days: number; requests: number; byType?: { leaveTypeId: string; leaveTypeName: string; days: number }[] }[]
  colorOrder: readonly string[]
}) {
  const { colors, other } = useChartPalette()
  const totalDays = data.reduce((s, m) => s + m.days, 0)
  if (totalDays === 0) return EMPTY

  // Rank types by total days; keep the top MAX_TYPES, fold the rest.
  const totals = new Map<string, { name: string; days: number }>()
  for (const m of data) {
    for (const t of m.byType ?? []) {
      const entry = totals.get(t.leaveTypeId) ?? { name: t.leaveTypeName, days: 0 }
      entry.days += t.days
      totals.set(t.leaveTypeId, entry)
    }
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1].days - a[1].days)
  const kept = ranked.length > MAX_TYPES + 1 ? ranked.slice(0, MAX_TYPES) : ranked
  const keptIds = new Set(kept.map(([id]) => id))
  const hasOther = kept.length < ranked.length
  // Older API without the breakdown: fall back to one "Days" series.
  const stacked = ranked.length > 0

  const slot = (id: string) => {
    const i = colorOrder.indexOf(id)
    return i === -1 ? colorOrder.length + kept.findIndex(([k]) => k === id) : i
  }

  const average = Math.round((totalDays / 12) * 10) / 10
  const rows = data.map((m) => {
    const row: Record<string, number | string> = { month: MONTHS[m.month - 1] ?? String(m.month), average }
    if (!stacked) row.days = m.days
    for (const t of m.byType ?? []) {
      const key = keptIds.has(t.leaveTypeId) ? t.leaveTypeId : "__other__"
      row[key] = ((row[key] as number) ?? 0) + t.days
    }
    return row
  })

  return (
    <ResponsiveContainer width="100%" height={320}>
      <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 8 }} barCategoryGap="22%">
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} width={36} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Legend wrapperStyle={{ fontSize: 11 }} itemSorter={null} formatter={(value) => <span className="text-muted-foreground">{value}</span>} />
        {stacked ? (
          <>
            {kept.map(([id, t], i) => (
              <Bar
                key={id}
                dataKey={id}
                name={t.name}
                stackId="days"
                fill={colors[slot(id) % colors.length]}
                maxBarSize={44}
                radius={!hasOther && i === kept.length - 1 ? [4, 4, 0, 0] : undefined}
              />
            ))}
            {hasOther ? <Bar dataKey="__other__" name="Other" stackId="days" fill={other} maxBarSize={44} radius={[4, 4, 0, 0]} /> : null}
          </>
        ) : (
          <Bar dataKey="days" name="Days" fill={colors[0]} maxBarSize={44} radius={[4, 4, 0, 0]} />
        )}
        <Line type="monotone" dataKey="average" name="Monthly average" stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

function DaysTooltip({ active, payload, label }: { active?: boolean; payload?: ReadonlyArray<{ payload?: { days: number; requests: number } }>; label?: string }) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <div className="min-w-32 rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 border-b border-border pb-1 font-semibold text-foreground">{label}</p>
      <p className="flex justify-between gap-3">
        <span className="text-muted-foreground">Days taken</span>
        <span className="font-semibold text-foreground">{row.days}</span>
      </p>
      <p className="flex justify-between gap-3">
        <span className="text-muted-foreground">Requests</span>
        <span className="font-semibold text-foreground">{row.requests}</span>
      </p>
    </div>
  )
}

/** Ranked bars (largest first) — the right form for a long list of
 *  departments or branches; one hue, height grows with the list. */
export function RankedDaysChart({ rows }: { rows: { label: string; days: number; requests: number }[] }) {
  const { colors } = useChartPalette()
  if (rows.length === 0) return EMPTY
  const sorted = [...rows].sort((a, b) => b.days - a.days)
  const height = Math.max(200, sorted.length * 38)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={sorted} layout="vertical" margin={{ top: 4, right: 40, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
        <YAxis type="category" dataKey="label" tick={{ fontSize: 11 }} width={150} />
        <Tooltip content={<DaysTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Bar
          dataKey="days"
          name="Days taken"
          fill={colors[0]}
          radius={[0, 4, 4, 0]}
          maxBarSize={22}
          label={{ position: "right", fontSize: 11, fill: "var(--muted-foreground)" }}
        />
      </BarChart>
    </ResponsiveContainer>
  )
}
