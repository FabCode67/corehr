import { Controller, ForbiddenException, Get, Header, Query, Req, StreamableFile } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import type { Request } from "express"

import { isAdminOrHasRole } from "../../common/role-access.util"
import { PrismaService } from "../../prisma/prisma.service"
import type { SessionClaims } from "../auth/session-claims.type"

import { EdwhReportService } from "./edwh-report.service"

/** Defaults to the current calendar month (YYYYMM) when the caller omits
 *  it — mirrors every other report/export endpoint in this app, which
 *  degrades to a sensible default rather than 400ing on a missing filter. */
function resolveYearMonth(yearMonth?: string): string {
  if (yearMonth && /^\d{6}$/.test(yearMonth)) return yearMonth
  const now = new Date()
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`
}

@ApiTags("EDWH Report")
@Controller("edwh-report")
export class EdwhReportController {
  constructor(
    private readonly reportService: EdwhReportService,
    private readonly prisma: PrismaService
  ) {}

  @Get("export")
  @Header("Content-Type", "text/csv")
  async export(@Req() req: Request & { user: SessionClaims }, @Query("yearMonth") yearMonthParam?: string) {
    // The report contains staff-level regulatory data: HR admins and Compliance Managers only.
    if (!(await isAdminOrHasRole(this.prisma, req.user.employeeId, "COMPLIANCE_MANAGER"))) {
      throw new ForbiddenException("Only HR administrators and Compliance Managers can export the EDWH report.")
    }
    const yearMonth = resolveYearMonth(yearMonthParam)
    const buffer = await this.reportService.generateCsv(yearMonth)
    return new StreamableFile(buffer, {
      disposition: `attachment; filename="edwh-report-${yearMonth}.csv"`,
    })
  }
}
