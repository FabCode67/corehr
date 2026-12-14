import type { PortalRole, SessionUser } from "./session"

/** HR admins can open every role page; otherwise the matching portal role is needed. */
export function canUseRole(user: Pick<SessionUser, "role" | "roles"> | null | undefined, role: PortalRole): boolean {
  if (!user) return false
  return user.role === "admin" || Boolean(user.roles?.includes(role))
}
