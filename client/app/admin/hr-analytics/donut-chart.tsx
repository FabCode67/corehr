"use client"

import { Cell, Pie, PieChart, Tooltip } from "recharts"

import { useChartPalette } from "./chart-palette"
import { ChartTooltip } from "./chart-tooltip"

export interface DonutRow {
  /** Stable identity (enum value, id) — drives the slice color. */
  key: string
  label: string
  value: number
}

const EMPTY = <p className="py-6 text-center text-sm text-muted-foreground">No data for this selection.</p>

/**
 * Donut with its total in the middle and a legend that doubles as the data
 * table (swatch · name · count · share), so no slice is identified by color
 * alone and close values can still be read exactly.
 *
 * - At most `maxSlices` slices: the smallest parts beyond that fold into a
 *   neutral "Other", rather than generating extra hues.
 * - Colors follow the entity, not its rank: slot = position of the row's key
 *   in `colorOrder` (pass the enum's natural order where there is one),
 *   falling back to alphabetical key order. A filter that removes a slice
 *   never repaints the others.
 */
export function DonutChart({
  rows,
  colorOrder,
  centerLabel,
  maxSlices = 6,
  size = 168,
  compact = false,
  title,
}: {
  rows: DonutRow[]
  colorOrder?: readonly string[]
  centerLabel?: string
  maxSlices?: number
  size?: number
  /** Smaller type and legend — for use inside KPI cards. */
  compact?: boolean
  /** Optional small heading above the chart (e.g. "Gender"). */
  title?: string
}) {
  const { colors, other } = useChartPalette()

  const positive = rows.filter((r) => r.value > 0)
  const total = positive.reduce((sum, r) => sum + r.value, 0)

  const order = colorOrder ?? [...positive.map((r) => r.key)].sort()
  const slotOf = (key: string) => {
    const i = order.indexOf(key)
    return i === -1 ? order.length + positive.findIndex((r) => r.key === key) : i
  }

  const sorted = [...positive].sort((a, b) => b.value - a.value)
  const needsOther = sorted.length > maxSlices
  const shown = needsOther ? sorted.slice(0, maxSlices - 1) : sorted
  const rest = needsOther ? sorted.slice(maxSlices - 1) : []

  const slices = [
    ...shown.map((r) => ({ ...r, color: colors[slotOf(r.key) % colors.length] })),
    ...(rest.length
      ? [{ key: "__other__", label: `Other (${rest.length})`, value: rest.reduce((s, r) => s + r.value, 0), color: other }]
      : []),
  ]

  const pct = (value: number) => (total === 0 ? 0 : Math.round((value / total) * 1000) / 10)

  return (
    <div className="flex flex-col gap-2">
      {title ? <p className="text-xs font-medium text-muted-foreground">{title}</p> : null}
      {total === 0 ? (
        EMPTY
      ) : (
        <div className={`flex flex-wrap items-center ${compact ? "gap-3" : "gap-5"}`}>
          <div className="relative shrink-0" style={{ width: size, height: size }}>
            <PieChart width={size} height={size}>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="label"
                innerRadius="64%"
                outerRadius="100%"
                paddingAngle={slices.length > 1 ? 2 : 0}
                cornerRadius={3}
                stroke="none"
                startAngle={90}
                endAngle={-270}
                isAnimationActive={false}
              >
                {slices.map((s) => (
                  <Cell key={s.key} fill={s.color} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
            </PieChart>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className={`${compact ? "text-base" : "text-xl"} font-semibold tabular-nums text-foreground`}>{total.toLocaleString()}</span>
              {centerLabel ? <span className="text-[10px] text-muted-foreground">{centerLabel}</span> : null}
            </div>
          </div>

          <ul className={`flex min-w-36 flex-1 flex-col ${compact ? "gap-1 text-[11px]" : "gap-1.5 text-xs"}`}>
            {slices.map((s) => (
              <li key={s.key} className="flex items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
                <span className="min-w-0 flex-1 truncate text-muted-foreground" title={s.label}>
                  {s.label}
                </span>
                <span className="font-medium tabular-nums text-foreground">{s.value.toLocaleString()}</span>
                <span className="w-11 text-right tabular-nums text-muted-foreground">{pct(s.value)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
