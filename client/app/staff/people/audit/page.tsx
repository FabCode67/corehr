import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { fetchRoleAudit } from "@/lib/api/portal-roles"
import { getSession } from "@/lib/get-session"
import { canUseRole } from "@/lib/portal-access"
import { roleLabel } from "@/lib/portal-roles"

import { PeopleTabs } from "../people-tabs"
import { Restricted } from "../restricted"

export default async function RoleAuditPage() {
  const session = await getSession()
  if (!canUseRole(session, "PROFILE_MANAGER")) {
    return <Restricted title="Role audit log" text="This page is available to Profile Managers and HR administrators." />
  }
  const result = await fetchRoleAudit()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">People Admin</h1>
        <p className="text-sm text-muted-foreground">Every role granted or removed, and every two-factor reset, newest first.</p>
      </div>
      <PeopleTabs />
      {!result.ok ? (
        <Card className="border-dashed border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base">Can&apos;t load the audit log</CardTitle>
            <CardDescription>{result.error}</CardDescription>
          </CardHeader>
        </Card>
      ) : result.data.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">No role changes yet.</CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Change</th>
                <th className="px-4 py-3 font-medium">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.data.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{new Date(row.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td className="px-4 py-3 font-medium text-foreground">{row.employeeName}</td>
                  <td className="px-4 py-3">{roleLabel(row.role)}</td>
                  <td className="px-4 py-3">
                    <Badge variant={row.action === "GRANTED" ? "success" : "outline"}>{row.action === "GRANTED" ? "Granted" : row.action === "RESET" ? "Reset" : "Removed"}</Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{row.performedByName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
