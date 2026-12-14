import { Briefcase, Building2, CalendarDays, FileText, KeyRound, Layers, Mail, MapPin, Phone } from "lucide-react"
import type { ReactNode } from "react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { fetchEmployee, fetchEmployeeHistory } from "@/lib/api/employees"
import { fullName } from "@/lib/format-name"

import { ChangePasswordForm } from "./change-password-form"

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-sm font-medium text-foreground">{value}</p>
    </div>
  )
}

function Section({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Icon className="size-4 text-secondary" />
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <div className="h-px flex-1 bg-border" />
      </div>
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </div>
  )
}

const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Not set"

export async function EmployeeProfile({ employeeId, showSecurity = true }: { employeeId: string; showSecurity?: boolean }) {
  // Position history is read-only here — the only mutations
  // (assignPosition/transferPosition/changeBand) live on the admin
  // employee detail page, never on any staff-facing route, so there is no
  // "save" action for this section to wire up. Fetched in parallel since
  // it doesn't depend on the employee record itself.
  const [result, historyResult] = await Promise.all([fetchEmployee(employeeId), fetchEmployeeHistory(employeeId)])

  if (!result.ok) {
    return (
      <Card className="border-dashed border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base">Can&apos;t reach the API</CardTitle>
          <CardDescription>{result.error}</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const employee = result.data
  const history = historyResult.ok ? historyResult.data : []
  const name = fullName(employee)
  const positionTitle = employee.position?.title ?? "Not yet assigned"
  const department = employee.position?.unit?.name ?? employee.position?.department.name ?? "Not yet assigned"
  const active = employee.employmentStatus === "ACTIVE"

  return (
    <div className="flex flex-col gap-6">
      {/* Identity header */}
      <Card className="overflow-hidden py-0">
        <div aria-hidden="true" className="h-1.5 w-full bg-primary" />
        <CardContent className="flex flex-col gap-5 py-6 sm:flex-row sm:items-center">
          <div className="flex size-20 shrink-0 items-center justify-center rounded-full bg-primary text-2xl font-semibold text-primary-foreground">
            {initials(name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xl font-semibold text-foreground">{name}</h2>
              <Badge variant={active ? "success" : "secondary"}>{active ? "Active" : "Exited"}</Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {positionTitle} · {department}
            </p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="size-3.5" /> {employee.employeeNumber}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mail className="size-3.5" /> {employee.email}
              </span>
              {employee.phone ? (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="size-3.5" /> {employee.phone}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5" /> {employee.branch?.name ?? "Branch not assigned"}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className={showSecurity ? "grid grid-cols-1 gap-6 xl:grid-cols-3" : "grid grid-cols-1 gap-6"}>
        <div className={showSecurity ? "flex flex-col gap-6 xl:col-span-2" : "flex flex-col gap-6"}>
          <Card>
            <CardHeader>
              <CardTitle>Employment details</CardTitle>
              <CardDescription>Your current role and contract, as recorded by HR.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              <Section icon={Briefcase} title="Role">
                <Field label="Position" value={positionTitle} />
                <Field label="Band" value={employee.band?.name ?? "Not yet assigned"} />
                <Field label="Contract type" value={employee.contractType ? formatEnumLabel(employee.contractType) : "Not set"} />
              </Section>
              <Section icon={Building2} title="Organisation">
                <Field label="Department" value={department} />
                <Field label="Branch" value={employee.branch?.name ?? "Not yet assigned"} />
                <Field label="Status" value={active ? "Active" : "Exited"} />
              </Section>
              <Section icon={CalendarDays} title="Key dates">
                <Field label="Start date" value={fmtDate(employee.employmentStartDate)} />
                <Field label="Probation ends" value={fmtDate(employee.probationEndDate)} />
              </Section>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Career progression</CardTitle>
              <CardDescription>
                Your position and band history. View only — contact HR if anything here needs correcting.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">No position changes on record yet.</p>
              ) : (
                <ol className="relative ml-2 flex flex-col gap-5 border-l border-border pl-6">
                  {history.map((entry) => (
                    <li key={entry.id} className="relative">
                      <span
                        className={`absolute -left-[31px] top-1.5 size-2.5 rounded-full ring-4 ring-background ${entry.effectiveTo ? "bg-muted-foreground/50" : "bg-primary"}`}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">{entry.position.title}</p>
                        <Badge variant="secondary">{formatEnumLabel(entry.changeType)}</Badge>
                        {!entry.effectiveTo ? <Badge variant="success">Current</Badge> : null}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        <Layers className="mr-1 inline size-3" />
                        {entry.band.name} · {fmtDate(entry.effectiveFrom)}
                        {entry.effectiveTo ? ` – ${fmtDate(entry.effectiveTo)}` : " – present"}
                      </p>
                      {entry.changeReason ? <p className="mt-1 text-xs text-muted-foreground">{entry.changeReason}</p> : null}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        {showSecurity ? (
        <Card className="self-start">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-secondary" /> Account security
            </CardTitle>
            <CardDescription>Change your password at any time. Use at least 8 characters.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm employeeId={employee.employeeNumber} />
          </CardContent>
        </Card>
        ) : null}
      </div>
    </div>
  )
}
