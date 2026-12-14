import { apiFetchSafe } from "./client"

export interface ComplianceDashboard {
  generatedAt: string
  kpis: {
    mandatoryCompliancePercent: number | null
    overdueMandatoryTraining: number
    expiredCertifications: number
    expiringCertifications: number
    pendingVerification: number
    bnrApprovalMissing: number
    openDisciplinaryCases: number
    openGrievances: number
    overdueExitClearances: number
  }
  trainingByDepartment: { departmentId: string; departmentName: string; assigned: number; completed: number; awaiting: number; overdue: number; percent: number | null }[]
  certificationAlerts: { id: string; name: string; expiryDate: string; expired: boolean; employeeNumber: string; employeeName: string }[]
  bnrMissing: { employeeNumber: string; employeeName: string; jobTitle: string | null }[]
  caseBreakdown: { status: string; count: number }[]
}

export function fetchComplianceDashboard() {
  return apiFetchSafe<ComplianceDashboard>("/compliance/dashboard")
}
