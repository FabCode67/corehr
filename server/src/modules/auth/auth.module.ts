import { Module } from "@nestjs/common"
import { APP_GUARD } from "@nestjs/core"
import { JwtModule } from "@nestjs/jwt"

import { EmailModule } from "../email/email.module"

import { AuthController } from "./auth.controller"
import { AuthService } from "./auth.service"
import { JWT_EXPIRES_IN_SECONDS, JWT_SECRET } from "./jwt.constants"
import { JwtAuthGuard } from "./jwt-auth.guard"
import { LdapAuthService } from "./ldap-auth.service"
import { TwoFactorService } from "./two-factor.service"

@Module({
  imports: [
    EmailModule,
    // `global: true` so JwtService is injectable anywhere (JwtAuthGuard
    // lives here, but every module's controllers now sit behind it).
    JwtModule.register({ global: true, secret: JWT_SECRET, signOptions: { expiresIn: JWT_EXPIRES_IN_SECONDS } }),
  ],
  controllers: [AuthController],
  providers: [AuthService, TwoFactorService, LdapAuthService, { provide: APP_GUARD, useClass: JwtAuthGuard }],
  exports: [AuthService],
})
export class AuthModule {}
