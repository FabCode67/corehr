import { BadRequestException, HttpException, HttpStatus, Injectable, UnauthorizedException } from "@nestjs/common"
import { JwtService } from "@nestjs/jwt"
import { randomInt } from "crypto"
import * as QRCode from "qrcode"

import { PrismaService } from "../../prisma/prisma.service"
import { MailerService } from "../email/mailer.service"

import { JWT_SECRET } from "./jwt.constants"
import { decryptSecret, encryptSecret, generateTotpSecret, hashCode, otpauthUri, verifyTotp } from "./totp.util"

type Method = "EMAIL" | "TOTP"
type TokenKind = "verify" | "setup"

const TOKEN_SECRET = `${JWT_SECRET}:2fa`
const TOKEN_TTL_SECONDS = 10 * 60
const CODE_TTL_MS = 5 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const MAX_FAILED = 5
const LOCK_MS = 5 * 60 * 1000

/** Two-factor enforcement can be switched off (for example in automated tests) with TWO_FACTOR_REQUIRED=false. */
export const twoFactorEnforced = () => process.env.TWO_FACTOR_REQUIRED !== "false"

const maskEmail = (email: string) => {
  const [name, domain] = email.split("@")
  return `${name.slice(0, 1)}${"*".repeat(Math.max(2, name.length - 1))}@${domain}`
}

@Injectable()
export class TwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mailer: MailerService
  ) {}

  // ---- Short-lived tokens that prove "password was correct" ---------------
  // Signed with a different secret from the session token, so they can never be
  // used as a session.
  signToken(employeeNumber: string, kind: TokenKind) {
    return this.jwt.sign({ sub: employeeNumber, kind }, { secret: TOKEN_SECRET, expiresIn: TOKEN_TTL_SECONDS })
  }

  readToken(token: string, kind: TokenKind): string {
    try {
      const payload = this.jwt.verify<{ sub?: string; kind?: string }>(token, { secret: TOKEN_SECRET })
      if (payload.kind !== kind || !payload.sub) throw new Error("wrong kind")
      return payload.sub
    } catch {
      throw new UnauthorizedException("Your sign-in session expired. Please sign in again.")
    }
  }

  // ---- Step after the password: what does this user need to do? -----------
  async beginForEmployee(employee: { employeeNumber: string; email: string; twoFactorMethod: Method | null }) {
    if (!employee.twoFactorMethod) {
      return { twoFactorSetupRequired: true as const, setupToken: this.signToken(employee.employeeNumber, "setup") }
    }
    if (employee.twoFactorMethod === "EMAIL") await this.sendEmailCode(employee, "EMAIL_LOGIN")
    return {
      twoFactorRequired: true as const,
      method: employee.twoFactorMethod,
      challengeToken: this.signToken(employee.employeeNumber, "verify"),
      emailHint: maskEmail(employee.email),
    }
  }

  // ---- Login verification --------------------------------------------------
  async verifyLogin(challengeToken: string, code: string): Promise<string> {
    const employeeNumber = this.readToken(challengeToken, "verify")
    const employee = await this.loadForCheck(employeeNumber)
    if (!employee.twoFactorMethod) throw new BadRequestException("Two-factor sign-in is not set up for this account.")

    if (employee.twoFactorMethod === "TOTP") {
      const secret = employee.twoFactorSecret ? decryptSecret(employee.twoFactorSecret) : null
      const step = secret ? verifyTotp(secret, code) : null
      // A step that was already used is rejected (stops a code being replayed).
      if (step === null || (employee.twoFactorLastStep !== null && step <= employee.twoFactorLastStep)) {
        await this.recordFailure(employeeNumber)
        throw new UnauthorizedException("Incorrect code. Please try again.")
      }
      await this.prisma.employee.update({ where: { employeeNumber }, data: { twoFactorLastStep: step, twoFactorFailedAttempts: 0, twoFactorLockedUntil: null } })
    } else {
      await this.checkEmailCode(employeeNumber, "EMAIL_LOGIN", code)
      await this.prisma.employee.update({ where: { employeeNumber }, data: { twoFactorFailedAttempts: 0, twoFactorLockedUntil: null } })
    }
    return employeeNumber
  }

  async resendLoginCode(challengeToken: string) {
    const employeeNumber = this.readToken(challengeToken, "verify")
    const employee = await this.loadForCheck(employeeNumber)
    if (employee.twoFactorMethod !== "EMAIL") throw new BadRequestException("This account uses an authenticator app.")
    await this.sendEmailCode(employee, "EMAIL_LOGIN", true)
    return { success: true, emailHint: maskEmail(employee.email) }
  }

  // ---- Enrolment (first sign-in after 2FA became mandatory, or after a reset)
  async setupStart(setupToken: string, method: Method) {
    const employeeNumber = this.readToken(setupToken, "setup")
    const employee = await this.loadForCheck(employeeNumber)
    if (employee.twoFactorMethod) throw new BadRequestException("Two-factor sign-in is already set up.")

    if (method === "EMAIL") {
      await this.sendEmailCode(employee, "EMAIL_SETUP")
      return { method, emailHint: maskEmail(employee.email) }
    }
    const secret = generateTotpSecret()
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000)
    await this.prisma.twoFactorChallenge.upsert({
      where: { employeeNumber_purpose: { employeeNumber, purpose: "TOTP_SETUP" } },
      create: { employeeNumber, purpose: "TOTP_SETUP", secretEnc: encryptSecret(secret), expiresAt },
      update: { secretEnc: encryptSecret(secret), expiresAt, createdAt: new Date() },
    })
    const uri = otpauthUri(employee.email, secret)
    return { method, secret, otpauthUri: uri, qrDataUrl: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) }
  }

  async setupConfirm(setupToken: string, method: Method, code: string): Promise<string> {
    const employeeNumber = this.readToken(setupToken, "setup")
    const employee = await this.loadForCheck(employeeNumber)
    if (employee.twoFactorMethod) throw new BadRequestException("Two-factor sign-in is already set up.")

    if (method === "EMAIL") {
      await this.checkEmailCode(employeeNumber, "EMAIL_SETUP", code)
      await this.prisma.employee.update({
        where: { employeeNumber },
        data: { twoFactorMethod: "EMAIL", twoFactorSecret: null, twoFactorEnabledAt: new Date(), twoFactorFailedAttempts: 0, twoFactorLockedUntil: null },
      })
      return employeeNumber
    }

    const pending = await this.prisma.twoFactorChallenge.findUnique({ where: { employeeNumber_purpose: { employeeNumber, purpose: "TOTP_SETUP" } } })
    if (!pending?.secretEnc || pending.expiresAt < new Date()) {
      throw new BadRequestException("The setup expired. Please start again.")
    }
    const step = verifyTotp(decryptSecret(pending.secretEnc), code)
    if (step === null) {
      await this.recordFailure(employeeNumber)
      throw new UnauthorizedException("Incorrect code. Check the time on your phone and try again.")
    }
    await this.prisma.$transaction([
      this.prisma.employee.update({
        where: { employeeNumber },
        data: { twoFactorMethod: "TOTP", twoFactorSecret: pending.secretEnc, twoFactorLastStep: step, twoFactorEnabledAt: new Date(), twoFactorFailedAttempts: 0, twoFactorLockedUntil: null },
      }),
      this.prisma.twoFactorChallenge.deleteMany({ where: { employeeNumber } }),
    ])
    return employeeNumber
  }

  // ---- Helpers -------------------------------------------------------------
  private async loadForCheck(employeeNumber: string) {
    const employee = await this.prisma.employee.findUnique({ where: { employeeNumber }, omit: { twoFactorSecret: false } })
    if (!employee || !employee.isActive) throw new UnauthorizedException("Your sign-in session expired. Please sign in again.")
    if (employee.twoFactorLockedUntil && employee.twoFactorLockedUntil > new Date()) {
      throw new HttpException("Too many incorrect codes. Please wait a few minutes and sign in again.", HttpStatus.TOO_MANY_REQUESTS)
    }
    return employee
  }

  private async recordFailure(employeeNumber: string) {
    const updated = await this.prisma.employee.update({
      where: { employeeNumber },
      data: { twoFactorFailedAttempts: { increment: 1 } },
      select: { twoFactorFailedAttempts: true },
    })
    if (updated.twoFactorFailedAttempts >= MAX_FAILED) {
      await this.prisma.employee.update({ where: { employeeNumber }, data: { twoFactorFailedAttempts: 0, twoFactorLockedUntil: new Date(Date.now() + LOCK_MS) } })
    }
  }

  private async checkEmailCode(employeeNumber: string, purpose: "EMAIL_LOGIN" | "EMAIL_SETUP", code: string) {
    const challenge = await this.prisma.twoFactorChallenge.findUnique({ where: { employeeNumber_purpose: { employeeNumber, purpose } } })
    if (!challenge?.codeHash || challenge.expiresAt < new Date()) {
      throw new UnauthorizedException("This code has expired. Request a new one.")
    }
    if (challenge.codeHash !== hashCode(code)) {
      await this.recordFailure(employeeNumber)
      throw new UnauthorizedException("Incorrect code. Please try again.")
    }
    // Single use.
    await this.prisma.twoFactorChallenge.delete({ where: { id: challenge.id } })
  }

  /** `enforceCooldown` is only used for the explicit "Resend code" button; signing in again always sends a fresh code (sign-in attempts are throttled separately). */
  private async sendEmailCode(employee: { employeeNumber: string; email: string }, purpose: "EMAIL_LOGIN" | "EMAIL_SETUP", enforceCooldown = false) {
    if (enforceCooldown) {
      const existing = await this.prisma.twoFactorChallenge.findUnique({ where: { employeeNumber_purpose: { employeeNumber: employee.employeeNumber, purpose } } })
      if (existing && Date.now() - existing.createdAt.getTime() < RESEND_COOLDOWN_MS) {
        throw new HttpException("A code was just sent. Please wait a minute before requesting another.", HttpStatus.TOO_MANY_REQUESTS)
      }
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
    const data = { codeHash: hashCode(code), secretEnc: null, expiresAt: new Date(Date.now() + CODE_TTL_MS), createdAt: new Date() }
    await this.prisma.twoFactorChallenge.upsert({
      where: { employeeNumber_purpose: { employeeNumber: employee.employeeNumber, purpose } },
      create: { employeeNumber: employee.employeeNumber, purpose, ...data },
      update: data,
    })

    // Sent straight through SMTP (not the email queue) on purpose: it must arrive
    // within seconds, must not be copied to HR admins, and the code must never be
    // written into the email history.
    try {
      await this.mailer.send({
        to: employee.email,
        subject: `${code} is your NEXA sign-in code`,
        html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#00295D">
          <h2 style="margin:0 0 12px">Your NEXA sign-in code</h2>
          <p>Use this code to finish signing in:</p>
          <p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:16px 0">${code}</p>
          <p style="color:#555">It expires in 5 minutes. If you did not try to sign in, ignore this email and tell IT Security.</p>
          <p style="color:#888;font-size:12px">An automated message from NEXA by NCBA.</p></div>`,
      })
    } catch {
      throw new HttpException("We could not send the code by email. Please try the authenticator app or contact HR.", HttpStatus.SERVICE_UNAVAILABLE)
    }
  }
}
