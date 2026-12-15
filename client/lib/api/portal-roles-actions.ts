"use server"

import { revalidatePath } from "next/cache"

import { apiFetch, ApiError } from "./client"

export interface SimpleResult {
  ok: boolean
  error?: string
}

async function run(path: string, body?: unknown): Promise<SimpleResult> {
  try {
    await apiFetch(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) })
  } catch (error) {
    return { ok: false, error: error instanceof ApiError ? error.message : "Something went wrong. Please try again." }
  }
  revalidatePath("/staff/people", "layout")
  return { ok: true }
}

export async function assignRole(employeeId: string, role: string) {
  return run("/portal-roles/assign", { employeeId, role })
}
export async function revokeRole(employeeId: string, role: string) {
  return run("/portal-roles/revoke", { employeeId, role })
}
export async function setAccountActive(employeeId: string, active: boolean) {
  return run(`/portal-roles/accounts/${encodeURIComponent(employeeId)}/active`, { active })
}
export async function sendAccountReset(employeeId: string) {
  return run(`/portal-roles/accounts/${encodeURIComponent(employeeId)}/send-reset`)
}
export async function resetTwoFactor(employeeId: string) {
  return run(`/portal-roles/accounts/${encodeURIComponent(employeeId)}/reset-2fa`)
}
