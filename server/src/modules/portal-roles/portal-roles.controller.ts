import { Body, Controller, Get, Param, Post, Query, Req } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import type { PortalRole } from "@prisma/client"
import type { Request } from "express"

import type { SessionClaims } from "../auth/session-claims.type"

import { RoleChangeDto, SetActiveDto } from "./dto/portal-roles.dto"
import { PortalRolesService } from "./portal-roles.service"

type Authed = Request & { user: SessionClaims }

/** The acting employee always comes from the verified session token, never from the request. */
@ApiTags("Portal roles")
@Controller("portal-roles")
export class PortalRolesController {
  constructor(private readonly service: PortalRolesService) {}

  @Get("mine")
  mine(@Req() req: Authed) {
    return this.service.rolesFor(req.user.employeeId)
  }

  @Get("directory")
  directory(@Req() req: Authed, @Query("search") search?: string, @Query("role") role?: PortalRole, @Query("page") page?: string) {
    return this.service.directory(req.user.employeeId, { search, role, page: page ? Number(page) : undefined })
  }

  @Post("assign")
  assign(@Req() req: Authed, @Body() dto: RoleChangeDto) {
    return this.service.assign(req.user.employeeId, dto.employeeId, dto.role)
  }

  @Post("revoke")
  revoke(@Req() req: Authed, @Body() dto: RoleChangeDto) {
    return this.service.revoke(req.user.employeeId, dto.employeeId, dto.role)
  }

  @Get("audit")
  audit(@Req() req: Authed) {
    return this.service.audit(req.user.employeeId)
  }

  @Post("accounts/:employeeId/active")
  setActive(@Req() req: Authed, @Param("employeeId") employeeId: string, @Body() dto: SetActiveDto) {
    return this.service.setActive(req.user.employeeId, employeeId, dto.active)
  }

  @Post("accounts/:employeeId/reset-2fa")
  resetTwoFactor(@Req() req: Authed, @Param("employeeId") employeeId: string) {
    return this.service.resetTwoFactor(req.user.employeeId, employeeId)
  }

  @Post("accounts/:employeeId/send-reset")
  sendReset(@Req() req: Authed, @Param("employeeId") employeeId: string) {
    return this.service.sendPasswordReset(req.user.employeeId, employeeId)
  }
}
