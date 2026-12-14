import { Injectable } from "@nestjs/common"
import { NotificationType, Prisma } from "@prisma/client"

import { PrismaService } from "../../../prisma/prisma.service"

/**
 * In-app notifications only, per the spec's current scope (Email/SMS/Teams
 * are explicitly listed as future work). Kept as a thin, generic "create +
 * list + mark read" service so any module can raise a notification without
 * depending on notification internals. Despite living under leave/, this is
 * the shared bank-wide notification helper — Learning already imports it
 * cross-module the same way; Forms/Employee Relations instead hit
 * `prisma.notification` directly, an equally valid alternative given
 * Notification has no module-specific relation besides
 * relatedLeaveRequestId. New modules can pick whichever is more convenient.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  private adminCache: { at: number; ids: string[] } | null = null

  /** Active HR admin ids, cached 30s — avoids a query per notification. */
  private async adminIds(client: PrismaService | Prisma.TransactionClient): Promise<string[]> {
    if (this.adminCache && Date.now() - this.adminCache.at < 30_000) return this.adminCache.ids
    const rows = await client.employee.findMany({ where: { isAdmin: true, isActive: true }, select: { employeeNumber: true } })
    const ids = rows.map((r) => r.employeeNumber)
    this.adminCache = { at: Date.now(), ids }
    return ids
  }

  async create(
    params: {
      recipientEmployeeId: string
      type: NotificationType
      title: string
      message: string
      relatedLeaveRequestId?: string
      /** Generic "this notification is about employee X" reference — for
       *  everything other than leave (which already has relatedLeaveRequestId).
       *  Lets the client deep-link an admin-facing notification straight to
       *  the employee record it concerns (e.g. probation/contract ending
       *  soon), instead of only ever landing on a generic list page. */
      relatedEmployeeId?: string
      /** Relative app path to the specific record this notification is
       *  about (e.g. "/staff/forms/abc123") — see the field's doc comment
       *  on the Notification model. Callers should pass this whenever the
       *  entity in question has a dedicated detail page; the client falls
       *  back to a generic type-based route otherwise. */
      actionUrl?: string
    },
    tx?: Prisma.TransactionClient
  ) {
    const client = tx ?? this.prisma
    const adminIds = (await this.adminIds(client)).filter((id) => id !== params.recipientEmployeeId)
    const adminWrite = () =>
      adminIds.length > 0
        ? client.notification.createMany({ data: adminIds.map((id) => ({ ...params, recipientEmployeeId: id })) })
        : Promise.resolve(null)
    // Inside a transaction everything shares one connection, so stay sequential;
    // otherwise write the primary row and the admin copies in parallel.
    if (tx) {
      const created = await client.notification.create({ data: params })
      await adminWrite()
      return created
    }
    const [created] = await Promise.all([client.notification.create({ data: params }), adminWrite()])
    return created
  }

  /**
   * Like create(), but for the "notify a small fixed set of people about
   * the same event" case — e.g. a department's real Head AND its Acting
   * Head should both hear about an employee's leave/milestone. Calling
   * create() once per recipient would work individually, but each call's
   * own admin fan-out doesn't know about the OTHER call's recipient, so
   * every HR Administrator would end up with one duplicate copy per extra
   * recipient. This does the fan-out ONCE, excluding every given recipient
   * (not just one), so admins always get exactly one copy regardless of
   * how many primary recipients there are.
   */
  async createMany(
    recipientEmployeeIds: string[],
    params: {
      type: NotificationType
      title: string
      message: string
      relatedLeaveRequestId?: string
      relatedEmployeeId?: string
      actionUrl?: string
    },
    tx?: Prisma.TransactionClient
  ) {
    const client = tx ?? this.prisma
    const uniqueRecipients = Array.from(new Set(recipientEmployeeIds))
    if (uniqueRecipients.length === 0) return []

    const adminIds = (await this.adminIds(client)).filter((id) => !uniqueRecipients.includes(id))
    const rows = [...uniqueRecipients, ...adminIds].map((recipientEmployeeId) => ({ ...params, recipientEmployeeId }))
    const created = await client.notification.createMany({ data: rows })

    return created
  }

  /** Broadcasts one notification to every HR Administrator (Employee.isAdmin)
   *  — used wherever the spec says "HR should be notified" without naming a
   *  specific individual (e.g. leave cancellation, onboarding document
   *  uploads awaiting review). No role/group concept exists on Notification
   *  itself, so this just fans out a create() per admin. */
  async createForAllAdmins(
    params: {
      type: NotificationType
      title: string
      message: string
      relatedLeaveRequestId?: string
      relatedEmployeeId?: string
      actionUrl?: string
    },
    tx?: Prisma.TransactionClient
  ) {
    const client = tx ?? this.prisma
    const ids = await this.adminIds(client)
    if (ids.length === 0) return []
    return client.notification.createMany({
      data: ids.map((id) => ({ recipientEmployeeId: id, ...params })),
    })
  }

  findForEmployee(employeeId: string, unreadOnly = false) {
    return this.prisma.notification.findMany({
      where: { recipientEmployeeId: employeeId, ...(unreadOnly ? { isRead: false } : {}) },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  }

  async markRead(id: string) {
    return this.prisma.notification.update({ where: { id }, data: { isRead: true } })
  }

  async markAllRead(employeeId: string) {
    await this.prisma.notification.updateMany({
      where: { recipientEmployeeId: employeeId, isRead: false },
      data: { isRead: true },
    })
  }
}
