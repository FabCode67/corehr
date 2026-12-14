import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LiveFilterSelect } from "@/components/live-filter-select"
import { fetchDepartments } from "@/lib/api/departments"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { fetchRiskRegister } from "@/lib/api/risk"
import { RISK_CATEGORIES, RISK_STATUSES, type RiskLevel } from "@/lib/risk-constants"
import { getSession } from "@/lib/get-session"
import { canUseRole } from "@/lib/portal-access"

import { Restricted } from "../../people/restricted"
import { RiskTabs } from "../risk-tabs"

import { RiskForm } from "./risk-form"
import { RiskRowActions } from "./risk-row-actions"

const LEVEL_VARIANT: Record<RiskLevel, "destructive" | "secondary" | "success"> = { HIGH: "destructive", MEDIUM: "secondary", LOW: "success" }

export default async function RiskRegisterPage({ searchParams }: { searchParams: Promise<{ status?: string; category?: string }> }) {
  const session = await getSession()
  if (!canUseRole(session, "RISK_MANAGER")) {
    return <Restricted title="Risk register" text="This page is available to Risk Managers and HR administrators." />
  }
  const { status, category } = await searchParams
  const [result, departmentsResult] = await Promise.all([fetchRiskRegister({ status, category }), fetchDepartments()])
  const departments = departmentsResult.ok ? departmentsResult.data.map((d) => ({ id: d.id, name: d.name })) : []

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Risk Management</h1>
          <p className="text-sm text-muted-foreground">The register of HR risks, with owner, rating and mitigation.</p>
        </div>
      </div>
      <RiskTabs />

      <RiskForm departments={departments} />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 py-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">Status</label>
            <LiveFilterSelect param="status" defaultValue={status ?? ""} options={RISK_STATUSES.map((s) => ({ value: s, label: formatEnumLabel(s) }))} placeholder="Any status" searchPlaceholder="Search…" className="w-44" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">Category</label>
            <LiveFilterSelect param="category" defaultValue={category ?? ""} options={RISK_CATEGORIES.map((c) => ({ value: c, label: formatEnumLabel(c) }))} placeholder="Any category" searchPlaceholder="Search…" className="w-44" />
          </div>
        </CardContent>
      </Card>

      {!result.ok ? (
        <Card className="border-dashed border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base">Can&apos;t load the register</CardTitle>
            <CardDescription>{result.error}</CardDescription>
          </CardHeader>
        </Card>
      ) : result.data.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">No risks logged yet. Use “Log a risk” to add the first one.</CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {result.data.map((risk) => (
            <Card key={risk.id}>
              <CardContent className="flex flex-col gap-3 pt-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-foreground">{risk.title}</h3>
                      <Badge variant={LEVEL_VARIANT[risk.level]}>
                        {formatEnumLabel(risk.level)} · {risk.rating}
                      </Badge>
                      <Badge variant="outline">{formatEnumLabel(risk.category)}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {risk.departmentName ?? "Bank-wide"} · Likelihood {risk.likelihood} × Impact {risk.impact}
                      {risk.ownerName ? ` · Owner: ${risk.ownerName}` : ""}
                      {risk.dueDate ? ` · Review by ${new Date(risk.dueDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}
                    </p>
                  </div>
                  <RiskRowActions id={risk.id} status={risk.status} />
                </div>
                {risk.description ? <p className="text-sm text-foreground">{risk.description}</p> : null}
                {risk.mitigation ? (
                  <p className="rounded-md bg-muted/50 p-3 text-sm">
                    <span className="font-medium text-foreground">Mitigation: </span>
                    <span className="text-muted-foreground">{risk.mitigation}</span>
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
