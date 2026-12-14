import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseInterceptors } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import type { RiskCategory, RiskStatus } from "@prisma/client"
import type { Request } from "express"

import { ShortCacheInterceptor } from "../../common/short-cache.interceptor"
import type { SessionClaims } from "../auth/session-claims.type"

import { CreateRiskDto, UpdateRiskDto } from "./dto/risk.dto"
import { RiskService } from "./risk.service"

type Authed = Request & { user: SessionClaims }

@ApiTags("Risk")
@Controller("risk")
export class RiskController {
  constructor(private readonly service: RiskService) {}

  @UseInterceptors(ShortCacheInterceptor)
  @Get("dashboard")
  dashboard(@Req() req: Authed) {
    return this.service.dashboard(req.user.employeeId)
  }

  @Get("register")
  list(@Req() req: Authed, @Query("status") status?: RiskStatus, @Query("category") category?: RiskCategory) {
    return this.service.list(req.user.employeeId, { status, category })
  }

  @Post("register")
  create(@Req() req: Authed, @Body() dto: CreateRiskDto) {
    return this.service.create(req.user.employeeId, dto)
  }

  @Patch("register/:id")
  update(@Req() req: Authed, @Param("id") id: string, @Body() dto: UpdateRiskDto) {
    return this.service.update(req.user.employeeId, id, dto)
  }

  @Delete("register/:id")
  remove(@Req() req: Authed, @Param("id") id: string) {
    return this.service.remove(req.user.employeeId, id)
  }
}
