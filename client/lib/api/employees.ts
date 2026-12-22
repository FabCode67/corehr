import type { Branch } from "./branches"
import { apiFetchSafe } from "./client"
import type { PaginatedResult } from "./pagination"

export type Gender = "MALE" | "FEMALE"
export type MaritalStatus = "SINGLE" | "MARRIED" | "DIVORCED" | "WIDOWED"
export type ContractType = "PERMANENT" | "TEMPORARY" | "GRADUATE_TRAINEE" | "INTERN"
export type EmploymentStatus = "ACTIVE" | "EXIT"
export type ExitReason = "RESIGNATION" | "TERMINATION" | "END_OF_CONTRACT" | "RETIREMENT" | "DECEASED"
/** Manually-set status for someone still employed (EDWH Staff Status 2 / 9). */
export type ActiveStaffStatus = "SUSPENDED" | "DISABILITY"
export type ExitType = "REGRETTABLE" | "NON_REGRETTABLE"
export type EducationType =
  | "DEGREE"
  | "DIPLOMA"
  | "CERTIFICATE"
  | "PROFESSIONAL_CERTIFICATION"
  | "TRAINING"
  | "COURSE"
  | "WORKSHOP"

export interface EmployeePosition {
  id: string
  title: string
  department: { id: string; name: string }
  unit: { id: string; name: string } | null
  level: { id: string; name: string; code: string | null }
}

export interface EmployeeBand {
  id: string
  name: string
  rank: number
}

export interface EmployeeChild {
  id: string
  fullName: string
  /** No longer collected; only set on children recorded earlier. */
  dateOfBirth: string | null
  gender: Gender
}

export type FamilyRelationship = "SPOUSE" | "CHILD" | "PARENT" | "SIBLING" | "OTHER"

export interface EmployeeFamilyMember {
  id: string
  name: string
  relationship: FamilyRelationship
  gender: Gender | null
  dateOfBirth: string | null
  occupation: string | null
  contactNumber: string | null
}

/** See server/src/modules/employees/employees.service.ts's getFamilyTree()
 *  doc comment for why every relationship is split into "primary" (the
 *  Step 4 registration wizard's own fields/records) and "additional"
 *  (EmployeeFamilyMember rows — bulk-imported, or a relationship the
 *  wizard has no field for at all). */
export interface EmployeeFamilyTree {
  employee: { id: string; firstName: string; middleName: string | null; lastName: string; profilePictureUrl: string | null }
  parents: EmployeeFamilyMember[]
  siblings: EmployeeFamilyMember[]
  other: EmployeeFamilyMember[]
  spouse: {
    primary: { name: string; phone: string | null; dateOfBirth: string | null } | null
    additional: EmployeeFamilyMember[]
  }
  children: {
    primary: EmployeeChild[]
    additional: EmployeeFamilyMember[]
  }
}

export interface EmployeeEducation {
  id: string
  type: EducationType
  /** BNR/EDWH Education Code (1-8); see lib/edwh-codes.ts. */
  bnrEducationCode?: number | null
  title: string
  institution: string
  fieldOfStudy: string | null
  grade: string | null
  startDate: string
  endDate: string | null
  certificateUrl: string | null
  description: string | null
}

export interface Employee {
  /** The Staff ID (e.g. "EMP-0001") — Employee's primary key everywhere,
   *  used as the identifier in every route/link/foreign-key reference. */
  employeeNumber: string

  // Step 1: Basic Information
  firstName: string
  middleName: string | null
  lastName: string
  preferredName: string | null
  gender: Gender
  dateOfBirth: string
  nationalIdNumber: string
  nationality: string
  maritalStatus: MaritalStatus
  email: string
  phone: string
  branchId: string | null
  branch?: Branch | null
  profilePictureUrl: string | null

  // Auth (passwordHash is never returned by the API)
  isAdmin: boolean

  // Step 2: Employment Details
  contractType: ContractType | null
  employmentStartDate: string | null
  probationEndDate: string | null
  contractEndDate: string | null
  previousEmployee: boolean
  previousEmployeeNumber: string | null
  previousPositionHeld: string | null
  previousDepartment: string | null
  previousExitDate: string | null
  previousReasonForLeaving: string | null
  previousBankingExperienceYears: number | null

  // BNR/EDWH regulatory compliance — HR sets these directly on the
  // employee's profile, typically only for senior grades (Head of
  // Department, Assistant General Manager, Deputy Director, Director; see
  // edwh-report.service.ts's GRADE_CODE mapping), but nothing enforces that
  // here. Both null until HR fills them in.
  bnrApprovalRequired: boolean | null
  activeStatusOverride?: ActiveStaffStatus | null
  bnrApprovalDate: string | null
  areaOfSpecialisation: string | null

  // Step 3: Position Assignment
  positionId: string | null
  bandId: string | null
  reportingManagerOverrideId: string | null
  position?: EmployeePosition | null
  band?: EmployeeBand | null

  // Step 4: Family Information
  partnerName: string | null
  partnerPhone: string | null
  partnerDateOfBirth: string | null
  children?: EmployeeChild[]

  // Step 5: Education & Professional Development
  education?: EmployeeEducation[]

  employmentStatus: EmploymentStatus
  isActive: boolean

  // Exit Management
  exitInitiatedAt: string | null
  exitInitiatedById: string | null
  exitDate: string | null
  exitReason: ExitReason | null
  exitType: ExitType | null
  nextMove: string | null
  exitComments: string | null
}

export type FormInstanceStatus = "DRAFT" | "ASSIGNED" | "IN_PROGRESS" | "SUBMITTED" | "PENDING_SIGNATURES" | "REJECTED" | "COMPLETED" | "ARCHIVED"

export interface ExitFormStatus {
  id: string
  status: FormInstanceStatus
  assignmentDate: string
  dueDate: string | null
  submittedAt: string | null
  completedAt: string | null
  formTemplate: { title: string }
}

/** The auto-assigned Exit Clearance Form's current progress, for HR's exit
 *  tracker — see ExitProcessService.getExitFormStatus() on the backend.
 *  Returns null if exit hasn't been initiated (or the template is missing). */
export function fetchExitFormStatus(id: string) {
  return apiFetchSafe<ExitFormStatus | null>(`/employees/${id}/exit-form-status`)
}

export interface PositionHistoryEntry {
  id: string
  changeType: string
  changeReason: string | null
  effectiveFrom: string
  effectiveTo: string | null
  position: { id: string; title: string }
  band: { id: string; name: string }
}

export interface ReportingManagerResult {
  manager: { id: string; firstName: string; middleName: string | null; lastName: string; positionId: string } | null
  source: "OVERRIDE" | "POSITION_HIERARCHY" | "NONE"
  candidates?: { id: string; firstName: string; middleName: string | null; lastName: string }[]
}

export function fetchEmployees(includeInactive = false) {
  return apiFetchSafe<Employee[]>(`/employees${includeInactive ? "?includeInactive=true" : ""}`)
}

/** Just what pickers and previews need (id, name, position, active) — far
 *  lighter than fetchEmployees(), which returns full records. */
export type EmployeeSummary = Pick<Employee, "employeeNumber" | "firstName" | "middleName" | "lastName" | "positionId" | "isActive">

export function fetchEmployeeSummaries(includeInactive = false) {
  return apiFetchSafe<EmployeeSummary[]>(`/employees?view=summary${includeInactive ? "&includeInactive=true" : ""}`)
}

/** Paginated version for the Employees admin table — see lib/api/pagination.ts. */
export function fetchEmployeesPaginated(params: {
  includeInactive?: boolean
  branchId?: string
  departmentId?: string
  unitId?: string
  positionId?: string
  bandId?: string
  levelId?: string
  search?: string
  page?: number
  pageSize?: number
}) {
  const query = new URLSearchParams()
  if (params.includeInactive) query.set("includeInactive", "true")
  if (params.branchId) query.set("branchId", params.branchId)
  if (params.departmentId) query.set("departmentId", params.departmentId)
  if (params.unitId) query.set("unitId", params.unitId)
  if (params.positionId) query.set("positionId", params.positionId)
  if (params.bandId) query.set("bandId", params.bandId)
  if (params.levelId) query.set("levelId", params.levelId)
  if (params.search) query.set("search", params.search)
  query.set("page", String(params.page ?? 1))
  if (params.pageSize) query.set("pageSize", String(params.pageSize))
  return apiFetchSafe<PaginatedResult<Employee>>(`/employees?${query.toString()}`)
}

export function fetchEmployee(id: string) {
  return apiFetchSafe<Employee>(`/employees/${id}`)
}

export function fetchEmployeeByNumber(employeeNumber: string) {
  return apiFetchSafe<Employee>(`/employees/by-number/${employeeNumber}`)
}

export function fetchEmployeeHistory(id: string) {
  return apiFetchSafe<PositionHistoryEntry[]>(`/employees/${id}/history`)
}

export function fetchReportingManager(id: string) {
  return apiFetchSafe<ReportingManagerResult>(`/employees/${id}/reporting-manager`)
}

export interface DirectReport {
  employeeNumber: string
  firstName: string
  middleName: string | null
  lastName: string
  email: string
  position: { title: string } | null
  branch: { name: string } | null
}

/** Everyone who reports to this employee — powers "My Team" on the staff
 *  dashboard and the line-manager leave-approvals queue. */
export function fetchDirectReports(id: string) {
  return apiFetchSafe<DirectReport[]>(`/employees/${id}/direct-reports`)
}

export function fetchEmployeeFamilyTree(id: string) {
  return apiFetchSafe<EmployeeFamilyTree>(`/employees/${id}/family-tree`)
}

// ---- Column-picker export (Employees table "Export" button) ----------------

export interface EmployeeExportColumn {
  key: string
  label: string
  group: "Personal Information" | "Employment" | "Exit Management" | "System Access"
}

/** The full catalog of exportable columns — fetched server-side (this
 *  function uses apiFetchSafe, so it only runs in a Server Component/Action)
 *  and passed down as a prop to the client-side export dialog, same pattern
 *  as departments/levels/positions being fetched in a page and handed to
 *  PositionForm. */
export function fetchEmployeeExportColumns() {
  return apiFetchSafe<EmployeeExportColumn[]>("/employees/export/columns")
}


export interface LineManagerSummary {
  id: string
  firstName: string
  middleName: string | null
  lastName: string
}

/** Batch lookup backing the employee list's Line Manager column — see
 *  EmployeesService.getLineManagersBatch() for why this exists instead of
 *  calling fetchReportingManager() once per row. */
export function fetchLineManagersBatch() {
  return apiFetchSafe<Record<string, LineManagerSummary | null>>("/employees/line-managers")
}

// Computed display fields (Tenure, Total Banking Experience, probation
// countdown) have moved to ./employee-utils — pure functions, kept free of
// this file's next/headers-dependent apiFetchSafe import so Client
// Components can use them (see that file's doc comment).
