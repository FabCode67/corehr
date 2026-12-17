import { Controller, Get, Query, StreamableFile } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"

import { AnalyticsFilters, LeaveAnalyticsService } from "./leave-analytics.service"
import { LeaveExportService } from "./leave-export.service"

@ApiTags("Leave / Analytics")
@Controller("leave/analytics")
export class LeaveAnalyticsController {
  constructor(
    private readonly leaveAnalyticsService: LeaveAnalyticsService,
    private readonly leaveExportService: LeaveExportService
  ) {}

  private parseFilters(query: {
    departmentId?: string
    functionId?: string
    branchId?: string
    employeeId?: string
    year?: string
  }): AnalyticsFilters {
    return {
      departmentId: query.departmentId,
      functionId: query.functionId,
      branchId: query.branchId,
      employeeId: query.employeeId,
      // Ignore anything that isn't a plausible year rather than passing NaN
      // into the date range (which made every panel fail).
      year: query.year && /^\d{4}$/.test(query.year) ? Number(query.year) : undefined,
    }
  }

  @Get("utilization-by-department")
  utilizationByDepartment(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string
  ) {
    return this.leaveAnalyticsService.utilizationByDepartment(
      this.parseFilters({ departmentId, functionId, branchId, employeeId, year })
    )
  }

  @Get("utilization-by-branch")
  utilizationByBranch(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string
  ) {
    return this.leaveAnalyticsService.utilizationByBranch(
      this.parseFilters({ departmentId, functionId, branchId, employeeId, year })
    )
  }

  @Get("utilization-by-gender")
  utilizationByGender(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string
  ) {
    return this.leaveAnalyticsService.utilizationByGender(
      this.parseFilters({ departmentId, functionId, branchId, employeeId, year })
    )
  }

  @Get("monthly-trends")
  monthlyTrends(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string
  ) {
    return this.leaveAnalyticsService.monthlyTrends(
      this.parseFilters({ departmentId, functionId, branchId, employeeId, year })
    )
  }

  @Get("type-distribution")
  typeDistribution(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string
  ) {
    return this.leaveAnalyticsService.typeDistribution(
      this.parseFilters({ departmentId, functionId, branchId, employeeId, year })
    )
  }

  @Get("balance-extremes")
  balanceExtremes(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string,
    @Query("limit") limit?: string
  ) {
    return this.leaveAnalyticsService.balanceExtremes(
      this.parseFilters({ departmentId, functionId, branchId, employeeId, year }),
      limit ? Number(limit) : undefined
    )
  }

  @Get("upcoming-leave")
  upcomingLeave(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string,
    @Query("daysAhead") daysAhead?: string
  ) {
    return this.leaveAnalyticsService.upcomingLeave(
      this.parseFilters({ departmentId, functionId, branchId, employeeId, year }),
      daysAhead ? Number(daysAhead) : undefined
    )
  }

  @Get("currently-on-leave")
  currentlyOnLeave(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string
  ) {
    return this.leaveAnalyticsService.currentlyOnLeave(
      this.parseFilters({ departmentId, functionId, branchId, employeeId, year })
    )
  }

  /** Downloads the whole Leave Analytics page (every section above) as one
   *  file — same filter query params as the individual endpoints. */
  @Get("export")
  async export(
    @Query("departmentId") departmentId?: string,
    @Query("functionId") functionId?: string,
    @Query("branchId") branchId?: string,
    @Query("employeeId") employeeId?: string,
    @Query("year") year?: string,
    @Query("format") format?: string
  ) {
    const filters = this.parseFilters({ departmentId, functionId, branchId, employeeId, year })
    const formats = {
      csv: { type: "text/csv", build: () => this.leaveExportService.generateCsv(filters) },
      pptx: { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", build: () => this.leaveExportService.generatePptx(filters) },
      xlsx: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", build: () => this.leaveExportService.generateXlsx(filters) },
    } as const
    const extension = format === "csv" || format === "pptx" ? format : "xlsx"
    const buffer = await formats[extension].build()

    return new StreamableFile(buffer, {
      type: formats[extension].type,
      disposition: `attachment; filename="leave-report-${filters.year ?? new Date().getUTCFullYear()}-${Date.now()}.${extension}"`,
    })
  }
}
