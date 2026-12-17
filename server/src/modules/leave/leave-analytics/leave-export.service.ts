import { Injectable } from "@nestjs/common"
import * as XLSX from "xlsx"

import { PrismaService } from "../../../prisma/prisma.service"
import { clean, colorFor, DECK, GENDER_ORDER, HrDeck } from "../../hr-analytics/hr-analytics-pptx"
import { buildCsv } from "../../imports/spreadsheet.util"

import { AnalyticsFilters, LeaveAnalyticsService } from "./leave-analytics.service"

// Mirrors client/lib/api/leave.ts's MONTH_NAMES exactly (not imported — the
// two apps don't share code) so an exported "Monthly Trend" sheet uses the
// same month labels the Leave Analytics page itself shows.
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

/**
 * Turns the Leave Analytics page (utilization by department/branch/gender,
 * monthly trend, type distribution, balance extremes, currently-on-leave,
 * upcoming leave) into a downloadable file — same "compute once, render to
 * every format" shape as EmployeesExportService (XLSX, CSV, PPTX), just section-based instead
 * of column-based since this report has no per-row column picker.
 */
@Injectable()
export class LeaveExportService {
  constructor(
    private readonly leaveAnalyticsService: LeaveAnalyticsService,
    private readonly prisma: PrismaService
  ) {}

  private async buildSections(filters: AnalyticsFilters) {
    const [byDepartment, byBranch, byGender, monthly, byType, balanceExtremes, currentlyOnLeave, upcomingLeave] = await Promise.all([
      this.leaveAnalyticsService.utilizationByDepartment(filters),
      this.leaveAnalyticsService.utilizationByBranch(filters),
      this.leaveAnalyticsService.utilizationByGender(filters),
      this.leaveAnalyticsService.monthlyTrends(filters),
      this.leaveAnalyticsService.typeDistribution(filters),
      this.leaveAnalyticsService.balanceExtremes(filters, 10),
      this.leaveAnalyticsService.currentlyOnLeave(filters),
      this.leaveAnalyticsService.upcomingLeave(filters, 30),
    ])

    return { byDepartment, byBranch, byGender, monthly, byType, balanceExtremes, currentlyOnLeave, upcomingLeave }
  }

  async generateXlsx(filters: AnalyticsFilters): Promise<Buffer> {
    const data = await this.buildSections(filters)
    const workbook = XLSX.utils.book_new()

    const addSheet = (name: string, headerRow: string[], rows: (string | number)[][]) => {
      const sheet = XLSX.utils.aoa_to_sheet([headerRow, ...rows])
      sheet["!cols"] = headerRow.map((header) => ({ wch: Math.max(header.length + 2, 16) }))
      XLSX.utils.book_append_sheet(workbook, sheet, name)
    }

    addSheet(
      "Utilization by Dept",
      ["Department", "Days Taken", "Requests"],
      data.byDepartment.map((row) => [row.departmentName, row.days, row.requests])
    )
    addSheet(
      "Utilization by Branch",
      ["Branch", "Days Taken", "Requests"],
      data.byBranch.map((row) => [row.branchName, row.days, row.requests])
    )
    addSheet(
      "Utilization by Gender",
      ["Gender", "Days Taken", "Requests"],
      data.byGender.map((row) => [row.gender, row.days, row.requests])
    )
    addSheet(
      "Monthly Trend",
      ["Month", "Days Taken", "Requests"],
      data.monthly.map((row) => [MONTH_NAMES[row.month - 1], row.days, row.requests])
    )
    addSheet(
      "Leave Type Distribution",
      ["Leave Type", "Days Taken", "Requests"],
      data.byType.map((row) => [row.leaveTypeName, row.days, row.requests])
    )
    addSheet(
      "Highest Balances",
      ["Employee Number", "Employee Name", "Leave Type", "Remaining Days"],
      data.balanceExtremes.highest.map((row) => [row.employeeId, row.employeeName, row.leaveTypeName, row.remainingDays])
    )
    addSheet(
      "Lowest Balances",
      ["Employee Number", "Employee Name", "Leave Type", "Remaining Days"],
      data.balanceExtremes.lowest.map((row) => [row.employeeId, row.employeeName, row.leaveTypeName, row.remainingDays])
    )
    addSheet(
      "Currently On Leave",
      ["Employee Number", "Employee Name", "Department", "Position", "Leave Type", "Start Date", "End Date"],
      data.currentlyOnLeave.map((row) => [
        row.employee.employeeNumber,
        `${row.employee.firstName} ${row.employee.lastName}`,
        row.employee.position?.department.name ?? "",
        row.employee.position?.title ?? "",
        row.leaveType.name,
        row.startDate.toISOString().slice(0, 10),
        row.endDate.toISOString().slice(0, 10),
      ])
    )
    addSheet(
      "Upcoming Leave (30 days)",
      ["Employee Number", "Employee Name", "Leave Type", "Start Date", "End Date"],
      data.upcomingLeave.map((row) => [
        row.employee.employeeNumber,
        `${row.employee.firstName} ${row.employee.lastName}`,
        row.leaveType.name,
        row.startDate.toISOString().slice(0, 10),
        row.endDate.toISOString().slice(0, 10),
      ])
    )

    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer
  }

  /** One combined CSV — XLSX (above) is the richer, multi-sheet format;
   *  this is the flat single-file fallback for tools that only take CSV.
   *  Sections are stacked with a title line and a blank line between them
   *  (readable when opened as text; a spreadsheet app importing it just
   *  sees a slightly ragged single sheet, same trade-off as any
   *  multi-section CSV). */
  async generateCsv(filters: AnalyticsFilters): Promise<Buffer> {
    const data = await this.buildSections(filters)
    const blocks: Buffer[] = []

    const addBlock = (title: string, headerRow: string[], rows: (string | number)[][]) => {
      const titleBuffer = Buffer.from(`${title}\n`, "utf-8")
      blocks.push(titleBuffer, buildCsv(headerRow, rows), Buffer.from("\n\n", "utf-8"))
    }

    addBlock("Utilization by Department", ["Department", "Days Taken", "Requests"], data.byDepartment.map((row) => [row.departmentName, row.days, row.requests]))
    addBlock("Utilization by Branch", ["Branch", "Days Taken", "Requests"], data.byBranch.map((row) => [row.branchName, row.days, row.requests]))
    addBlock("Utilization by Gender", ["Gender", "Days Taken", "Requests"], data.byGender.map((row) => [row.gender, row.days, row.requests]))
    addBlock("Monthly Trend", ["Month", "Days Taken", "Requests"], data.monthly.map((row) => [MONTH_NAMES[row.month - 1], row.days, row.requests]))
    addBlock("Leave Type Distribution", ["Leave Type", "Days Taken", "Requests"], data.byType.map((row) => [row.leaveTypeName, row.days, row.requests]))
    addBlock(
      "Highest Balances",
      ["Employee Number", "Employee Name", "Leave Type", "Remaining Days"],
      data.balanceExtremes.highest.map((row) => [row.employeeId, row.employeeName, row.leaveTypeName, row.remainingDays])
    )
    addBlock(
      "Lowest Balances",
      ["Employee Number", "Employee Name", "Leave Type", "Remaining Days"],
      data.balanceExtremes.lowest.map((row) => [row.employeeId, row.employeeName, row.leaveTypeName, row.remainingDays])
    )
    addBlock(
      "Currently On Leave",
      ["Employee Number", "Employee Name", "Department", "Position", "Leave Type", "Start Date", "End Date"],
      data.currentlyOnLeave.map((row) => [
        row.employee.employeeNumber,
        `${row.employee.firstName} ${row.employee.lastName}`,
        row.employee.position?.department.name ?? "",
        row.employee.position?.title ?? "",
        row.leaveType.name,
        row.startDate.toISOString().slice(0, 10),
        row.endDate.toISOString().slice(0, 10),
      ])
    )
    addBlock(
      "Upcoming Leave (30 days)",
      ["Employee Number", "Employee Name", "Leave Type", "Start Date", "End Date"],
      data.upcomingLeave.map((row) => [
        row.employee.employeeNumber,
        `${row.employee.firstName} ${row.employee.lastName}`,
        row.leaveType.name,
        row.startDate.toISOString().slice(0, 10),
        row.endDate.toISOString().slice(0, 10),
      ])
    )

    return Buffer.concat(blocks)
  }

  // ==== PowerPoint ==============================================================

  /**
   * Leave Analytics as a branded 16:9 deck — same design toolkit as the HR
   * Analytics deck (hr-analytics-pptx.ts) and the same chart choices as the
   * Leave Analytics page: headline figures, monthly days stacked by leave
   * type against the monthly average, donuts for leave type / gender /
   * branch, ranked bars for departments, then people and balances tables.
   * Leave types keep one color across every chart (alphabetical order).
   */
  async generatePptx(filters: AnalyticsFilters): Promise<Buffer> {
    const year = filters.year ?? new Date().getUTCFullYear()
    const [data, leaveTypes, department, branch] = await Promise.all([
      this.buildSections(filters),
      this.prisma.leaveType.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      filters.departmentId ? this.prisma.department.findUnique({ where: { id: filters.departmentId }, select: { name: true } }) : Promise.resolve(null),
      filters.branchId ? this.prisma.branch.findUnique({ where: { id: filters.branchId }, select: { name: true } }) : Promise.resolve(null),
    ])
    const typeOrder = leaveTypes.map((t) => t.id)
    const scope = [department?.name, branch?.name].filter(Boolean).join(" · ")
    const period = `January – December ${year}`

    const deck = new HrDeck({ title: "Leave Analytics Report", author: "NEXA by NCBA", footer: `NCBA · Leave Analytics · ${year}${scope ? ` · ${scope}` : ""}` })
    const M = DECK.marginX
    const W = DECK.width - M * 2
    const TOP = DECK.contentTop
    const half = (W - 0.3) / 2

    const daysTaken = data.byType.reduce((s, t) => s + t.days, 0)
    const requests = data.byType.reduce((s, t) => s + t.requests, 0)

    deck.cover({
      eyebrow: "People & Culture · Leave report",
      title: "Leave Analytics Report",
      period,
      department: scope || null,
      generatedAt: new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Kigali" }),
      generatedBy: "NEXA by NCBA",
    })

    // ---- 1. Overview — headline figures, what stands out, type mix.
    {
      const slide = deck.content("Leave at a Glance", `Approved leave starting in ${year}.`)
      const tileW = (W - 0.9) / 4
      const top = data.byType[0]
      const tiles: [string, string, string, string][] = [
        [DECK.palette[0], "Leave days taken", daysTaken.toLocaleString("en-GB"), `${requests} approved request${requests === 1 ? "" : "s"}`],
        [DECK.palette[2], "Average per request", requests ? `${Math.round((daysTaken / requests) * 10) / 10} days` : "—", top ? `Most taken: ${clean(top.leaveTypeName)}` : "No approved leave"],
        [DECK.palette[1], "On leave today", String(data.currentlyOnLeave.length), "employees away"],
        [DECK.palette[3], "Starting in 30 days", String(data.upcomingLeave.length), "approved upcoming leave"],
      ]
      tiles.forEach(([accent, label, value, sub], i) => deck.kpi(slide, { x: M + i * (tileW + 0.3), y: TOP, w: tileW, h: 1.55 }, accent, label, value, sub))
      const insights = deck.panel(slide, { x: M, y: TOP + 1.85, w: half, h: 3.55 }, "What stands out")
      deck.numberedList(slide, insights, this.buildInsights(data).slice(0, 3), DECK.palette[0])
      const mix = deck.panel(slide, { x: M + half + 0.3, y: TOP + 1.85, w: half, h: 3.55 }, "Leave type mix", "Share of approved days")
      deck.donut(slide, mix, data.byType.map((t) => ({ key: t.leaveTypeId, label: t.leaveTypeName, value: t.days })), { centerLabel: "days", colorOrder: typeOrder })
    }

    // ---- 2. Monthly trend — stacked by leave type + monthly average line.
    {
      const slide = deck.content("Monthly Trend", "Approved leave days per month, by leave type, against the monthly average.")
      const totals = new Map<string, { name: string; days: number }>()
      for (const m of data.monthly) {
        for (const t of m.byType) {
          const e = totals.get(t.leaveTypeId) ?? { name: t.leaveTypeName, days: 0 }
          e.days += t.days
          totals.set(t.leaveTypeId, e)
        }
      }
      const ranked = [...totals.entries()].sort((a, b) => b[1].days - a[1].days)
      const kept = ranked.length > 6 ? ranked.slice(0, 5) : ranked
      const keptIds = new Set(kept.map(([id]) => id))
      const series = kept.map(([id, t], i) => ({
        name: t.name,
        color: colorFor(id, typeOrder, i),
        values: data.monthly.map((m) => m.byType.find((x) => x.leaveTypeId === id)?.days ?? 0),
      }))
      if (kept.length < ranked.length) {
        series.push({ name: "Other", color: DECK.other, values: data.monthly.map((m) => m.byType.filter((x) => !keptIds.has(x.leaveTypeId)).reduce((s, x) => s + x.days, 0)) })
      }
      const average = Math.round((daysTaken / 12) * 10) / 10
      const chart = deck.panel(slide, { x: M, y: TOP, w: W, h: 4.6 })
      deck.stackedColumnsWithLine(
        slide,
        chart,
        data.monthly.map((m) => MONTH_NAMES[m.month - 1].slice(0, 3)),
        series,
        { name: "Monthly average", values: data.monthly.map(() => average), color: DECK.colors.muted }
      )
      const busiest = [...data.monthly].sort((a, b) => b.days - a.days)[0]
      if (busiest && busiest.days > 0) {
        deck.takeaway(slide, [`${MONTH_NAMES[busiest.month - 1]} was the busiest month with ${busiest.days} days, against an average of ${average} days a month.`])
      }
    }

    // ---- 3. Who takes leave — gender, department, branch.
    {
      const slide = deck.content("Who Takes Leave", "Approved days by gender, department and branch.")
      const colW = (W - 0.6) / 3
      const g = deck.panel(slide, { x: M, y: TOP, w: colW, h: 5.4 }, "By gender")
      deck.donut(slide, g, data.byGender.map((r) => ({ key: r.gender, label: this.enumLabel(r.gender), value: r.days })), { centerLabel: "days", colorOrder: GENDER_ORDER })
      const d = deck.panel(slide, { x: M + colW + 0.3, y: TOP, w: colW, h: 5.4 }, "By department", "Largest first")
      deck.rankedBars(slide, d, data.byDepartment.map((r) => ({ label: r.departmentName, value: r.days })), { name: "Days", max: 10 })
      const b = deck.panel(slide, { x: M + (colW + 0.3) * 2, y: TOP, w: colW, h: 5.4 }, "By branch")
      deck.donut(slide, b, data.byBranch.map((r) => ({ key: r.branchId, label: r.branchName, value: r.days })), { centerLabel: "days" })
    }

    // ---- 4. People — on leave now and coming up.
    {
      const slide = deck.content("On Leave Now & Coming Up", "Approved leave covering today, and leave starting in the next 30 days.")
      const limit = 10
      const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
      const nowPanel = deck.panel(slide, { x: M, y: TOP, w: half, h: 5.4 }, `Currently on leave (${data.currentlyOnLeave.length})`)
      if (data.currentlyOnLeave.length === 0) deck.noData(slide, nowPanel, "No one is on leave today.")
      else
        deck.table(
          slide,
          { x: nowPanel.x, y: nowPanel.y, w: nowPanel.w, h: nowPanel.h },
          ["Employee", "Leave type", "Back"],
          data.currentlyOnLeave.slice(0, limit).map((r) => [`${r.employee.firstName} ${r.employee.lastName}`, r.leaveType.name, fmt(r.endDate)]),
          [nowPanel.w * 0.45, nowPanel.w * 0.35, nowPanel.w * 0.2]
        )
      const upPanel = deck.panel(slide, { x: M + half + 0.3, y: TOP, w: half, h: 5.4 }, `Starting in the next 30 days (${data.upcomingLeave.length})`)
      if (data.upcomingLeave.length === 0) deck.noData(slide, upPanel, "Nothing coming up.")
      else
        deck.table(
          slide,
          { x: upPanel.x, y: upPanel.y, w: upPanel.w, h: upPanel.h },
          ["Employee", "Leave type", "Dates"],
          data.upcomingLeave.slice(0, limit).map((r) => [`${r.employee.firstName} ${r.employee.lastName}`, r.leaveType.name, `${fmt(r.startDate)} – ${fmt(r.endDate)}`]),
          [upPanel.w * 0.4, upPanel.w * 0.3, upPanel.w * 0.3]
        )
      const more = [data.currentlyOnLeave.length, data.upcomingLeave.length].some((n) => n > limit)
      if (more) slide.addText(`Lists show the first ${limit}; the XLSX export has everyone.`, { x: M, y: TOP + 5.45, w: W, h: 0.25, fontFace: DECK.fonts.body, fontSize: 9, italic: true, color: DECK.colors.faint })
    }

    // ---- 5. Balances — most and fewest annual leave days remaining.
    {
      const slide = deck.content("Annual Leave Balances", `Employees with the most and the fewest annual leave days remaining in ${year}.`)
      const hi = deck.panel(slide, { x: M, y: TOP, w: half, h: 4.6 }, "Most days remaining", "Consider encouraging these employees to take leave")
      if (data.balanceExtremes.highest.length === 0) deck.noData(slide, hi, "No balances recorded.")
      else deck.table(slide, { x: hi.x, y: hi.y, w: hi.w, h: hi.h }, ["Employee", "Days remaining"], data.balanceExtremes.highest.map((r) => [r.employeeName, r.remainingDays]), [hi.w * 0.7, hi.w * 0.3])
      const lo = deck.panel(slide, { x: M + half + 0.3, y: TOP, w: half, h: 4.6 }, "Fewest days remaining", "Watch for exhausted or negative balances")
      if (data.balanceExtremes.lowest.length === 0) deck.noData(slide, lo, "No balances recorded.")
      else deck.table(slide, { x: lo.x, y: lo.y, w: lo.w, h: lo.h }, ["Employee", "Days remaining"], data.balanceExtremes.lowest.map((r) => [r.employeeName, r.remainingDays]), [lo.w * 0.7, lo.w * 0.3])
      const negative = data.balanceExtremes.lowest.filter((r) => r.remainingDays < 0).length
      if (negative > 0) deck.takeaway(slide, [`${negative} employee${negative === 1 ? " has" : "s have"} a negative annual leave balance — review HR overrides.`])
    }

    return deck.toBuffer()
  }

  /** Rule-based observations for the overview slide. */
  private buildInsights(data: Awaited<ReturnType<LeaveExportService["buildSections"]>>): string[] {
    const lines: string[] = []
    const total = data.byType.reduce((s, t) => s + t.days, 0)
    if (total === 0) return ["No approved leave for this selection."]
    const top = data.byType[0]
    if (top) lines.push(`${top.leaveTypeName} accounts for ${Math.round((top.days / total) * 100)}% of approved leave days (${top.days} of ${total}).`)
    const dept = data.byDepartment[0]
    if (dept) lines.push(`${dept.departmentName} took the most leave: ${dept.days} days across ${dept.requests} request${dept.requests === 1 ? "" : "s"}.`)
    const busiest = [...data.monthly].sort((a, b) => b.days - a.days)[0]
    if (busiest && busiest.days > 0) lines.push(`${MONTH_NAMES[busiest.month - 1]} was the busiest month (${busiest.days} days).`)
    return lines
  }

  private enumLabel(value: string): string {
    const text = String(value ?? "").replace(/_/g, " ").toLowerCase()
    return text.charAt(0).toUpperCase() + text.slice(1)
  }
}
