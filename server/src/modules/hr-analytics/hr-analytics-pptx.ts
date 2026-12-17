import PptxGenJS from "pptxgenjs"

import { resolveLogoPath } from "./report-theme"

/**
 * Slide-building toolkit for the HR Analytics PowerPoint exports (the fixed
 * "HR Workforce Dashboard" deck and the Custom Report Builder deck), so both
 * share one professional look and one set of reliability guards.
 *
 * Design
 * - 16:9 widescreen, a branded master (accent bar, footer with report name +
 *   period, slide numbers) on every content slide.
 * - Charts follow the dashboard (client/app/admin/hr-analytics/charts.tsx +
 *   donut-chart.tsx): donuts for part-to-whole with a legend that lists every
 *   slice's count and share; a combined column + line chart for hires vs.
 *   exits (one shared axis); ranked bars only where there are many
 *   categories to compare (departments).
 * - Same validated categorical palette as the dashboard's chart-palette.ts,
 *   assigned by entity (stable keys), never by rank; > maxSlices parts fold
 *   into a neutral "Other".
 * - All charts are native PowerPoint charts, so they stay editable.
 *
 * Reliability
 * - Every text/label goes through clean(): strips characters that are
 *   illegal in XML (a stray control character in an employee or department
 *   name otherwise makes PowerPoint report the file as damaged).
 * - Every number goes through num(): NaN/Infinity/null become 0.
 * - A chart is only drawn when it has at least one non-zero value; otherwise
 *   the panel shows a "No data for this selection" note. (An empty or
 *   all-zero chart is the most common cause of a "repair" prompt.)
 * - Long category lists are capped (top N, with a "showing N of M" note) so
 *   labels stay readable.
 */

export const DECK = {
  width: 13.333,
  height: 7.5,
  marginX: 0.5,
  contentTop: 1.3,
  contentBottom: 6.85,
  fonts: { heading: "Century Gothic", body: "Calibri" },
  colors: {
    navy: "00295D",
    accent: "2563B8",
    cyan: "02C0F4",
    text: "1F2937",
    muted: "6B7280",
    faint: "9CA3AF",
    border: "E5E7EB",
    panel: "F8FAFC",
    white: "FFFFFF",
    track: "E5E7EB",
  },
  /** Same order and values as the dashboard's CHART_COLORS_LIGHT. */
  palette: ["2563B8", "E07A2E", "00A3A3", "6A5ACD", "D4537E", "B8860B"],
  other: "7D8696",
  series: { hires: "00A3A3", exits: "E07A2E", net: "2563B8" },
  status: { good: "2E8B57", warn: "C77C02", bad: "C0392B" },
} as const

export type Tone = "good" | "warn" | "bad"
export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export interface PartRow {
  key: string
  label: string
  value: number
}

const MASTER = "NEXA_CONTENT"

// eslint-disable-next-line no-control-regex
const XML_ILLEGAL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g

/** Text safe to put in slide XML. */
export function clean(value: unknown, maxLength = 0): string {
  const text = String(value ?? "")
    .replace(XML_ILLEGAL, "")
    .trim()
  if (maxLength > 0 && text.length > maxLength) return `${text.slice(0, maxLength - 1)}…`
  return text
}

/** Finite number or 0. */
export function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : 0
}

export function pct(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.round((part / whole) * 1000) / 10
}

/** Folds parts beyond `maxSlices` into "Other" and assigns each kept part a
 *  stable palette color by its position in `colorOrder` (falls back to
 *  alphabetical key order), so a part keeps its color across filters. */
/** Palette color for a stable key, by its position in `colorOrder`. */
export function colorFor(key: string, colorOrder: readonly string[], fallbackIndex = 0): string {
  const i = colorOrder.indexOf(key)
  return DECK.palette[(i === -1 ? colorOrder.length + fallbackIndex : i) % DECK.palette.length]
}

export function foldParts(rows: PartRow[], opts: { maxSlices?: number; colorOrder?: readonly string[] } = {}) {
  const maxSlices = opts.maxSlices ?? 6
  const positive = rows.map((r) => ({ ...r, value: num(r.value) })).filter((r) => r.value > 0)
  const order = opts.colorOrder ?? positive.map((r) => r.key).sort()
  const slot = (key: string) => {
    const i = order.indexOf(key)
    return i === -1 ? order.length + positive.findIndex((r) => r.key === key) : i
  }
  const sorted = [...positive].sort((a, b) => b.value - a.value)
  const needsOther = sorted.length > maxSlices
  const shown = needsOther ? sorted.slice(0, maxSlices - 1) : sorted
  const rest = needsOther ? sorted.slice(maxSlices - 1) : []
  const parts = [
    ...shown.map((r) => ({ label: clean(r.label, 40), value: r.value, color: DECK.palette[slot(r.key) % DECK.palette.length] as string })),
    ...(rest.length ? [{ label: `Other (${rest.length})`, value: rest.reduce((s, r) => s + r.value, 0), color: DECK.other as string }] : []),
  ]
  const total = parts.reduce((s, p) => s + p.value, 0)
  return { parts, total }
}

export class HrDeck {
  readonly pptx: PptxGenJS

  constructor(meta: { title: string; footer: string; author: string }) {
    this.pptx = new PptxGenJS()
    this.pptx.layout = "LAYOUT_WIDE"
    this.pptx.title = clean(meta.title)
    this.pptx.subject = "HR Analytics"
    this.pptx.company = "NCBA Rwanda"
    this.pptx.author = clean(meta.author)
    this.pptx.theme = { headFontFace: DECK.fonts.heading, bodyFontFace: DECK.fonts.body }

    const footerY = DECK.height - 0.45
    this.pptx.defineSlideMaster({
      title: MASTER,
      background: { color: DECK.colors.white },
      objects: [
        { rect: { x: 0, y: 0, w: DECK.width, h: 0.08, fill: { color: DECK.colors.navy } } },
        { rect: { x: 0, y: 0.08, w: 1.6, h: 0.04, fill: { color: DECK.colors.cyan } } },
        { line: { x: DECK.marginX, y: footerY - 0.08, w: DECK.width - DECK.marginX * 2, h: 0, line: { color: DECK.colors.border, width: 0.75 } } },
        {
          text: {
            text: clean(meta.footer, 140),
            options: { x: DECK.marginX, y: footerY, w: 10, h: 0.3, fontFace: DECK.fonts.body, fontSize: 9, color: DECK.colors.faint },
          },
        },
      ],
      slideNumber: { x: DECK.width - DECK.marginX - 0.6, y: footerY, w: 0.6, h: 0.3, fontFace: DECK.fonts.body, fontSize: 9, color: DECK.colors.faint, align: "right" },
    })
  }

  // ---- Slides ---------------------------------------------------------------

  cover(info: { eyebrow: string; title: string; period: string; department?: string | null; generatedAt: string; generatedBy: string }) {
    const slide = this.pptx.addSlide()
    slide.background = { color: DECK.colors.white }
    // Brand panel on the left third.
    slide.addShape(this.pptx.ShapeType.rect, { x: 0, y: 0, w: 4.4, h: DECK.height, fill: { color: DECK.colors.navy }, line: { type: "none" } })
    slide.addShape(this.pptx.ShapeType.rect, { x: 4.4, y: 0, w: 0.08, h: DECK.height, fill: { color: DECK.colors.cyan }, line: { type: "none" } })

    const logoPath = resolveLogoPath()
    // The logo is drawn on a white tile so it reads on the navy panel
    // whatever its own background is.
    slide.addShape(this.pptx.ShapeType.roundRect, { x: 0.6, y: 0.6, w: 2.4, h: 1.0, rectRadius: 0.08, fill: { color: DECK.colors.white }, line: { type: "none" } })
    if (logoPath) {
      slide.addImage({ path: logoPath, x: 0.75, y: 0.7, w: 2.1, h: 0.8, sizing: { type: "contain", w: 2.1, h: 0.8 } })
    } else {
      slide.addText("NCBA", { x: 0.6, y: 0.6, w: 2.4, h: 1.0, fontFace: DECK.fonts.heading, fontSize: 24, bold: true, color: DECK.colors.navy, align: "center", valign: "middle" })
    }
    slide.addText("NEXA · People & Culture", { x: 0.6, y: 6.5, w: 3.6, h: 0.35, fontFace: DECK.fonts.body, fontSize: 11, color: "C9D6EA" })

    const x = 5.2
    slide.addText(clean(info.eyebrow).toUpperCase(), { x, y: 2.0, w: 7.6, h: 0.35, fontFace: DECK.fonts.body, fontSize: 12, bold: true, color: DECK.colors.accent, charSpacing: 2 })
    slide.addText(clean(info.title), { x, y: 2.4, w: 7.6, h: 1.1, fontFace: DECK.fonts.heading, fontSize: 36, bold: true, color: DECK.colors.navy, valign: "top", fit: "shrink" })
    slide.addText(clean(info.period), { x, y: 3.55, w: 7.6, h: 0.45, fontFace: DECK.fonts.body, fontSize: 18, color: DECK.colors.text })
    if (info.department) {
      slide.addText(`Department: ${clean(info.department)}`, { x, y: 4.0, w: 7.6, h: 0.4, fontFace: DECK.fonts.body, fontSize: 14, color: DECK.colors.muted })
    }
    slide.addText(
      [
        { text: "Generated  ", options: { color: DECK.colors.faint } },
        { text: clean(info.generatedAt), options: { color: DECK.colors.text, breakLine: true } },
        { text: "Prepared by  ", options: { color: DECK.colors.faint } },
        { text: clean(info.generatedBy), options: { color: DECK.colors.text } },
      ],
      { x, y: 5.9, w: 7.6, h: 0.7, fontFace: DECK.fonts.body, fontSize: 11, valign: "bottom" }
    )
    slide.addText("Confidential — for internal use only", { x, y: 6.75, w: 7.6, h: 0.3, fontFace: DECK.fonts.body, fontSize: 9, italic: true, color: DECK.colors.faint })
    return slide
  }

  /** Section divider — a navy slide with the section name. */
  divider(title: string, subtitle?: string) {
    const slide = this.pptx.addSlide()
    slide.background = { color: DECK.colors.navy }
    slide.addShape(this.pptx.ShapeType.rect, { x: DECK.marginX, y: 3.2, w: 0.9, h: 0.06, fill: { color: DECK.colors.cyan }, line: { type: "none" } })
    slide.addText(clean(title), { x: DECK.marginX, y: 3.4, w: 12, h: 0.9, fontFace: DECK.fonts.heading, fontSize: 32, bold: true, color: DECK.colors.white })
    if (subtitle) slide.addText(clean(subtitle), { x: DECK.marginX, y: 4.3, w: 12, h: 0.5, fontFace: DECK.fonts.body, fontSize: 14, color: "C9D6EA" })
    return slide
  }

  /** A content slide on the branded master with a title and optional subtitle. */
  content(title: string, subtitle?: string) {
    const slide = this.pptx.addSlide({ masterName: MASTER })
    slide.addText(clean(title), { x: DECK.marginX, y: 0.3, w: 12.3, h: 0.55, fontFace: DECK.fonts.heading, fontSize: 24, bold: true, color: DECK.colors.navy })
    if (subtitle) slide.addText(clean(subtitle), { x: DECK.marginX, y: 0.82, w: 12.3, h: 0.35, fontFace: DECK.fonts.body, fontSize: 12, color: DECK.colors.muted })
    return slide
  }

  // ---- Building blocks -----------------------------------------------------

  /** Light rounded panel with a title; returns the inner box for content. */
  panel(slide: PptxGenJS.Slide, box: Box, title?: string, note?: string): Box {
    slide.addShape(this.pptx.ShapeType.roundRect, {
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      rectRadius: 0.08,
      fill: { color: DECK.colors.panel },
      line: { color: DECK.colors.border, width: 0.75 },
    })
    let top = box.y + 0.15
    if (title) {
      slide.addText(clean(title), { x: box.x + 0.2, y: top, w: box.w - 0.4, h: 0.32, fontFace: DECK.fonts.heading, fontSize: 13, bold: true, color: DECK.colors.navy })
      top += 0.34
    }
    if (note) {
      slide.addText(clean(note), { x: box.x + 0.2, y: top, w: box.w - 0.4, h: 0.26, fontFace: DECK.fonts.body, fontSize: 9.5, color: DECK.colors.muted })
      top += 0.28
    }
    return { x: box.x + 0.2, y: top + 0.05, w: box.w - 0.4, h: box.y + box.h - top - 0.2 }
  }

  noData(slide: PptxGenJS.Slide, box: Box, message = "No data for this selection.") {
    slide.addText(message, { x: box.x, y: box.y, w: box.w, h: box.h, fontFace: DECK.fonts.body, fontSize: 11, italic: true, color: DECK.colors.faint, align: "center", valign: "middle" })
  }

  /** Donut + legend list (swatch, name, count, share) with the total in the
   *  hole. The legend sits to the right when the box is wide, below otherwise. */
  donut(slide: PptxGenJS.Slide, box: Box, rows: PartRow[], opts: { centerLabel?: string; colorOrder?: readonly string[]; maxSlices?: number } = {}) {
    const { parts, total } = foldParts(rows, opts)
    if (total <= 0) return this.noData(slide, box)

    const wide = box.w >= box.h * 1.2
    const size = Math.min(wide ? box.h : box.h * 0.55, wide ? box.w * 0.45 : box.w, 3.2)
    const chartX = wide ? box.x : box.x + (box.w - size) / 2
    const chartY = wide ? box.y + (box.h - size) / 2 : box.y

    slide.addChart(
      this.pptx.ChartType.doughnut,
      [{ name: "Share", labels: parts.map((p) => p.label), values: parts.map((p) => p.value) }],
      {
        x: chartX,
        y: chartY,
        w: size,
        h: size,
        holeSize: 62,
        chartColors: parts.map((p) => p.color),
        dataBorder: { pt: 1.5, color: DECK.colors.panel },
        showLegend: false,
        showTitle: false,
        showValue: false,
        showPercent: false,
        showLabel: false,
        firstSliceAng: 0,
      }
    )
    slide.addText(
      [
        { text: total.toLocaleString("en-GB"), options: { fontSize: Math.max(12, Math.min(22, size * 7)), bold: true, color: DECK.colors.text, breakLine: true } },
        ...(opts.centerLabel ? [{ text: clean(opts.centerLabel), options: { fontSize: 9, color: DECK.colors.muted } }] : []),
      ],
      { x: chartX, y: chartY + size / 2 - 0.35, w: size, h: 0.7, fontFace: DECK.fonts.body, align: "center", valign: "middle" }
    )

    const legend: Box = wide
      ? { x: box.x + size + 0.3, y: box.y, w: box.w - size - 0.3, h: box.h }
      : { x: box.x, y: box.y + size + 0.15, w: box.w, h: box.h - size - 0.15 }
    this.legendList(slide, legend, parts, total)
  }

  /** Swatch · name · count · % rows, vertically centered in the box. */
  private legendList(slide: PptxGenJS.Slide, box: Box, parts: { label: string; value: number; color: string }[], total: number) {
    const rowH = Math.min(0.32, box.h / Math.max(1, parts.length))
    const startY = box.y + Math.max(0, (box.h - rowH * parts.length) / 2)
    const fontSize = rowH < 0.26 ? 9 : 10.5
    parts.forEach((p, i) => {
      const y = startY + i * rowH
      slide.addShape(this.pptx.ShapeType.roundRect, { x: box.x, y: y + rowH / 2 - 0.06, w: 0.12, h: 0.12, rectRadius: 0.02, fill: { color: p.color }, line: { type: "none" } })
      slide.addText(p.label, { x: box.x + 0.2, y, w: box.w - 1.55, h: rowH, fontFace: DECK.fonts.body, fontSize, color: DECK.colors.text, valign: "middle", fit: "shrink" })
      slide.addText(p.value.toLocaleString("en-GB"), { x: box.x + box.w - 1.35, y, w: 0.65, h: rowH, fontFace: DECK.fonts.body, fontSize, bold: true, color: DECK.colors.text, align: "right", valign: "middle" })
      slide.addText(`${pct(p.value, total)}%`, { x: box.x + box.w - 0.68, y, w: 0.68, h: rowH, fontFace: DECK.fonts.body, fontSize, color: DECK.colors.muted, align: "right", valign: "middle" })
    })
  }

  /** Vertical columns for ordered categories (age bands, grades, years). */
  columns(slide: PptxGenJS.Slide, box: Box, rows: { label: string; value: number }[], opts: { color?: string; name?: string; unit?: "%" | "" } = {}) {
    const data = rows.map((r) => ({ label: clean(r.label, 24), value: num(r.value) }))
    if (!data.some((d) => d.value !== 0)) return this.noData(slide, box)
    slide.addChart(this.pptx.ChartType.bar, [{ name: clean(opts.name ?? "Employees"), labels: data.map((d) => d.label), values: data.map((d) => d.value) }], {
      ...this.axisStyle(box),
      barDir: "col",
      barGapWidthPct: 60,
      chartColors: [opts.color ?? DECK.palette[0]],
      showLegend: false,
      showValue: true,
      dataLabelPosition: "outEnd",
      dataLabelFontSize: 9,
      dataLabelColor: DECK.colors.text,
      dataLabelFormatCode: opts.unit === "%" ? '0.0"%"' : "#,##0",
      // Columns always start at zero, or small differences look huge.
      valAxisMinVal: 0,
    })
  }

  /** Ranked horizontal bars — only for long category lists (departments),
   *  where bars on one baseline compare better than slices. Capped at `max`
   *  rows with a note. `colors` (one per row) overrides the single hue,
   *  e.g. for status coloring. */
  rankedBars(
    slide: PptxGenJS.Slide,
    box: Box,
    rows: { label: string; value: number; color?: string }[],
    opts: { color?: string; name?: string; max?: number; unit?: "%" | ""; maxVal?: number } = {}
  ) {
    const max = opts.max ?? 12
    const data = rows.map((r) => ({ label: clean(r.label, 34), value: num(r.value), color: r.color }))
    if (data.length === 0) return this.noData(slide, box)
    const shown = data.slice(0, max)
    let chartBox = box
    if (data.length > max) {
      slide.addText(`Showing ${max} of ${data.length}`, { x: box.x, y: box.y + box.h - 0.25, w: box.w, h: 0.25, fontFace: DECK.fonts.body, fontSize: 9, italic: true, color: DECK.colors.faint, align: "right" })
      chartBox = { ...box, h: box.h - 0.28 }
    }
    // pptxgenjs draws the first category at the bottom of a horizontal bar
    // chart; reverse so the list reads top-down in the given order.
    const ordered = [...shown].reverse()
    const perRowColors = ordered.every((d) => d.color)
    slide.addChart(this.pptx.ChartType.bar, [{ name: clean(opts.name ?? "Employees"), labels: ordered.map((d) => d.label), values: ordered.map((d) => d.value) }], {
      ...this.axisStyle(chartBox),
      barDir: "bar",
      barGapWidthPct: 45,
      chartColors: perRowColors ? ordered.map((d) => d.color as string) : [opts.color ?? DECK.palette[0]],
      showLegend: false,
      showValue: true,
      dataLabelPosition: "outEnd",
      dataLabelFontSize: 9,
      dataLabelColor: DECK.colors.text,
      dataLabelFormatCode: opts.unit === "%" ? '0.0"%"' : "#,##0.##",
      valAxisHidden: true,
      valGridLine: { style: "none" },
      valAxisMinVal: 0,
      ...(opts.maxVal !== undefined ? { valAxisMaxVal: opts.maxVal } : {}),
    })
  }

  /** Hires and exits as clustered columns with the net change (hires −
   *  exits) as a line — one shared axis, like the dashboard. */
  hiringExitCombo(slide: PptxGenJS.Slide, box: Box, rows: { year: number | string; hires: number; exits: number }[]) {
    const data = rows.map((r) => ({ label: clean(r.year), hires: num(r.hires), exits: num(r.exits) }))
    if (!data.some((d) => d.hires || d.exits)) return this.noData(slide, box)
    const labels = data.map((d) => d.label)
    const comboOptions: PptxGenJS.IChartOpts = { ...this.axisStyle(box), showLegend: true, legendPos: "b", legendFontSize: 10, legendColor: DECK.colors.muted }
    slide.addChart(
      [
        {
          type: this.pptx.ChartType.bar,
          data: [
            { name: "Hires", labels, values: data.map((d) => d.hires) },
            { name: "Exits", labels, values: data.map((d) => d.exits) },
          ],
          options: { barDir: "col", barGrouping: "clustered", barGapWidthPct: 70, chartColors: [DECK.series.hires, DECK.series.exits] },
        },
        {
          type: this.pptx.ChartType.line,
          data: [{ name: "Net change", labels, values: data.map((d) => d.hires - d.exits) }],
          options: { chartColors: [DECK.series.net], lineSize: 2.25, lineDataSymbol: "circle", lineDataSymbolSize: 7, lineDataSymbolLineColor: DECK.colors.white },
        },
      ],
      // For multi-type charts pptxgenjs takes the options as the 2nd
      // argument (its typings only describe the single-type form).
      comboOptions as unknown as PptxGenJS.OptsChartData[]
    )
  }

  /** Columns stacked by series (e.g. leave days per month by leave type)
   *  with a reference line (e.g. the monthly average) on the same axis. */
  stackedColumnsWithLine(
    slide: PptxGenJS.Slide,
    box: Box,
    labels: string[],
    series: { name: string; values: number[]; color: string }[],
    line: { name: string; values: number[]; color: string }
  ) {
    const safeLabels = labels.map((l) => clean(l, 16))
    const bars = series
      .map((s) => ({ name: clean(s.name, 40), labels: safeLabels, values: s.values.map(num), color: s.color }))
      .filter((s) => s.values.some((v) => v !== 0))
    if (bars.length === 0) return this.noData(slide, box)
    const comboOptions: PptxGenJS.IChartOpts = { ...this.axisStyle(box), valAxisMinVal: 0, showLegend: true, legendPos: "b", legendFontSize: 10, legendColor: DECK.colors.muted }
    slide.addChart(
      [
        {
          type: this.pptx.ChartType.bar,
          data: bars.map(({ name, labels: l, values }) => ({ name, labels: l, values })),
          options: { barDir: "col", barGrouping: "stacked", barGapWidthPct: 55, chartColors: bars.map((b) => b.color) },
        },
        {
          type: this.pptx.ChartType.line,
          data: [{ name: clean(line.name), labels: safeLabels, values: line.values.map(num) }],
          options: { chartColors: [line.color], lineSize: 2, lineDash: "dash", lineDataSymbol: "none" },
        },
      ],
      comboOptions as unknown as PptxGenJS.OptsChartData[]
    )
  }

  /** Two or more lines over ordered categories (e.g. actual vs expected). */
  lines(slide: PptxGenJS.Slide, box: Box, labels: string[], series: { name: string; values: number[]; color: string }[], opts: { unit?: "%" } = {}) {
    const safeLabels = labels.map((l) => clean(l, 24))
    const safeSeries = series.map((s) => ({ name: clean(s.name), labels: safeLabels, values: s.values.map(num) }))
    if (safeLabels.length === 0 || !safeSeries.some((s) => s.values.some((v) => v !== 0))) return this.noData(slide, box)
    slide.addChart(this.pptx.ChartType.line, safeSeries, {
      ...this.axisStyle(box),
      chartColors: series.map((s) => s.color),
      lineSize: 2.25,
      lineSmooth: true,
      lineDataSymbol: "circle",
      lineDataSymbolSize: 7,
      showLegend: true,
      legendPos: "b",
      legendFontSize: 10,
      legendColor: DECK.colors.muted,
      ...(opts.unit === "%" ? { valAxisLabelFormatCode: '0"%"' } : {}),
    })
  }

  /** Progress ring for a single percentage, with the value in the middle. */
  gauge(slide: PptxGenJS.Slide, x: number, y: number, size: number, percent: number, color: string) {
    const p = Math.min(100, Math.max(0, num(percent)))
    slide.addChart(this.pptx.ChartType.doughnut, [{ name: "Value", labels: ["Value", "Remaining"], values: [p, 100 - p || 0.0001] }], {
      x,
      y,
      w: size,
      h: size,
      holeSize: 72,
      chartColors: [color, DECK.colors.track],
      dataBorder: { pt: 0.5, color: DECK.colors.white },
      showLegend: false,
      showTitle: false,
      showValue: false,
      showPercent: false,
      showLabel: false,
      firstSliceAng: 0,
    })
    // Small rings sit next to the headline number, which already shows the value.
    if (size < 1) return
    slide.addText(`${Math.round(p)}%`, { x, y: y + size / 2 - 0.2, w: size, h: 0.4, fontFace: DECK.fonts.body, fontSize: Math.max(10, Math.min(18, size * 9)), bold: true, color: DECK.colors.text, align: "center", valign: "middle" })
  }

  /** KPI tile: accent strip, label, big value, subtitle; returns the free
   *  area beneath for a mini visual. */
  kpi(slide: PptxGenJS.Slide, box: Box, accent: string, label: string, value: string, subtitle?: string): Box {
    slide.addShape(this.pptx.ShapeType.roundRect, { x: box.x, y: box.y, w: box.w, h: box.h, rectRadius: 0.08, fill: { color: DECK.colors.white }, line: { color: DECK.colors.border, width: 0.75 } })
    slide.addShape(this.pptx.ShapeType.rect, { x: box.x + 0.08, y: box.y, w: box.w - 0.16, h: 0.06, fill: { color: accent }, line: { type: "none" } })
    slide.addText(clean(label).toUpperCase(), { x: box.x + 0.2, y: box.y + 0.16, w: box.w - 0.4, h: 0.26, fontFace: DECK.fonts.body, fontSize: 9, bold: true, color: DECK.colors.muted, charSpacing: 1 })
    slide.addText(clean(value), { x: box.x + 0.2, y: box.y + 0.42, w: box.w - 0.4, h: 0.55, fontFace: DECK.fonts.heading, fontSize: 26, bold: true, color: DECK.colors.text, fit: "shrink" })
    let top = box.y + 0.98
    if (subtitle) {
      slide.addText(clean(subtitle), { x: box.x + 0.2, y: top, w: box.w - 0.4, h: 0.28, fontFace: DECK.fonts.body, fontSize: 9.5, color: DECK.colors.muted, fit: "shrink" })
      top += 0.3
    }
    return { x: box.x + 0.2, y: top + 0.05, w: box.w - 0.4, h: box.y + box.h - top - 0.2 }
  }

  /** Status pill: colored dot + label, so status is never color alone. */
  pill(slide: PptxGenJS.Slide, box: { x: number; y: number; w: number }, tone: Tone, text: string) {
    const color = DECK.status[tone]
    slide.addShape(this.pptx.ShapeType.roundRect, { x: box.x, y: box.y, w: box.w, h: 0.3, rectRadius: 0.06, fill: { color, transparency: 88 }, line: { type: "none" } })
    slide.addText(
      [
        { text: tone === "good" ? "✓  " : "●  ", options: { color } },
        { text: clean(text), options: { color: DECK.colors.text } },
      ],
      { x: box.x, y: box.y, w: box.w, h: 0.3, fontFace: DECK.fonts.body, fontSize: 9.5, bold: true, align: "center", valign: "middle" }
    )
  }

  /** Two-part horizontal split bar (e.g. male/female) with labels under it. */
  splitBar(slide: PptxGenJS.Slide, box: { x: number; y: number; w: number }, left: { label: string; value: number; color: string }, right: { label: string; value: number; color: string }) {
    const total = num(left.value) + num(right.value)
    if (total === 0) {
      slide.addShape(this.pptx.ShapeType.rect, { x: box.x, y: box.y, w: box.w, h: 0.14, fill: { color: DECK.colors.track }, line: { type: "none" } })
      slide.addText("No data", { x: box.x, y: box.y + 0.2, w: box.w, h: 0.25, fontFace: DECK.fonts.body, fontSize: 9, color: DECK.colors.faint })
      return
    }
    const leftW = box.w * (num(left.value) / total)
    if (leftW > 0.01) slide.addShape(this.pptx.ShapeType.rect, { x: box.x, y: box.y, w: leftW, h: 0.14, fill: { color: left.color }, line: { type: "none" } })
    if (box.w - leftW > 0.01) slide.addShape(this.pptx.ShapeType.rect, { x: box.x + leftW, y: box.y, w: box.w - leftW, h: 0.14, fill: { color: right.color }, line: { type: "none" } })
    slide.addText(`${clean(left.label)} ${num(left.value).toLocaleString("en-GB")} (${pct(num(left.value), total)}%)`, { x: box.x, y: box.y + 0.2, w: box.w / 2, h: 0.25, fontFace: DECK.fonts.body, fontSize: 9, color: DECK.colors.muted })
    slide.addText(`${clean(right.label)} ${num(right.value).toLocaleString("en-GB")} (${pct(num(right.value), total)}%)`, { x: box.x + box.w / 2, y: box.y + 0.2, w: box.w / 2, h: 0.25, fontFace: DECK.fonts.body, fontSize: 9, color: DECK.colors.muted, align: "right" })
  }

  /** Label/value pairs in a column (small stats inside a tile or panel). */
  stats(slide: PptxGenJS.Slide, box: Box, rows: [string, string][]) {
    const rowH = Math.min(0.55, box.h / Math.max(1, rows.length))
    rows.forEach(([label, value], i) => {
      const y = box.y + i * rowH
      slide.addText(clean(label), { x: box.x, y, w: box.w, h: 0.22, fontFace: DECK.fonts.body, fontSize: 9, color: DECK.colors.muted })
      slide.addText(clean(value), { x: box.x, y: y + 0.2, w: box.w, h: 0.3, fontFace: DECK.fonts.body, fontSize: 14, bold: true, color: DECK.colors.text })
    })
  }

  /** Numbered cards for insights / recommendations. */
  numberedList(slide: PptxGenJS.Slide, box: Box, lines: string[], accent: string = DECK.colors.accent) {
    const items = lines.map((l) => clean(l, 400)).filter(Boolean)
    if (items.length === 0) return this.noData(slide, box, "Nothing to report for this selection.")
    const gap = 0.14
    const cardH = Math.min(1.1, (box.h - gap * (items.length - 1)) / items.length)
    items.forEach((text, i) => {
      const y = box.y + i * (cardH + gap)
      slide.addShape(this.pptx.ShapeType.roundRect, { x: box.x, y, w: box.w, h: cardH, rectRadius: 0.06, fill: { color: DECK.colors.white }, line: { color: DECK.colors.border, width: 0.75 } })
      slide.addShape(this.pptx.ShapeType.ellipse, { x: box.x + 0.18, y: y + cardH / 2 - 0.19, w: 0.38, h: 0.38, fill: { color: accent }, line: { type: "none" } })
      slide.addText(String(i + 1), { x: box.x + 0.18, y: y + cardH / 2 - 0.19, w: 0.38, h: 0.38, fontFace: DECK.fonts.body, fontSize: 12, bold: true, color: DECK.colors.white, align: "center", valign: "middle" })
      slide.addText(text, { x: box.x + 0.72, y: y + 0.06, w: box.w - 0.9, h: cardH - 0.12, fontFace: DECK.fonts.body, fontSize: 12, color: DECK.colors.text, valign: "middle", fit: "shrink" })
    })
  }

  /** "Key takeaway" strip along the bottom of a slide. */
  takeaway(slide: PptxGenJS.Slide, lines: string[] | undefined, y = 6.15) {
    const items = (lines ?? []).map((l) => clean(l, 300)).filter(Boolean)
    if (items.length === 0) return
    const x = DECK.marginX
    const w = DECK.width - DECK.marginX * 2
    slide.addShape(this.pptx.ShapeType.roundRect, { x, y, w, h: 0.6, rectRadius: 0.06, fill: { color: "EEF4FB" }, line: { type: "none" } })
    slide.addShape(this.pptx.ShapeType.rect, { x, y, w: 0.07, h: 0.6, fill: { color: DECK.colors.accent }, line: { type: "none" } })
    slide.addText(
      [
        { text: "Key takeaway  ", options: { bold: true, color: DECK.colors.accent } },
        { text: items.join("  "), options: { color: DECK.colors.text } },
      ],
      { x: x + 0.25, y, w: w - 0.4, h: 0.6, fontFace: DECK.fonts.body, fontSize: 11, valign: "middle", fit: "shrink" }
    )
  }

  /** Styled two-or-more column table with a navy header row. */
  table(slide: PptxGenJS.Slide, box: Box, header: string[], rows: (string | number)[][], colW?: number[]) {
    const numericCol = header.map((_, j) => j > 0 && rows.length > 0 && rows.every((r) => /^-?[\d.,]+%?$/.test(String(r[j] ?? "").trim())))
    const head = header.map((h, j) => ({ text: clean(h), options: { bold: true, color: DECK.colors.white, fill: { color: DECK.colors.navy }, align: (numericCol[j] ? "right" : "left") as "left" | "right" } }))
    const body = rows.map((r, i) =>
      r.map((c, j) => ({
        text: clean(c),
        // Numbers right-aligned so digits line up; text stays left.
        options: { color: DECK.colors.text, fill: { color: i % 2 ? DECK.colors.panel : DECK.colors.white }, align: (numericCol[j] ? "right" : "left") as "left" | "right" },
      }))
    )
    slide.addTable([head, ...body], {
      x: box.x,
      y: box.y,
      w: box.w,
      colW,
      fontFace: DECK.fonts.body,
      fontSize: 11,
      rowH: 0.36,
      valign: "middle",
      border: { type: "solid", color: DECK.colors.border, pt: 0.5 },
      margin: 0.08,
    })
  }

  async toBuffer(): Promise<Buffer> {
    const output = await this.pptx.write({ outputType: "nodebuffer" })
    return output as Buffer
  }

  // ---- Internals -------------------------------------------------------------

  /** Shared quiet axis styling for bar/line charts. */
  private axisStyle(box: Box): PptxGenJS.IChartOpts {
    return {
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      catAxisLabelFontSize: 10,
      catAxisLabelColor: DECK.colors.muted,
      catAxisLabelFontFace: DECK.fonts.body,
      catAxisLineShow: true,
      catAxisLineColor: DECK.colors.border,
      valAxisLabelFontSize: 9,
      valAxisLabelColor: DECK.colors.faint,
      valAxisLabelFontFace: DECK.fonts.body,
      valAxisLineShow: false,
      valGridLine: { color: "EEF0F3", size: 0.75, style: "solid" },
      catGridLine: { style: "none" },
      plotArea: { fill: { color: DECK.colors.panel } },
    }
  }
}

/** Status thresholds shared by the KPI tiles (same as the dashboard pills). */
export function attritionTone(rate: number): [Tone, string] {
  if (rate >= 15) return ["bad", "High — review urgently"]
  if (rate >= 8) return ["warn", "Moderate — monitor"]
  return ["good", "Healthy attrition"]
}

export function fillRateTone(rate: number): [Tone, string] {
  if (rate < 50) return ["bad", "Critical vacancies"]
  if (rate < 75) return ["warn", "Some vacancies — plan hiring"]
  return ["good", "Well staffed"]
}

export function leaveTone(percent: number): [Tone, string] {
  if (percent >= 80) return ["bad", "High usage — check coverage"]
  if (percent < 40) return ["warn", "Low usage — encourage leave"]
  return ["good", "Healthy utilization"]
}

export const GENDER_ORDER = ["MALE", "FEMALE"] as const
export const CONTRACT_ORDER = ["PERMANENT", "TEMPORARY", "GRADUATE_TRAINEE", "INTERN"] as const
