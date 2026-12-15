import type { PortalRole } from "@/lib/session"

/** Pure helpers — safe to import from client components. */
export const PORTAL_ROLES: { role: PortalRole; label: string; description: string }[] = [
  { role: "PROFILE_MANAGER", label: "Profile Manager", description: "Manages employee profiles, verifies qualifications, assigns roles and resets accounts." },
  { role: "COMPLIANCE_MANAGER", label: "Compliance Manager", description: "Monitors compliance, regulatory reports and mandatory training." },
  { role: "RISK_MANAGER", label: "Risk Manager", description: "Monitors workforce risk and maintains the HR risk register." },
]

export const roleLabel = (role: string) => (role === "TWO_FACTOR" ? "Two-factor sign-in" : PORTAL_ROLES.find((r) => r.role === role)?.label ?? role)
