import { BadRequestException, Injectable, Logger, NotFoundException, UnauthorizedException } from "@nestjs/common"
import { JwtService } from "@nestjs/jwt"
import * as bcrypt from "bcryptjs"
import { createHash, randomBytes } from "crypto"

import { buildClientUrl } from "../../common/client-url.util"
import { PrismaService } from "../../prisma/prisma.service"
import { MailerService } from "../email/mailer.service"

import { ChangePasswordDto } from "./dto/change-password.dto"
import { ForgotPasswordDto, ResetPasswordDto } from "./dto/forgot-password.dto"
import { LoginDto } from "./dto/login.dto"
import { LdapAuthService } from "./ldap-auth.service"
import { authMode, loadLdapConfig, usesLocalPassword } from "./ldap.config"
import type { SessionClaims } from "./session-claims.type"
import { TwoFactorService, twoFactorEnforced } from "./two-factor.service"

const SALT_ROUNDS = 10
const RESET_TOKEN_MINUTES = 30

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

const AD_PASSWORD_MESSAGE =
  "Your NEXA password is your Windows (Active Directory) password. To change or reset it, use Ctrl+Alt+Del on your work computer or contact the IT Service Desk."

const LOGIN_INCLUDE = {
  position: { include: { department: true, level: true } },
  branch: true,
} as const

/**
 * Real credential-based auth against Employee.passwordHash — replaces the
 * client's old hardcoded DEMO_USERS map. login() now also signs a JWT
 * (see jwt.constants.ts/jwt-auth.guard.ts) that both ends treat as the one
 * source of truth for the session: the Next.js client stores this exact
 * token as its session cookie (client/lib/session.ts) and forwards it as
 * `Authorization: Bearer <token>` on every API call, closing the previous
 * "every endpoint trusts the caller with no server-side check at all" gap.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly mailer: MailerService,
    private readonly twoFactor: TwoFactorService,
    private readonly ldap: LdapAuthService
  ) {
    // In AD mode, validate the settings at startup rather than on the
    // first person's login.
    if (authMode() === "ldap") loadLdapConfig()
  }

  async login(dto: LoginDto) {
    // AD mode: Windows credentials for everyone except the break-glass
    // accounts in LDAP_LOCAL_LOGIN_EMAILS, which fall through to the
    // NEXA-password flow below.
    if (!usesLocalPassword(dto.email)) {
      return this.loginWithActiveDirectory(dto)
    }

    const employee = await this.prisma.employee.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
      include: LOGIN_INCLUDE,
      omit: { passwordHash: false },
    })

    // Same generic error whether the email doesn't exist, the account has
    // no password yet, the account is inactive, or the password is wrong —
    // never tell an attacker which one it was.
    if (!employee || !employee.isActive || !employee.passwordHash) {
      throw new UnauthorizedException("Invalid email or password.")
    }

    const matches = await bcrypt.compare(dto.password, employee.passwordHash)
    if (!matches) {
      throw new UnauthorizedException("Invalid email or password.")
    }

    // First Login Security: a temporary password (mustChangePassword still
    // true) is only valid for TEMPORARY_PASSWORD_EXPIRY_DAYS from account
    // creation. This is a deliberate hard block, not just a client-side
    // nudge banner — an expired default password (Staff@123, the same
    // value for every new hire) is a real credential-stuffing risk if left
    // valid indefinitely, and "please change your password" banners are
    // easy for a user to dismiss and never come back to. Once expired, the
    // only way back in is HR resetting the account (no self-service
    // "forgot password" flow exists in this app yet).
    if (employee.mustChangePassword && employee.temporaryPasswordExpiresAt && employee.temporaryPasswordExpiresAt < new Date()) {
      throw new UnauthorizedException("Your temporary password has expired. Please contact HR to have your account reset.")
    }

    // Password is correct. With two-factor on, the user still has to prove the
    // second factor (or enrol in it) before any session exists.
    if (twoFactorEnforced()) {
      return this.twoFactor.beginForEmployee(employee)
    }

    return this.issueSession(employee)
  }

  /**
   * AD sign-in: AD checks the password, then the AD account is matched to an
   * active NEXA employee (by email, or by AD employeeID ↔ employee number
   * when LDAP_MATCH_BY=employeeID). HR stays the source of truth: a valid
   * Windows account with no active employee record still can't sign in.
   * Two-factor, roles and the session token work exactly as before.
   */
  private async loginWithActiveDirectory(dto: LoginDto) {
    const invalid = new UnauthorizedException("Invalid username or password.")
    const adUser = await this.ldap.authenticate(dto.email, dto.password)
    if (!adUser) throw invalid

    const config = loadLdapConfig()
    const where =
      config.matchBy === "employeeID"
        ? adUser.employeeID
          ? { employeeNumber: adUser.employeeID }
          : null
        : adUser.mail || adUser.userPrincipalName
          ? { email: (adUser.mail ?? adUser.userPrincipalName)! }
          : null
    const employee = where ? await this.prisma.employee.findUnique({ where, include: LOGIN_INCLUDE }) : null

    if (!employee || !employee.isActive) {
      // Correct Windows password but no (active) employee: log for HR/IT,
      // tell the user nothing more than for a wrong password.
      this.logger.warn(
        `AD account ${adUser.sAMAccountName ?? adUser.dn} authenticated but matches no active employee (${config.matchBy}=${
          config.matchBy === "employeeID" ? adUser.employeeID ?? "missing" : adUser.mail ?? adUser.userPrincipalName ?? "missing"
        }).`
      )
      throw invalid
    }

    if (twoFactorEnforced()) {
      return this.twoFactor.beginForEmployee(employee)
    }
    return this.issueSession(employee)
  }

  /** Final step of every successful sign-in (password only, or password + second factor). */
  async issueSession(employee: {
    employeeNumber: string
    firstName: string
    middleName: string | null
    lastName: string
    email: string
    isAdmin: boolean
    mustChangePassword: boolean
    position?: { title: string; department: { name: string }; level?: { code: string | null; name: string } | null } | null
    branch?: { name: string } | null
  }) {
    const portalRoles = await this.prisma.employeeRole.findMany({ where: { employeeNumber: employee.employeeNumber }, select: { role: true } })

    // AD users never see NEXA's temporary-password / change-password step:
    // their password belongs to AD.
    const adManaged = !usesLocalPassword(employee.email)

    const claims: SessionClaims = {
      id: employee.employeeNumber,
      employeeId: employee.employeeNumber,
      name: [employee.firstName, employee.middleName, employee.lastName].filter(Boolean).join(" "),
      email: employee.email,
      role: employee.isAdmin ? "admin" : "staff",
      jobTitle: employee.position?.title ?? "Not yet assigned",
      department: employee.position?.department.name ?? "Not yet assigned",
      branch: employee.branch?.name ?? "Not assigned",
      mustChangePassword: adManaged ? false : employee.mustChangePassword,
      authSource: adManaged ? "ldap" : "local",
      isDirector: employee.position?.level?.code === "E1",
      isDeputyDirector: employee.position?.level?.name?.trim().toLowerCase() === "deputy director",
      roles: portalRoles.map((r) => r.role),
    }
    const accessToken = this.jwtService.sign(claims)

    return { accessToken }
  }

  /** Completes sign-in after the second factor was verified or enrolled. */
  async completeTwoFactorLogin(employeeNumber: string) {
    const employee = await this.prisma.employee.findUnique({ where: { employeeNumber }, include: LOGIN_INCLUDE })
    if (!employee || !employee.isActive) throw new UnauthorizedException("Your sign-in session expired. Please sign in again.")
    return this.issueSession(employee)
  }

  async verifyTwoFactor(challengeToken: string, code: string) {
    return this.completeTwoFactorLogin(await this.twoFactor.verifyLogin(challengeToken, code))
  }

  async confirmTwoFactorSetup(setupToken: string, method: "EMAIL" | "TOTP", code: string) {
    return this.completeTwoFactorLogin(await this.twoFactor.setupConfirm(setupToken, method, code))
  }

  async changePassword(dto: ChangePasswordDto) {
    const employee = await this.prisma.employee.findUnique({
      where: { employeeNumber: dto.employeeId },
      omit: { passwordHash: false },
    })
    if (!employee) {
      throw new NotFoundException(`Employee ${dto.employeeId} not found`)
    }
    if (!usesLocalPassword(employee.email)) {
      throw new BadRequestException(AD_PASSWORD_MESSAGE)
    }
    if (!employee.passwordHash) {
      throw new BadRequestException("This account has no password set yet. Contact HR.")
    }

    const matches = await bcrypt.compare(dto.currentPassword, employee.passwordHash)
    if (!matches) {
      throw new UnauthorizedException("Current password is incorrect.")
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, SALT_ROUNDS)
    await this.prisma.employee.update({
      where: { employeeNumber: dto.employeeId },
      // A successful change always clears mustChangePassword — including
      // for an admin-initiated reset, not just the forced first-login
      // flow — there's no scenario where we'd want to keep forcing it
      // after the employee has just proven they know a new password.
      data: { passwordHash, mustChangePassword: false, temporaryPasswordExpiresAt: null },
    })

    return { success: true }
  }

  /**
   * Starts a password reset: emails a single-use link valid for 30 minutes.
   * Always reports success, whether or not the email matches an account, so
   * the endpoint can't be used to discover who has one.
   */
  async forgotPassword(dto: ForgotPasswordDto) {
    const generic = { success: true }
    const employee = await this.prisma.employee.findUnique({ where: { email: dto.email.trim().toLowerCase() } })
    if (!employee || !employee.isActive) return generic
    // AD-managed accounts have no NEXA password to reset (the page tells
    // them to use Windows / IT); same generic answer either way.
    if (!usesLocalPassword(employee.email)) return generic

    const token = randomBytes(32).toString("hex")
    await this.prisma.$transaction([
      // Only the newest link works.
      this.prisma.passwordResetToken.deleteMany({ where: { employeeNumber: employee.employeeNumber } }),
      this.prisma.passwordResetToken.create({
        data: {
          employeeNumber: employee.employeeNumber,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + RESET_TOKEN_MINUTES * 60_000),
        },
      }),
    ])

    const link = buildClientUrl(`/reset-password?token=${token}`)
    const firstName = employee.firstName ?? "there"
    try {
      await this.mailer.send({
        to: employee.email,
        subject: "Reset your NEXA by NCBA password",
        html: `<p>Hello ${firstName},</p>
<p>We received a request to reset your NEXA password. Use the button below within ${RESET_TOKEN_MINUTES} minutes:</p>
<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#00295d;color:#fff;text-decoration:none;border-radius:6px">Reset password</a></p>
<p>Or paste this link into your browser:<br>${link}</p>
<p>If you didn't ask for this, you can ignore this email — your password stays the same.</p>`,
      })
    } catch {
      // Never reveal delivery problems to the requester; the link can't be
      // used by anyone who doesn't receive it. Check the server logs / SMTP settings.
    }
    return generic
  }

  async resetPassword(dto: ResetPasswordDto) {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(dto.token) } })
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException("This reset link is invalid or has expired. Please request a new one.")
    }

    if (authMode() === "ldap") {
      const owner = await this.prisma.employee.findUnique({ where: { employeeNumber: record.employeeNumber }, select: { email: true } })
      if (!usesLocalPassword(owner?.email)) throw new BadRequestException(AD_PASSWORD_MESSAGE)
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, SALT_ROUNDS)
    await this.prisma.$transaction([
      this.prisma.employee.update({
        where: { employeeNumber: record.employeeNumber },
        data: { passwordHash, mustChangePassword: false, temporaryPasswordExpiresAt: null },
      }),
      this.prisma.passwordResetToken.deleteMany({ where: { employeeNumber: record.employeeNumber } }),
    ])
    return { success: true }
  }

  /** Single checkbox acceptance recorded on first login — see
   *  Employee.termsAcceptedAt's doc comment in schema.prisma. Not a
   *  versioned policy-acknowledgement log, just a timestamp. */
  async acceptTerms(employeeId: string) {
    const employee = await this.prisma.employee.findUnique({ where: { employeeNumber: employeeId } })
    if (!employee) {
      throw new NotFoundException(`Employee ${employeeId} not found`)
    }
    await this.prisma.employee.update({
      where: { employeeNumber: employeeId },
      data: { termsAcceptedAt: new Date() },
    })
    return { success: true }
  }
}
