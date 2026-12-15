import { apiFetchSafe } from "./client"
import type { PortalRole } from "../session"

export interface DirectoryPerson {
  employeeNumber: string
  name: string
  email: string
  isActive: boolean
  isAdmin: boolean
  employmentStatus: string
  jobTitle: string | null
  department: string | null
  roles: PortalRole[]
}

export interface Directory {
  total: number
  page: number
  pageSize: number
  data: DirectoryPerson[]
}

export interface RoleAuditEntry {
  id: string
  employeeNumber: string
  employeeName: string
  role: PortalRole | "TWO_FACTOR"
  action: "GRANTED" | "REVOKED" | "RESET"
  performedById: string
  performedByName: string
  createdAt: string
}

export function fetchDirectory(params: { search?: string; role?: string; page?: number }) {
  const q = new URLSearchParams()
  if (params.search) q.set("search", params.search)
  if (params.role) q.set("role", params.role)
  if (params.page) q.set("page", String(params.page))
  return apiFetchSafe<Directory>(`/portal-roles/directory?${q.toString()}`)
}

export function fetchRoleAudit() {
  return apiFetchSafe<RoleAuditEntry[]>("/portal-roles/audit")
}
