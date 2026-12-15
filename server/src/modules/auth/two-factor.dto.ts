import { IsIn, IsString, Length, Matches } from "class-validator"

export class TwoFactorVerifyDto {
  @IsString()
  challengeToken!: string

  @IsString()
  @Matches(/^\d{6}$/, { message: "Enter the 6-digit code." })
  code!: string
}

export class TwoFactorChallengeDto {
  @IsString()
  challengeToken!: string
}

export class TwoFactorSetupStartDto {
  @IsString()
  setupToken!: string

  @IsIn(["EMAIL", "TOTP"])
  method!: "EMAIL" | "TOTP"
}

export class TwoFactorSetupConfirmDto extends TwoFactorSetupStartDto {
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/, { message: "Enter the 6-digit code." })
  code!: string
}
