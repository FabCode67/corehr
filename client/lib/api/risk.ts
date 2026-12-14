import { apiFetchSafe } from "./client"
import type { RiskCategory, RiskLevel, RiskStatus } from "../risk-constants"

export interface RiskDashboard {
  generatedAt: string
  methodology: string
  kpis: {
    highRiskDepartments: number
    mediumRiskDepartments: number
    vacantPositions: number
    openConductCases: number
    openGrievances: number
    overdueExitClearances: number
    overdueMandatoryTraining: number
    expiringCertifications: number
    openRegisterRisks: number
    highRegisterRisks: number
  }
  departments: {
    departmentId: string
    departmentName: string
    headcount: number
    exitsLast12Months: number
    attritionRate: number
    vacantPositions: number
    totalPositions: number
    trainingCompliancePercent: number | null
    overdueTraining: number
    openConductCases: number
    expiringCertifications: number
    riskScore: number
    riskLevel: RiskLevel
  }[]
  vacantPositions: { title: string; departmentName: string }[]
  topRegisterRisks: { id: string; title: string; category: RiskCategory; status: RiskStatus; rating: number; level: RiskLevel }[]
}

export interface RiskEntry {
  id: string
  title: string
  description: string | null
  category: RiskCategory
  departmentId: string | null
  departmentName: string | null
  likelihood: number
  impact: number
  rating: number
  level: RiskLevel
  ownerId: string | null
  ownerName: string | null
  mitigation: string | null
  status: RiskStatus
  dueDate: string | null
  updatedAt: string
}

export const fetchRiskDashboard = () => apiFetchSafe<RiskDashboard>("/risk/dashboard")
export function fetchRiskRegister(params: { status?: string; category?: string } = {}) {
  const q = new URLSearchParams()
  if (params.status) q.set("status", params.status)
  if (params.category) q.set("category", params.category)
  return apiFetchSafe<RiskEntry[]>(`/risk/register?${q.toString()}`)
}
