import { Type } from "class-transformer"
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, Max, Min, MinLength } from "class-validator"

import { RiskCategory, RiskStatus } from "@prisma/client"

export class CreateRiskDto {
  @IsString()
  @MinLength(3)
  title!: string

  @IsOptional()
  @IsString()
  description?: string

  @IsEnum(RiskCategory)
  category!: RiskCategory

  @IsOptional()
  @IsString()
  departmentId?: string

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  likelihood!: number

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  impact!: number

  @IsOptional()
  @IsString()
  ownerId?: string

  @IsOptional()
  @IsString()
  mitigation?: string

  @IsOptional()
  @IsEnum(RiskStatus)
  status?: RiskStatus

  @IsOptional()
  @IsDateString()
  dueDate?: string
}

export class UpdateRiskDto {
  @IsOptional() @IsString() @MinLength(3) title?: string
  @IsOptional() @IsString() description?: string
  @IsOptional() @IsEnum(RiskCategory) category?: RiskCategory
  @IsOptional() @IsString() departmentId?: string
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) likelihood?: number
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) impact?: number
  @IsOptional() @IsString() ownerId?: string
  @IsOptional() @IsString() mitigation?: string
  @IsOptional() @IsEnum(RiskStatus) status?: RiskStatus
  @IsOptional() @IsDateString() dueDate?: string
}
