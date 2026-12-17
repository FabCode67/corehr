import { ChevronDown, Info } from "lucide-react"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Pagination } from "@/components/ui/pagination"
import { fetchLeaveBalances, fetchLeaveRequestsPaginated, type LeaveBalance, type LeaveRequestStatus } from "@/lib/api/leave"
import { formatLeaveStatusLabel, isUnlimitedBalance } from "@/lib/api/leave-utils"
import { submitLeaveRequest } from "@/lib/api/leave-actions"
import { getSession } from "@/lib/get-session"

import { CancelRequestButton } from "./cancel-request-button"
import { LeaveRequestForm } from "./leave-request-form"

const STATUS_VARIANT: Record<LeaveRequestStatus, "success" | "destructive" | "secondary" | "outline"> = {
  DRAFT: "outline",
  SUBMITTED: "secondary",
  PENDING_APPROVAL: "secondary",
  APPROVED: "success",
  REJECTED: "destructive",
  CANCELLED: "outline",
  COMPLETED: "secondary",
}

const CANCELLABLE_STATUSES: LeaveRequestStatus[] = ["SUBMITTED", "PENDING_APPROVAL", "APPROVED"]

function isCancellable(status: LeaveRequestStatus, startDate: string) {
  if (!CANCELLABLE_STATUSES.includes(status)) return false
  if (status !== "APPROVED") return true
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  return new Date(startDate).getTime() > today.getTime()
}

export default async function StaffLeavePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const { page } = await searchParams
  const session = await getSession()

  if (!session?.employeeId) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Leave</h1>
          <p className="text-sm text-muted-foreground">
            Request leave, track balances, and follow approval status.
          </p>
        </div>
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Your login isn&apos;t linked to an employee record yet, so leave balances and requests
            can&apos;t be shown. Ask HR to link your account.
          </CardContent>
        </Card>
      </div>
    )
  }

  const employeeId = session.employeeId

  const [balancesResult, requestsResult] = await Promise.all([
    fetchLeaveBalances(employeeId),
    fetchLeaveRequestsPaginated({ employeeId }, page ? Number(page) : 1),
  ])

  const balances = balancesResult.ok ? balancesResult.data : []
  // Annual leave is the balance most people need; everything else is one
  // click away instead of competing for attention.
  const annualBalance = balances.find((b) => b.leaveType.category === "ANNUAL")
  const otherBalances = balances.filter((b) => b !== annualBalance)
  const unlimitedNames = otherBalances.filter(isUnlimitedBalance).map((b) => b.leaveType.name)
  const requests = requestsResult.ok ? requestsResult.data.data : []

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Leave</h1>
        <p className="text-sm text-muted-foreground">
          Request leave, track balances, and follow approval status.
        </p>
      </div>

      {!balancesResult.ok ? (
        <Card className="border-dashed border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base">Can&apos;t reach the API</CardTitle>
            <CardDescription>{balancesResult.error}</CardDescription>
          </CardHeader>
        </Card>
      ) : balances.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No leave balances yet — this is set up automatically once your Employment Details are on file.
          </CardContent>
        </Card>
      ) : (
        <>
          {annualBalance ? (
            <AnnualLeaveCard balance={annualBalance} />
          ) : (
            <Card className="border-dashed">
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                No annual leave balance for this year yet. Ask HR to check your Employment Details.
              </CardContent>
            </Card>
          )}

          {otherBalances.length > 0 ? (
            <details className="group rounded-xl border border-border bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-6 py-4 [&::-webkit-details-marker]:hidden">
                <div>
                  <p className="text-sm font-semibold text-foreground">Other leave types</p>
                  <p className="text-xs text-muted-foreground">
                    {otherBalances.map((b) => b.leaveType.name).join(" · ")}
                  </p>
                </div>
                <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground group-open:bg-muted">
                  <span className="group-open:hidden">Show ({otherBalances.length})</span>
                  <span className="hidden group-open:inline">Hide</span>
                  <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
                </span>
              </summary>
              <div className="flex flex-col gap-4 border-t border-border px-6 py-5">
                {unlimitedNames.length > 0 ? (
                  <p className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                    <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>
                      {formatList(unlimitedNames)} {unlimitedNames.length === 1 ? "has" : "have"} no yearly limit and{" "}
                      {unlimitedNames.length === 1 ? "doesn't" : "don't"} carry forward — days taken are still recorded, and
                      requests still go through approval.
                    </span>
                  </p>
                ) : null}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {otherBalances.map((balance) => (
                    <OtherLeaveCard key={balance.id} balance={balance} />
                  ))}
                </div>
              </div>
            </details>
          ) : null}
        </>
      )}

      {balances.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Request leave</CardTitle>
            <CardDescription>
              Working days are calculated automatically, excluding weekends and public holidays.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LeaveRequestForm
              balances={balances}
              employeeId={employeeId}
              action={submitLeaveRequest.bind(null, employeeId)}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        <CardHeader className="px-6 pt-6">
          <CardTitle>My requests</CardTitle>
        </CardHeader>
        {!requestsResult.ok ? (
          <CardContent className="py-6 text-sm text-destructive">{requestsResult.error}</CardContent>
        ) : requests.length === 0 ? (
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No leave requests yet.
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Leave type</th>
                  <th className="px-4 py-3 font-medium">Dates</th>
                  <th className="px-4 py-3 font-medium">Days</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {requests.map((request) => (
                  <tr key={request.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium text-foreground">{request.leaveType.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {request.startDate.slice(0, 10)} → {request.endDate.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{request.numberOfDays}</td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_VARIANT[request.status]}>
                        {formatLeaveStatusLabel(request.status)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {isCancellable(request.status, request.startDate) ? (
                        <CancelRequestButton requestId={request.id} actingEmployeeId={employeeId} />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {requestsResult.ok ? (
          <Pagination
            page={requestsResult.data.page}
            totalPages={requestsResult.data.totalPages}
            total={requestsResult.data.total}
            pageSize={requestsResult.data.pageSize}
            basePath="/staff/leave"
          />
        ) : null}
      </Card>
    </div>
  )
}

function formatList(items: string[]) {
  if (items.length <= 1) return items.join("")
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

function Stat({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "warn" | "bad" }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-base font-semibold text-foreground tabular-nums">{value}</p>
      {hint ? <p className={`text-xs ${tone === "bad" ? "text-destructive" : "text-muted-foreground"}`}>{hint}</p> : null}
    </div>
  )
}

/** Annual leave — the headline balance: days remaining, a bar splitting the
 *  year's allowance into taken / pending / remaining, and the breakdown. */
function AnnualLeaveCard({ balance }: { balance: LeaveBalance }) {
  const carried = balance.carryForwardExpired ? 0 : balance.carriedForwardDays
  const available = balance.entitledDays + carried + balance.adjustmentDays
  const share = (days: number) => (available > 0 ? Math.max(0, Math.min(100, (days / available) * 100)) : 0)
  const showCarryForward = (balance.carryForwardEnabled ?? true) || balance.carriedForwardDays > 0

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="h-1 w-full bg-primary" />
      <CardContent className="grid grid-cols-1 gap-6 py-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-sm font-semibold text-foreground">Annual Leave</p>
            <p className="text-xs text-muted-foreground">{balance.year}</p>
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`text-5xl font-bold tracking-tight tabular-nums ${balance.remainingDays < 0 ? "text-destructive" : "text-foreground"}`}>
              {balance.remainingDays}
            </span>
            <span className="text-sm text-muted-foreground">
              day{Math.abs(balance.remainingDays) === 1 ? "" : "s"} remaining of {available}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full bg-primary" style={{ width: `${share(balance.takenDays)}%` }} />
              <div className="h-full bg-primary/40" style={{ width: `${share(balance.pendingDays)}%` }} />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-primary" /> Taken {balance.takenDays}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-primary/40" /> Pending {balance.pendingDays}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-muted-foreground/30" /> Remaining {Math.max(0, balance.remainingDays)}
              </span>
            </div>
          </div>
          {balance.entitledDays === 0 ? (
            <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              Your annual entitlement isn&apos;t set yet — it&apos;s based on your contract type. Ask HR to complete your Employment Details.
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-4 self-center rounded-lg border border-border p-4">
          <Stat label="Entitlement" value={balance.entitledDays} hint="this year" />
          {showCarryForward ? (
            <Stat
              label="Carried forward"
              value={balance.carriedForwardDays}
              hint={
                balance.carryForwardExpiresAt
                  ? `${balance.carryForwardExpired ? "Expired" : "Expires"} ${formatDate(balance.carryForwardExpiresAt)}`
                  : "from last year"
              }
              tone={balance.carryForwardExpired ? "bad" : undefined}
            />
          ) : null}
          {balance.adjustmentDays !== 0 ? <Stat label="HR adjustment" value={`${balance.adjustmentDays > 0 ? "+" : ""}${balance.adjustmentDays}`} /> : null}
          <Stat label="Taken" value={balance.takenDays} />
          <Stat label="Pending approval" value={balance.pendingDays} />
        </div>
      </CardContent>
    </Card>
  )
}

/** Compact card for a non-annual leave type. Types with no yearly limit show
 *  days taken instead of a balance, and never a carry-forward line. */
function OtherLeaveCard({ balance }: { balance: LeaveBalance }) {
  const unlimited = isUnlimitedBalance(balance)
  const available = balance.entitledDays + (balance.carryForwardExpired ? 0 : balance.carriedForwardDays) + balance.adjustmentDays
  const used = available > 0 ? Math.min(100, ((balance.takenDays + balance.pendingDays) / available) * 100) : 0
  const showCarryForward = !unlimited && (balance.carryForwardEnabled || balance.carriedForwardDays > 0)

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">{balance.leaveType.name}</p>
        {unlimited ? (
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">No limit</span>
        ) : null}
      </div>
      {unlimited ? (
        <div>
          <p className="text-2xl font-bold tabular-nums text-foreground">{balance.takenDays}</p>
          <p className="text-xs text-muted-foreground">day{balance.takenDays === 1 ? "" : "s"} taken in {balance.year}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div>
            <p className="text-2xl font-bold tabular-nums text-foreground">{balance.remainingDays}</p>
            <p className="text-xs text-muted-foreground">of {available} day{available === 1 ? "" : "s"} remaining</p>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-primary" style={{ width: `${used}%` }} />
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {!unlimited ? <span>Taken {balance.takenDays}</span> : null}
        {balance.pendingDays > 0 ? <span>Pending {balance.pendingDays}</span> : null}
        {showCarryForward ? <span>Carried forward {balance.carriedForwardDays}</span> : null}
      </div>
    </div>
  )
}
