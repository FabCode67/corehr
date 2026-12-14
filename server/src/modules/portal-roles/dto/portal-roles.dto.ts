import { IsBoolean, IsEnum, IsString } from "class-validator"

import { PortalRole } from "@prisma/client"

export class RoleChangeDto {
  @IsString()
  employeeId!: string

  @IsEnum(PortalRole)
  role!: PortalRole
}

export class SetActiveDto {
  @IsBoolean()
  active!: boolean
}
