import { Controller, Get, Req, UseInterceptors } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import type { Request } from "express"

import { ShortCacheInterceptor } from "../../common/short-cache.interceptor"
import type { SessionClaims } from "../auth/session-claims.type"

import { ComplianceService } from "./compliance.service"

@ApiTags("Compliance")
@Controller("compliance")
export class ComplianceController {
  constructor(private readonly service: ComplianceService) {}

  @UseInterceptors(ShortCacheInterceptor)
  @Get("dashboard")
  dashboard(@Req() req: Request & { user: SessionClaims }) {
    return this.service.dashboard(req.user.employeeId)
  }
}
