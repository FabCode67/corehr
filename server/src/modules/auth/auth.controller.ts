import { Body, Controller, Post } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"

import { AuthService } from "./auth.service"
import { ChangePasswordDto } from "./dto/change-password.dto"
import { ForgotPasswordDto, ResetPasswordDto } from "./dto/forgot-password.dto"
import { LoginDto } from "./dto/login.dto"
import { Public } from "./public.decorator"
import { TwoFactorChallengeDto, TwoFactorSetupConfirmDto, TwoFactorSetupStartDto, TwoFactorVerifyDto } from "./two-factor.dto"
import { TwoFactorService } from "./two-factor.service"

@ApiTags("Auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly twoFactor: TwoFactorService
  ) {}

  // The only endpoint in the entire API that doesn't require a valid
  // session token — everything else sits behind JwtAuthGuard (registered
  // globally in auth.module.ts). Tightened well below the global default
  // (5/min, tracked by attempted email rather than IP — see
  // AppThrottlerGuard's doc comment) since this is the one route where
  // credential-stuffing actually matters.
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("login")
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto)
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("2fa/verify")
  verifyTwoFactor(@Body() dto: TwoFactorVerifyDto) {
    return this.authService.verifyTwoFactor(dto.challengeToken, dto.code)
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("2fa/resend")
  resendTwoFactor(@Body() dto: TwoFactorChallengeDto) {
    return this.twoFactor.resendLoginCode(dto.challengeToken)
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("2fa/setup/start")
  startTwoFactorSetup(@Body() dto: TwoFactorSetupStartDto) {
    return this.twoFactor.setupStart(dto.setupToken, dto.method)
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("2fa/setup/confirm")
  confirmTwoFactorSetup(@Body() dto: TwoFactorSetupConfirmDto) {
    return this.authService.confirmTwoFactorSetup(dto.setupToken, dto.method, dto.code)
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post("forgot-password")
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto)
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("reset-password")
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto)
  }

  @Post("change-password")
  changePassword(@Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(dto)
  }

  @Post("accept-terms")
  acceptTerms(@Body("employeeId") employeeId: string) {
    return this.authService.acceptTerms(employeeId)
  }
}
