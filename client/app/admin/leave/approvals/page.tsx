import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Pagination } from "@/components/ui/pagination"
import { Select } from "@/components/ui/select"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { fetchBranches } from "@/lib/api/branches"
import { fetchDepartments } from "@/lib/api/departments"
import { fullName } from "@/lib/format-name"
import { fetchLeaveRequestsPaginated, fetchLeaveTypes, type LeaveRequestStatus } from "@/lib/api/leave"
import { formatLeaveStatusLabel } from "@/lib/api/leave-utils"
import { getSession } from "@/lib/get-session"

import { ImportManager } from "../../imports/import-manager"
import { LeaveTabs } from "../leave-tabs"
import { DecideRequestForm } from "./decide-request-form"

const STATUS_VARIANT: Record<LeaveRequestStatus, "success" | "destructive" | "secondary" | "outline"> = {
  DRAFT: "outline",
  SUBMITTED: "secondary",
  PENDING_APPROVAL: "secondary",
  APPROVED: "success",
  REJECTED: "destructive",
  CANCELLED: "outline",
  COMPLETED: "secondary",
}

const ALL_STATUSES: LeaveRequestStatus[] = [
  "SUBMITTED",
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "COMPLETED",
]

interface SearchParams {
  [key: string]: string | undefined
  departmentId?: string
  branchId?: string
  leaveTypeId?: string
  status?: string
  pendingPage?: string
  allPage?: string
}

export default async function AdminLeaveApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const filters = await searchParams
  const session = await getSession()

  const [pendingResult, allResult, departmentsResult, branchesResult, leaveTypesResult] = await Promise.all([
    fetchLeaveRequestsPaginated(
      {
        status: "PENDING_APPROVAL",
        departmentId: filters.departmentId,
        branchId: filters.branchId,
        leaveTypeId: filters.leaveTypeId,
      },
      filters.pendingPage ? Number(filters.pendingPage) : 1
    ),
    fetchLeaveRequestsPaginated(
      {
        departmentId: filters.departmentId,
        branchId: filters.branchId,
        leaveTypeId: filters.leaveTypeId,
        status: filters.status as LeaveRequestStatus | undefined,
      },
      filters.allPage ? Number(filters.allPage) : 1
    ),
    fetchDepartments(),
    fetchBranches(),
    fetchLeaveTypes(),
  ])

  const departments = departmentsResult.ok ? departmentsResult.data : []
  const branches = branchesResult.ok ? branchesResult.data : []
  const leaveTypes = leaveTypesResult.ok ? leaveTypesResult.data : []
  const pending = pendingResult.ok ? pendingResult.data.data : []
  const all = allResult.ok ? allResult.data.data : []

  const actingEmployeeId = session?.employeeId ?? ""

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Leave Management</h1>
          <p className="text-sm text-muted-foreground">
            Approve or reject leave requests, review policy, and track the leave calendar.
          </p>
        </div>
        <ImportManager moduleKey="leave" moduleLabel="Leave" actingEmployeeId={actingEmployeeId} />
      </div>

      <LeaveTabs />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">Department</label>
              <SearchableSelect
                options={departments.map((department) => ({ value: department.id, label: department.name }))}
                name="departmentId"
                defaultValue={filters.departmentId ?? ""}
                placeholder="All departments"
                searchPlaceholder="Search departments…"
                className="w-44"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">Branch</label>
              <SearchableSelect
                options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
                name="branchId"
                defaultValue={filters.branchId ?? ""}
                placeholder="All branches"
                searchPlaceholder="Search branches…"
                className="w-44"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">Leave type</label>
              <Select name="leaveTypeId" defaultValue={filters.leaveTypeId ?? ""} className="w-44">
                <option value="">All types</option>
                {leaveTypes.map((leaveType) => (
                  <option key={leaveType.id} value={leaveType.id}>
                    {leaveType.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">Status (all requests)</label>
              <Select name="status" defaultValue={filters.status ?? ""} className="w-44">
                <option value="">Any status</option>
                {ALL_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {formatLeaveStatusLabel(status)}
                  </option>
                ))}
              </Select>
            </div>
            <button
              type="submit"
              className="h-9 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              Apply
            </button>
            <Link href="/admin/leave/approvals" className="text-xs text-muted-foreground hover:underline">
              Clear filters
            </Link>
          </form>
        </CardContent>
      </Card>

      <Card className="overflow-hidden p-0">
        <CardHeader className="px-6 pt-6">
          <CardTitle>Pending approvals</CardTitle>
          <CardDescription>{pending.length} request(s) awaiting a decision.</CardDescription>
        </CardHeader>
        {!pendingResult.ok ? (
          <CardContent className="py-6 text-sm text-destructive">{pendingResult.error}</CardContent>
        ) : pending.length === 0 ? (
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Nothing pending right now.
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Leave type</th>
                  <th className="px-4 py-3 font-medium">Dates</th>
                  <th className="px-4 py-3 font-medium">Days</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                  <th className="px-4 py-3 font-medium">Current step</th>
                  <th className="px-4 py-3 font-medium">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pending.map((request) => {
                  const currentApproval = request.approvals.find(
                    (approval) => approval.order === request.currentStepOrder
                  )
                  return (
                    <tr key={request.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">
                          {fullName(request.employee)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {request.employee.position?.department.name ?? "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{request.leaveType.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {request.startDate.slice(0, 10)} → {request.endDate.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{request.numberOfDays}</td>
                      <td className="max-w-56 px-4 py-3 text-muted-foreground">
                        <p className="truncate" title={request.reason ?? ""}>
                          {request.reason || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">
                          {currentApproval?.role === "LINE_MANAGER"
                            ? "Line manager"
                            : currentApproval?.role === "HR"
                              ? "HR"
                              : currentApproval
                                ? formatEnumLabel(currentApproval.role)
                                : "—"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        {currentApproval?.role === "LINE_MANAGER" ? (
                          // HR decides only after the line manager has approved.
                          <p className="max-w-48 text-xs text-muted-foreground">
                            Waiting for the line manager. It comes to HR once they approve.
                          </p>
                        ) : (
                          <DecideRequestForm requestId={request.id} actingEmployeeId={session?.employeeId ?? null} />
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {pendingResult.ok ? (
          <Pagination
            page={pendingResult.data.page}
            totalPages={pendingResult.data.totalPages}
            total={pendingResult.data.total}
            pageSize={pendingResult.data.pageSize}
            basePath="/admin/leave/approvals"
            searchParams={filters}
            paramName="pendingPage"
          />
        ) : null}
      </Card>

      <Card className="overflow-hidden p-0">
        <CardHeader className="px-6 pt-6">
          <CardTitle>All requests</CardTitle>
        </CardHeader>
        {!allResult.ok ? (
          <CardContent className="py-6 text-sm text-destructive">{allResult.error}</CardContent>
        ) : all.length === 0 ? (
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No leave requests match these filters.
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Leave type</th>
                  <th className="px-4 py-3 font-medium">Dates</th>
                  <th className="px-4 py-3 font-medium">Days</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {all.map((request) => (
                  <tr key={request.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">
                        {request.employee.firstName} {request.employee.lastName}
                      </p>
                      <p className="text-xs text-muted-foreground">{request.employee.employeeNumber}</p>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{request.leaveType.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {request.startDate.slice(0, 10)} → {request.endDate.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{request.numberOfDays}</td>
                    <td className="max-w-56 px-4 py-3 text-muted-foreground">
                      <p className="truncate" title={request.reason ?? ""}>
                        {request.reason || "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_VARIANT[request.status]}>
                        {formatLeaveStatusLabel(request.status)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {allResult.ok ? (
          <Pagination
            page={allResult.data.page}
            totalPages={allResult.data.totalPages}
            total={allResult.data.total}
            pageSize={allResult.data.pageSize}
            basePath="/admin/leave/approvals"
            searchParams={filters}
            paramName="allPage"
          />
        ) : null}
      </Card>
    </div>
  )
}
