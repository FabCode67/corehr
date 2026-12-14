import { Module } from "@nestjs/common"

import { AuthModule } from "../auth/auth.module"

import { PortalRolesController } from "./portal-roles.controller"
import { PortalRolesService } from "./portal-roles.service"

@Module({
  imports: [AuthModule],
  controllers: [PortalRolesController],
  providers: [PortalRolesService],
  exports: [PortalRolesService],
})
export class PortalRolesModule {}
