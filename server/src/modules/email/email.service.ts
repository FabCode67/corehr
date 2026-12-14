import { Injectable, Logger } from "@nestjs/common"
import type { EmailTemplate, Prisma, PrismaClient } from "@prisma/client"

import { PrismaService } from "../../prisma/prisma.service"

/** Maps an EmailTemplate.category to the NotificationPreference boolean
 *  field that gates it. A category with no entry here (e.g. "onboarding",
 *  which is always sent via an isMandatory template anyway) is never
 *  blocked by preferences. */
const CATEGORY_TO_PREFERENCE_FIELD: Record<string, "leaveEmails" | "performanceEmails" | "learningEmails" | "recruitmentEmails" | "exitEmails" | "approvalEmails"> = {
  leave: "leaveEmails",
  performance: "performanceEmails",
  learning: "learningEmails",
  recruitment: "recruitmentEmails",
  exit: "exitEmails",
  approval: "approvalEmails",
}

export interface EnqueueEmailParams {
  templateKey: string
  recipientEmail: string
  /** Omit for recipients with no Employee row (e.g. recruitment candidates) — preference checks and the Email History employee link are simply skipped. */
  recipientEmployeeId?: string
  variables: Record<string, string | number | undefined | null>
  relatedModule?: string
  relatedEntityId?: string
}

/** Variables merged into EVERY template's render, on top of whatever the
 *  caller passed — for values every single email needs regardless of
 *  which module sent it (currently just the footer's HR contact phone),
 *  so callers never have to remember to pass them individually. A
 *  caller-supplied variable of the same name still wins (see
 *  EmailService.enqueue() below), though no caller does that today. */
function buildGlobalVariables(): Record<string, string> {
  return {
    hr_contact_phone: process.env.HR_CONTACT_PHONE ?? "+250 780 503 242",
  }
}

/**
 * The single entry point every module should call to send an HR email —
 * mirrors NotificationsService's create(params, tx?) shape so it's a
 * drop-in alongside the in-app notification calls already scattered across
 * Leave/Learning/Forms/Exit/Recruitment. This method itself only ever does
 * a fast DB insert (render the template, write a PENDING EmailLog row) —
 * the actual SMTP call happens later, off the caller's critical path, in
 * EmailQueueProcessor. This matters a lot for call sites inside an existing
 * `$transaction` with a tight timeout (several already exist in this
 * codebase because of Neon cold-start latency) — a synchronous SMTP round
 * trip in the middle of one of those would make an existing timeout risk
 * worse, so enqueue() deliberately never sends anything itself.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name)

  constructor(private readonly prisma: PrismaService) {}

  private render(text: string, variables: EnqueueEmailParams["variables"]): string {
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => {
      const value = variables[key]
      return value === undefined || value === null ? "" : String(value)
    })
  }

  private templateCache = new Map<string, { at: number; value: EmailTemplate | null }>()
  private adminCache: { at: number; value: { employeeNumber: string; email: string }[] } | null = null

  private async getTemplate(key: string): Promise<EmailTemplate | null> {
    const hit = this.templateCache.get(key)
    if (hit && Date.now() - hit.at < 60_000) return hit.value
    const value = await this.prisma.emailTemplate.findUnique({ where: { key } })
    this.templateCache.set(key, { at: Date.now(), value })
    return value
  }

  private async getAdmins() {
    if (this.adminCache && Date.now() - this.adminCache.at < 30_000) return this.adminCache.value
    const value = await this.prisma.employee.findMany({
      where: { isAdmin: true, isActive: true },
      select: { employeeNumber: true, email: true },
    })
    this.adminCache = { at: Date.now(), value }
    return value
  }

  /** Without a transaction the work runs in the background so the caller's
   *  request returns immediately; inside a transaction it is awaited (the
   *  rows must belong to that tx) but uses cached reads and one batched insert. */
  async enqueue(params: EnqueueEmailParams, tx?: Prisma.TransactionClient) {
    if (tx) return this.doEnqueue(params, tx)
    void this.doEnqueue(params).catch((err) =>
      this.logger.warn(`Email enqueue failed for "${params.templateKey}": ${err instanceof Error ? err.message : err}`)
    )
    return null
  }

  private async doEnqueue(params: EnqueueEmailParams, tx?: Prisma.TransactionClient) {
    const client: PrismaClient | Prisma.TransactionClient = tx ?? this.prisma

    const template = await this.getTemplate(params.templateKey)
    if (!template) {
      this.logger.warn(`No email template registered for key "${params.templateKey}" — skipping.`)
      return null
    }
    if (!template.isActive) return null

    const variables = { ...buildGlobalVariables(), ...params.variables }
    const subject = this.render(template.subject, variables)
    const bodyHtml = this.render(template.bodyHtml, variables)

    // Primary recipient + every other active HR admin (see git history for
    // rationale); each recipient's own preferences still gate their copy.
    const admins = (await this.getAdmins()).filter((a) => a.employeeNumber !== params.recipientEmployeeId)
    const recipients: { email: string; employeeId?: string }[] = [
      { email: params.recipientEmail, employeeId: params.recipientEmployeeId },
      ...admins.map((a) => ({ email: a.email, employeeId: a.employeeNumber })),
    ]

    let blocked = new Set<string>()
    if (!template.isMandatory) {
      const ids = recipients.map((r) => r.employeeId).filter((x): x is string => !!x)
      if (ids.length) {
        const prefs = await client.notificationPreference.findMany({ where: { employeeId: { in: ids } } })
        const field = CATEGORY_TO_PREFERENCE_FIELD[template.category]
        blocked = new Set(
          prefs.filter((p) => !p.emailEnabled || (field ? p[field] === false : false)).map((p) => p.employeeId)
        )
      }
    }

    const data = recipients
      .filter((r) => !(r.employeeId && blocked.has(r.employeeId)))
      .map((r) => ({
        templateKey: params.templateKey,
        recipientEmail: r.email,
        recipientEmployeeId: r.employeeId,
        subject,
        bodyHtml,
        variables: variables as Prisma.InputJsonValue,
        relatedModule: params.relatedModule,
        relatedEntityId: params.relatedEntityId,
        status: "PENDING" as const,
        nextAttemptAt: new Date(),
      }))
    if (!data.length) return null
    await client.emailLog.createMany({ data })
    return data.length
  }
}
