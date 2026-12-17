import { ContractType, LeaveEntitlementCategory } from "@prisma/client"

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
