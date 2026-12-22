/**
 * The JWT payload shape — deliberately mirrors client/lib/session.ts's
 * SessionUser exactly, field for field. That file's cookie IS this token
 * (not a separate re-encoded thing), so the client can decode+verify it
 * directly into the SessionUser shape it already renders everywhere
 * without a second round trip back to the API. Keep the two in sync if
 * either changes.
 */
export interface SessionClaims {
  id: string
  name: string
  email: string
  role: "staff" | "admin"
  jobTitle: string
  department: string
  branch: string
  employeeId: string
  mustChangePassword: boolean
  /** "ldap" when the password is the user's Windows (Active Directory)
   *  password — the client hides NEXA's password features for them. */
  authSource?: "local" | "ldap"
  /** Director-level (MD) position holder — gets the MD dashboard/approvals. */
  isDirector?: boolean
  /** Deputy Director (COO) — gets the COO dashboard. */
  isDeputyDirector?: boolean
  /** Extra portal roles (PROFILE_MANAGER, COMPLIANCE_MANAGER, RISK_MANAGER), read at login. */
  roles?: string[]
}
