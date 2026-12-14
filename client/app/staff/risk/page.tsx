import Link from "next/link"
import { AlertOctagon, Briefcase, GraduationCap, Scale, ShieldAlert, UserMinus } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { fetchRiskDashboard } from "@/lib/api/risk"
import type { RiskLevel } from "@/lib/risk-constants"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { getSession } from "@/lib/get-session"
import { canUseRole } from "@/lib/portal-access"

import { Restricted } from "../people/restricted"

import { RiskTabs } from "./risk-tabs"

const LEVEL_VARIANT: Record<RiskLevel, "destructive" | "secondary" | "success"> = { HIGH: "destructive", MEDIUM: "secondary", LOW: "success" }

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

export default async function RiskDashboardPage() {
  const session = await getSession()
  if (!canUseRole(session, "RISK_MANAGER")) {
    return <Restricted title="Risk management" text="This page is available to Risk Managers and HR administrators." />
  }
  const result = await fetchRiskDashboard()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Risk Management</h1>
        <p className="text-sm text-muted-foreground">Where the workforce is most exposed, and the risks being tracked.</p>
      </div>
      <RiskTabs />

      {!result.ok ? (
        <Card className="border-dashed border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base">Can&apos;t load the risk dashboard</CardTitle>
            <CardDescription>{result.error}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <Kpi label="High-risk departments" value={result.data.kpis.highRiskDepartments} hint={`${result.data.kpis.mediumRiskDepartments} medium`} icon={ShieldAlert} tone={result.data.kpis.highRiskDepartments > 0 ? "bad" : undefined} />
            <Kpi label="Vacant positions" value={result.data.kpis.vacantPositions} icon={Briefcase} />
            <Kpi label="Open conduct cases" value={result.data.kpis.openConductCases} hint={`${result.data.kpis.openGrievances} grievances`} icon={Scale} />
            <Kpi label="Overdue training" value={result.data.kpis.overdueMandatoryTraining} hint={`${result.data.kpis.expiringCertifications} certificates expiring`} icon={GraduationCap} tone={result.data.kpis.overdueMandatoryTraining > 0 ? "warn" : undefined} />
            <Kpi label="Overdue exit clearances" value={result.data.kpis.overdueExitClearances} icon={UserMinus} tone={result.data.kpis.overdueExitClearances > 0 ? "warn" : undefined} />
            <Kpi label="Register risks" value={result.data.kpis.openRegisterRisks} hint={`${result.data.kpis.highRegisterRisks} high`} icon={AlertOctagon} tone={result.data.kpis.highRegisterRisks > 0 ? "bad" : undefined} />
          </section>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Department risk ratings</CardTitle>
              <CardDescription>{result.data.methodology}</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              {result.data.departments.length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground">No department data yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="border-y border-border bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Department</th>
                      <th className="px-4 py-3 font-medium">Rating</th>
                      <th className="px-4 py-3 font-medium">Headcount</th>
                      <th className="px-4 py-3 font-medium">Attrition</th>
                      <th className="px-4 py-3 font-medium">Vacant</th>
                      <th className="px-4 py-3 font-medium">Training</th>
                      <th className="px-4 py-3 font-medium">Cases</th>
                      <th className="px-4 py-3 font-medium">Certs expiring</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {result.data.departments.map((d) => (
                      <tr key={d.departmentId} className="hover:bg-muted/30">
                        <td className="px-4 py-3 font-medium text-foreground">{d.departmentName}</td>
                        <td className="px-4 py-3">
                          <Badge variant={LEVEL_VARIANT[d.riskLevel]}>
                            {formatEnumLabel(d.riskLevel)} · {d.riskScore}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{d.headcount}</td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {d.attritionRate}% <span className="text-xs">({d.exitsLast12Months})</span>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {d.vacantPositions}/{d.totalPositions}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {d.trainingCompliancePercent === null ? "—" : `${d.trainingCompliancePercent}%`}
                          {d.overdueTraining > 0 ? <span className="text-xs text-amber-600"> · {d.overdueTraining} overdue</span> : null}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{d.openConductCases || "—"}</td>
                        <td className="px-4 py-3 text-muted-foreground">{d.expiringCertifications || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          <section className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Top register risks</CardTitle>
                <CardDescription>Highest rated, still open.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                {result.data.topRegisterRisks.length === 0 ? <p className="text-muted-foreground">No risks logged yet.</p> : null}
                {result.data.topRegisterRisks.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-foreground">{r.title}</span>
                    <Badge variant={LEVEL_VARIANT[r.level]}>{r.rating}</Badge>
                  </div>
                ))}
                <Link href="/staff/risk/register" className="pt-1 text-xs font-medium text-primary hover:underline">
                  Open the risk register →
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Vacant positions</CardTitle>
                <CardDescription>Approved positions with nobody in them.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-1.5 text-sm">
                {result.data.vacantPositions.length === 0 ? <p className="text-muted-foreground">No vacant positions.</p> : null}
                {result.data.vacantPositions.map((p, i) => (
                  <div key={`${p.title}-${i}`} className="flex items-center justify-between gap-2">
                    <span className="truncate text-foreground">{p.title}</span>
                    <span className="truncate text-xs text-muted-foreground">{p.departmentName}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </section>
        </>
      )}
    </div>
  )
}
