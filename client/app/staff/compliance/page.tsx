import Link from "next/link"
import { AlertTriangle, BadgeCheck, FileSpreadsheet, GraduationCap, Scale, ShieldCheck } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { fetchComplianceDashboard } from "@/lib/api/compliance"
import { edwhReportUrl } from "@/lib/api/export-urls"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { getSession } from "@/lib/get-session"
import { canUseRole } from "@/lib/portal-access"

import { Restricted } from "../people/restricted"

function Kpi({ label, value, hint, icon: Icon, tone }: { label: string; value: string | number; hint?: string; icon: React.ComponentType<{ className?: string }>; tone?: "bad" | "warn" }) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 pt-5">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className={`mt-1 text-3xl font-semibold ${tone === "bad" ? "text-destructive" : tone === "warn" ? "text-amber-600" : "text-foreground"}`}>{value}</p>
          {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-4" />
        </span>
      </CardContent>
    </Card>
  )
}

function Bar({ value, tone }: { value: number; tone: "ok" | "warn" | "bad" }) {
  const color = tone === "bad" ? "bg-destructive" : tone === "warn" ? "bg-amber-500" : "bg-primary"
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
    </div>
  )
}

export default async function ComplianceDashboardPage() {
  const session = await getSession()
  if (!canUseRole(session, "COMPLIANCE_MANAGER")) {
    return <Restricted title="Compliance" text="This page is available to Compliance Managers and HR administrators." />
  }
  const result = await fetchComplianceDashboard()
  if (!result.ok) {
    return (
      <Card className="border-dashed border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base">Can&apos;t load the compliance dashboard</CardTitle>
          <CardDescription>{result.error}</CardDescription>
        </CardHeader>
      </Card>
    )
  }
  const d = result.data
  const k = d.kpis
  const now = new Date()
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Compliance</h1>
          <p className="text-sm text-muted-foreground">Training, qualifications, regulatory data and conduct cases at a glance.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={edwhReportUrl(ym)} className={buttonVariants({ size: "sm", variant: "outline" })}>
            <FileSpreadsheet className="mr-1.5 size-3.5" /> EDWH report ({ym})
          </a>
          <Link href="/staff/people/verification" className={buttonVariants({ size: "sm" })}>
            Verification queue
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Mandatory training" value={k.mandatoryCompliancePercent === null ? "—" : `${k.mandatoryCompliancePercent}%`} hint="Completed and verified" icon={GraduationCap} tone={k.mandatoryCompliancePercent !== null && k.mandatoryCompliancePercent < 70 ? "bad" : undefined} />
        <Kpi label="Overdue training" value={k.overdueMandatoryTraining} icon={AlertTriangle} tone={k.overdueMandatoryTraining > 0 ? "warn" : undefined} />
        <Kpi label="Certificates expiring" value={k.expiringCertifications} hint={`${k.expiredCertifications} already expired`} icon={BadgeCheck} tone={k.expiredCertifications > 0 ? "bad" : undefined} />
        <Kpi label="Awaiting verification" value={k.pendingVerification} hint="Education and certificates" icon={ShieldCheck} />
        <Kpi label="BNR approval missing" value={k.bnrApprovalMissing} hint="Approval required, no date" icon={FileSpreadsheet} tone={k.bnrApprovalMissing > 0 ? "warn" : undefined} />
        <Kpi label="Open cases" value={k.openDisciplinaryCases + k.openGrievances} hint={`${k.openDisciplinaryCases} disciplinary · ${k.openGrievances} grievances`} icon={Scale} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Mandatory training by department</CardTitle>
            <CardDescription>Lowest compliance first.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {d.trainingByDepartment.length === 0 ? <p className="text-sm text-muted-foreground">No mandatory training assigned yet.</p> : null}
            {d.trainingByDepartment.map((row) => (
              <div key={row.departmentId} className="grid grid-cols-[minmax(0,12rem)_1fr_auto] items-center gap-3 text-sm">
                <span className="truncate text-foreground">{row.departmentName}</span>
                <Bar value={row.percent ?? 0} tone={row.percent === null ? "ok" : row.percent < 60 ? "bad" : row.percent < 85 ? "warn" : "ok"} />
                <span className="whitespace-nowrap text-xs text-muted-foreground">
                  {row.percent === null ? "—" : `${row.percent}%`} · {row.completed}/{row.assigned}
                  {row.overdue > 0 ? ` · ${row.overdue} overdue` : ""}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Certificates expiring or expired</CardTitle>
            <CardDescription>Within the next 90 days.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {d.certificationAlerts.length === 0 ? <p className="text-muted-foreground">Nothing to flag.</p> : null}
            {d.certificationAlerts.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  <Link href={`/staff/people/${encodeURIComponent(c.employeeNumber)}`} className="font-medium text-foreground hover:text-primary hover:underline">
                    {c.employeeName}
                  </Link>
                  <span className="text-muted-foreground"> · {c.name}</span>
                </span>
                <Badge variant={c.expired ? "destructive" : "outline"}>{new Date(c.expiryDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">BNR approval missing</CardTitle>
            <CardDescription>BNR approval is required but no approval date is recorded.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {d.bnrMissing.length === 0 ? <p className="text-muted-foreground">Nothing to flag.</p> : null}
            {d.bnrMissing.map((e) => (
              <div key={e.employeeNumber} className="flex items-center justify-between gap-2">
                <Link href={`/staff/people/${encodeURIComponent(e.employeeNumber)}`} className="truncate font-medium text-foreground hover:text-primary hover:underline">
                  {e.employeeName}
                </Link>
                <span className="truncate text-xs text-muted-foreground">{e.jobTitle ?? ""}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Open disciplinary cases by stage</CardTitle>
            <CardDescription>Counts only. Case details stay with HR.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {d.caseBreakdown.length === 0 ? <p className="text-sm text-muted-foreground">No open cases.</p> : null}
            {d.caseBreakdown.map((c) => (
              <Badge key={c.status} variant="outline" className="px-3 py-1 text-sm">
                {formatEnumLabel(c.status)}: {c.count}
              </Badge>
            ))}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
