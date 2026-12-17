import { ContractType, LeaveCategory, LeaveEntitlementCategory } from "@prisma/client"

/**
 * A leave type with no yearly cap: any non-Annual type whose
 * maxDaysPerYear is left empty (e.g. Sick, Compassionate, Study leave).
 * Such types are never blocked for "insufficient balance" and never raise
 * low-balance alerts; the balance row still tracks days taken/pending.
 * Annual leave always has an entitlement (from LeaveEntitlementRule).
 */
export function isUnlimitedLeaveType(leaveType: { category: LeaveCategory; maxDaysPerYear: number | null }): boolean {
  return leaveType.category !== "ANNUAL" && leaveType.maxDaysPerYear == null
}

/**
 * Which LeaveEntitlementRule category an employee falls under for Annual
 * Leave: the Managing Director position (level E1) has its own rule,
 * everyone else follows their contract type. Null when the contract type
 * isn't set yet (Employment Details is an optional wizard step).
 *
 * Shared by LeaveBalancesService (when it creates/refreshes balances) and
 * HR Analytics' Leave Utilization card, so both always agree on what an
 * employee is entitled to.
 */
export function resolveLeaveEntitlementCategory(contractType: ContractType | null, positionLevelCode: string | null): LeaveEntitlementCategory | null {
  if (positionLevelCode === "E1") {
    return LeaveEntitlementCategory.MANAGING_DIRECTOR
  }
  switch (contractType) {
    case "PERMANENT":
      return LeaveEntitlementCategory.PERMANENT
    case "TEMPORARY":
      return LeaveEntitlementCategory.TEMPORARY
    case "GRADUATE_TRAINEE":
      return LeaveEntitlementCategory.GRADUATE_TRAINEE
    case "INTERN":
      return LeaveEntitlementCategory.INTERN
    default:
      return null
  }
}
