/** Pure risk-register constants and types — safe to import from client components. */
export type RiskLevel = "HIGH" | "MEDIUM" | "LOW"
export type RiskCategory = "ATTRITION" | "VACANCY" | "CONDUCT" | "COMPLIANCE" | "SKILLS" | "SUCCESSION" | "OTHER"
export type RiskStatus = "OPEN" | "MITIGATING" | "ACCEPTED" | "CLOSED"

export const RISK_CATEGORIES: RiskCategory[] = ["ATTRITION", "VACANCY", "CONDUCT", "COMPLIANCE", "SKILLS", "SUCCESSION", "OTHER"]
export const RISK_STATUSES: RiskStatus[] = ["OPEN", "MITIGATING", "ACCEPTED", "CLOSED"]
