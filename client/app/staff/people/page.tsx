import Link from "next/link"

import { LiveFilterSelect } from "@/components/live-filter-select"
import { LiveSearchInput } from "@/components/live-search-input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Pagination } from "@/components/ui/pagination"
import { fetchDirectory } from "@/lib/api/portal-roles"
import { getSession } from "@/lib/get-session"
import { canUseRole } from "@/lib/portal-access"
import { PORTAL_ROLES } from "@/lib/portal-roles"

import { PeopleTabs } from "./people-tabs"
import { PersonControls } from "./person-controls"
import { Restricted } from "./restricted"

export default async function PeopleAdminPage({ searchParams }: { searchParams: Promise<{ search?: string; role?: string; page?: string }> }) {
  const session = await getSession()
  if (!canUseRole(session, "PROFILE_MANAGER")) {
    return <Restricted title="People Admin" text="This page is available to Profile Managers and HR administrators." />
  }
  const { search, role, page } = await searchParams
  const pageNumber = Math.max(1, Number(page) || 1)
  const result = await fetchDirectory({ search, role, page: pageNumber })

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">People Admin</h1>
        <p className="text-sm text-muted-foreground">Manage employee profiles, give roles, and look after accounts.</p>
      </div>
      <PeopleTabs />

      <div className="grid gap-3 md:grid-cols-3">
        {PORTAL_ROLES.map((r) => (
          <Card key={r.role}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">{r.label}</CardTitle>
              <CardDescription>{r.description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 py-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">Search</label>
            <LiveSearchInput placeholder="Name, staff ID or email…" defaultValue={search ?? ""} className="w-64" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">Role</label>
            <LiveFilterSelect
              param="role"
              defaultValue={role ?? ""}
              options={PORTAL_ROLES.map((r) => ({ value: r.role, label: r.label }))}
              placeholder="Any role"
              searchPlaceholder="Search roles…"
              className="w-48"
            />
          </div>
        </CardContent>
      </Card>

      {!result.ok ? (
        <Card className="border-dashed border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base">Can&apos;t load the directory</CardTitle>
            <CardDescription>{result.error}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          {result.data.data.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">No employees match.</p>
          ) : (
            <div className="divide-y divide-border">
              {result.data.data.map((person) => (
                <div key={person.employeeNumber} className="grid gap-3 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/staff/people/${encodeURIComponent(person.employeeNumber)}`} className="truncate font-medium text-foreground hover:text-primary hover:underline">
                        {person.name}
                      </Link>
                      {person.isAdmin ? <Badge variant="secondary">HR admin</Badge> : null}
                      {!person.isActive ? <Badge variant="outline">Inactive</Badge> : null}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {person.employeeNumber} · {person.email}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[person.jobTitle, person.department].filter(Boolean).join(" · ") || "No position"}
                    </p>
                  </div>
                  <PersonControls employeeNumber={person.employeeNumber} roles={person.roles} isActive={person.isActive} isSelf={person.employeeNumber === session?.employeeId} />
                </div>
              ))}
            </div>
          )}
          <Pagination
            page={result.data.page}
            total={result.data.total}
            pageSize={result.data.pageSize}
            totalPages={Math.max(1, Math.ceil(result.data.total / result.data.pageSize))}
            basePath="/staff/people"
            searchParams={{ search, role }}
          />
        </Card>
      )}
      <p className="text-xs text-muted-foreground">A person must sign out and sign in again before a new role appears in their menu.</p>
    </div>
  )
}
