"use client"

import type { ReactNode } from "react"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import { SERIES, useChartPalette } from "./chart-palette"
import { ChartTooltip } from "./chart-tooltip"

const EMPTY_STATE = <p className="py-8 text-center text-sm text-muted-foreground">No data yet.</p>

/** Green/amber/red thresholds shared with the Fill Rate KPI card's pill, so
 *  a department's bar color always agrees with what the top-card status
 *  copy would say about it. */
function fillRateColor(rate: number) {
  if (rate < 50) return "#D4537E"
  if (rate < 75) return "#02A9DA"
  return "#5DCAA5"
}

/**
 * Horizontal-scroll wrapper for the year-trend charts — instead of
 * compressing every year into a fixed-width box (labels overlap once a bank
 * has 8-10+ years on record), the chart's own width grows with the number
 * of data points and the card scrolls horizontally. `minWidthPerPoint`
 * lets dual-series charts (Hiring vs Exit) reserve more room per year than
 * single-series ones.
 */
function ScrollableChart({
  pointCount,
  minWidthPerPoint,
  minWidth = 480,
  height,
  children,
}: {
  pointCount: number
  minWidthPerPoint: number
  minWidth?: number
  height: number
  children: ReactNode
}) {
  const width = Math.max(minWidth, pointCount * minWidthPerPoint)
  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: width, height }}>
        <ResponsiveContainer width="100%" height="100%">
          {children as never}
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export function BandDistributionChart({ data }: { data: { bandName: string; count: number }[] }) {
  const { colors } = useChartPalette()
  if (data.length === 0) return EMPTY_STATE
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
        <defs>
          <linearGradient id="bandFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colors[0]} stopOpacity={1} />
            <stop offset="100%" stopColor={colors[0]} stopOpacity={0.7} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="bandName" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} width={32} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Bar dataKey="count" name="Employees" fill="url(#bandFill)" radius={[4, 4, 0, 0]} maxBarSize={56} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Horizontal bars, one per department, sorted largest-first — replaces the
 *  old donut chart, which became unreadable once the bank had more than a
 *  handful of departments (thin slices, overlapping legend). Horizontal
 *  (not vertical) bars so department names read left-to-right instead of
 *  being rotated, and the chart's height grows with the number of
 *  departments rather than cramming them into a fixed box — the same
 *  "grows with the data" treatment used below for Fill Rate, Ratings, and
 *  Variance by department. */
export function DepartmentBarChart({ data }: { data: { departmentName: string; count: number }[] }) {
  const { colors } = useChartPalette()
  if (data.length === 0) return EMPTY_STATE
  const sorted = [...data].sort((a, b) => b.count - a.count)
  const height = Math.max(240, sorted.length * 40)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={sorted} layout="vertical" margin={{ top: 8, right: 32, left: 8, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
        <YAxis type="category" dataKey="departmentName" tick={{ fontSize: 11 }} width={168} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        {/* One hue: the bars are ranked by length, so color adds nothing —
            cycling colors by rank also repainted departments whenever a
            filter changed the order. */}
        <Bar dataKey="count" name="Employees" fill={colors[0]} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Area-under-line treatment (not a bare line) reads more clearly once a
 *  bank has many years on record — the filled area keeps the eye anchored
 *  to the trend even when points are far apart on a wide, scrollable
 *  chart. */
export function ExitTrendChart({ data }: { data: { year: number; exits: number }[] }) {
  const { colors } = useChartPalette()
  const exitColor = colors[SERIES.exits]
  if (data.length === 0) return EMPTY_STATE
  return (
    <ScrollableChart pointCount={data.length} minWidthPerPoint={70} height={240}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
        <defs>
          <linearGradient id="exitTrendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={exitColor} stopOpacity={0.35} />
            <stop offset="95%" stopColor={exitColor} stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="year" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} width={32} />
        <Tooltip content={<ChartTooltip />} />
        <Area
          type="monotone"
          dataKey="exits"
          name="Exits"
          stroke={exitColor}
          strokeWidth={2}
          fill="url(#exitTrendFill)"
          dot={{ r: 3 }}
          activeDot={{ r: 5 }}
        />
      </AreaChart>
    </ScrollableChart>
  )
}

/**
 * A real bell curve, not grouped bars: ranks are sorted ascending (1
 * Unsatisfactory → 5 Outstanding) so the shape reads left-to-right, and both
 * series use smooth ("natural") curve interpolation. Expected % is the
 * HR-configured reference curve — seeded as the classic 10/20/40/20/10
 * forced curve (see prisma/seed.ts), so it peaks at rank 3 (Succeeded) by
 * design, exactly like a normal distribution. Actual % is the real
 * distribution, drawn as a plain line on top so you can see at a glance
 * whether the org's real ratings are skewing away from that calibration.
 */
export function PerformanceBellCurveChart({
  data,
}: {
  data: { rank: number; label: string; actualPercentage: number; expectedPercentage: number | null }[]
}) {
  if (data.length === 0) return EMPTY_STATE
  const sorted = [...data].sort((a, b) => a.rank - b.rank)
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={sorted} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
        <defs>
          <linearGradient id="expectedCurveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#02A9DA" stopOpacity={0.35} />
            <stop offset="95%" stopColor="#02A9DA" stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id="actualCurveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#0A2647" stopOpacity={0.3} />
            <stop offset="95%" stopColor="#0A2647" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 11 }} unit="%" width={40} />
        <Tooltip content={<ChartTooltip />} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Area
          type="natural"
          dataKey="expectedPercentage"
          name="Expected % (bell curve)"
          stroke="#02A9DA"
          strokeWidth={2}
          fill="url(#expectedCurveFill)"
          connectNulls
          dot={{ r: 3 }}
          activeDot={{ r: 5 }}
        />
        <Area
          type="natural"
          dataKey="actualPercentage"
          name="Actual %"
          stroke="#0A2647"
          strokeWidth={2}
          fill="url(#actualCurveFill)"
          dot={{ r: 3 }}
          activeDot={{ r: 5 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function AgeHistogramChart({ data }: { data: { bucket: string; count: number }[] }) {
  const { colors } = useChartPalette()
  if (data.length === 0) return EMPTY_STATE
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
        <defs>
          <linearGradient id="ageFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colors[SERIES.hires]} stopOpacity={1} />
            <stop offset="100%" stopColor={colors[SERIES.hires]} stopOpacity={0.7} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} width={32} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Bar dataKey="count" name="Employees" fill="url(#ageFill)" radius={[4, 4, 0, 0]} maxBarSize={56} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** % of positions filled per department — sorted worst-first (lowest fill
 *  rate on top) so the departments that most need hiring attention are the
 *  first thing you see, and colored red/amber/green against the same
 *  thresholds as the Fill Rate KPI card's status pill. Horizontal bars with
 *  a height that grows per department, same as DepartmentBarChart, so a
 *  bank with 20+ departments doesn't compress into unreadable rotated
 *  labels. Replaces the old "Positions by Department" chart (total
 *  headcount only, no sense of which departments actually have vacancies)
 *  per request. */
export function PositionFillRateChart({ data }: { data: { name: string; fillRate: number; filled: number; total: number }[] }) {
  if (data.length === 0) return EMPTY_STATE
  const sorted = [...data].sort((a, b) => a.fillRate - b.fillRate)
  const height = Math.max(240, sorted.length * 40)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={sorted} layout="vertical" margin={{ top: 8, right: 32, left: 8, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11 }} unit="%" domain={[0, 100]} />
        <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={168} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Bar dataKey="fillRate" name="Fill Rate" unit="%" radius={[0, 4, 4, 0]} maxBarSize={22}>
          {sorted.map((entry, index) => (
            <Cell key={index} fill={fillRateColor(entry.fillRate)} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Hires/exits tooltip with the year's turnover % appended, so one tooltip
 *  covers both panels of HiringExitTrendChart. */
function TrendTooltip(props: {
  turnoverColor: string
  active?: boolean
  label?: string | number
  payload?: ReadonlyArray<{ payload?: { turnover: number | null } }>
}) {
  const point = props.payload?.[0]?.payload
  const payload = [
    ...((props.payload ?? []) as never[]),
    { name: "Turnover", value: point?.turnover ?? "—", unit: point?.turnover != null ? "%" : "", color: props.turnoverColor },
  ]
  return <ChartTooltip active={props.active} label={props.label} payload={payload as never} />
}

/** Hiring vs Exit trend — hires and exits as side-by-side columns per
 *  year, with the turnover rate (exits ÷ average headcount) as a line in a
 *  second, shorter panel underneath. Counts and percentages are different
 *  scales, so they get separate panels sharing the same years rather than
 *  two y-axes on one chart; hovering a year highlights it in both, and the
 *  tooltip lists all three values. See HrAnalyticsService.hiringExitTrend().
 *  Horizontally scrollable so many years of history stay readable. */
export function HiringExitTrendChart({ data }: { data: { year: number; hires: number; exits: number; turnoverPercent?: number | null }[] }) {
  const { colors } = useChartPalette()
  if (data.length === 0) return EMPTY_STATE
  const rows = data.map((d) => ({ ...d, turnover: d.turnoverPercent ?? null }))
  const width = Math.max(520, rows.length * 90)
  // Same horizontal geometry in both panels so each year lines up.
  const margin = { top: 8, right: 8, left: 0, bottom: 8 }
  const turnoverColor = colors[SERIES.turnover]
  const maxTurnover = Math.max(0, ...rows.map((r) => r.turnover ?? 0))
  // Top of the % axis: a multiple of 4 (at least 4%) so 0 / middle / top
  // are whole numbers.
  const turnoverTop = Math.max(4, Math.ceil(maxTurnover / 4) * 4)

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: width }}>
        <div style={{ height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={margin} barGap={2} barCategoryGap="28%" syncId="hiring-exit-trend">
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} width={40} />
              <Tooltip content={<TrendTooltip turnoverColor={turnoverColor} />} cursor={{ fill: "var(--muted)" }} />
              <Legend
                wrapperStyle={{ fontSize: 11 }}
                itemSorter={null}
                formatter={(value) => <span className="text-muted-foreground">{value}</span>}
              />
              <Bar dataKey="hires" name="Hires" fill={colors[SERIES.hires]} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="exits" name="Exits" fill={colors[SERIES.exits]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 flex items-center gap-1.5 pl-1 text-xs font-medium text-muted-foreground">
          <span className="inline-block h-0.5 w-4 rounded-full" style={{ backgroundColor: turnoverColor }} />
          Turnover rate (% of average headcount)
        </p>
        <div style={{ height: 150 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={margin} syncId="hiring-exit-trend">
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              {/* band scale = points sit at the centre of each year, under
                  that year's columns in the panel above. */}
              <XAxis dataKey="year" tick={{ fontSize: 11 }} scale="band" />
              <YAxis
                tick={{ fontSize: 11 }}
                width={40}
                domain={[0, turnoverTop]}
                ticks={[0, turnoverTop / 2, turnoverTop]}
                tickFormatter={(v: number) => `${v}%`}
              />
              {/* The top panel's tooltip already lists the turnover value;
                  this one only draws the synced hover highlight. */}
              <Tooltip content={() => null} cursor={{ fill: "var(--muted)" }} />
              <Line
                type="monotone"
                dataKey="turnover"
                name="Turnover"
                unit="%"
                stroke={turnoverColor}
                strokeWidth={2}
                connectNulls={false}
                dot={{ r: 4, strokeWidth: 2, fill: turnoverColor, stroke: "var(--card)" }}
                activeDot={{ r: 6, strokeWidth: 2, fill: turnoverColor, stroke: "var(--card)" }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}

/** Horizontal bars, best-first, height grows per department — same pattern
 *  as DepartmentBarChart / PositionFillRateChart so this scales cleanly
 *  past a handful of departments instead of rotating cramped labels. */
export function RatingsByDepartmentChart({ data }: { data: { departmentName: string; averageRating: number }[] }) {
  if (data.length === 0) return EMPTY_STATE
  const sorted = [...data].sort((a, b) => b.averageRating - a.averageRating)
  const height = Math.max(240, sorted.length * 40)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={sorted} layout="vertical" margin={{ top: 8, right: 32, left: 8, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11 }} domain={[0, 5]} />
        <YAxis type="category" dataKey="departmentName" tick={{ fontSize: 11 }} width={168} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Bar dataKey="averageRating" name="Avg. Rating" fill="#02A9DA" radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Rating standard deviation per department — how spread out performance
 *  is, not just its average (see PerformanceAnalyticsService.stdDev()'s doc
 *  comment). A tall bar means a wide gap between the department's best and
 *  worst-rated employees, even if the average looks fine. Sorted
 *  worst-first (highest variance on top) — same "surface the problem
 *  first" ordering as Fill Rate above — and horizontal with a height that
 *  grows per department. */
export function PerformanceVarianceByDepartmentChart({ data }: { data: { departmentName: string; ratingStdDev: number }[] }) {
  if (data.length === 0) return EMPTY_STATE
  const sorted = [...data].sort((a, b) => b.ratingStdDev - a.ratingStdDev)
  const height = Math.max(240, sorted.length * 40)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={sorted} layout="vertical" margin={{ top: 8, right: 32, left: 8, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="departmentName" tick={{ fontSize: 11 }} width={168} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--muted)" }} />
        <Bar dataKey="ratingStdDev" name="Rating Std. Dev." fill="#D4537E" radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  )
}
