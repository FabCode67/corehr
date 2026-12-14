"use server"

import { revalidatePath } from "next/cache"

import { apiFetch, ApiError } from "./client"

export interface RiskFormState {
  error?: string
  success?: boolean
}

const text = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim()
  return v === "" ? undefined : v
}

function payload(fd: FormData) {
  return {
    title: text(fd, "title"),
    description: text(fd, "description"),
    category: text(fd, "category"),
    departmentId: text(fd, "departmentId"),
    likelihood: Number(fd.get("likelihood")),
    impact: Number(fd.get("impact")),
    ownerId: text(fd, "ownerId"),
    mitigation: text(fd, "mitigation"),
    status: text(fd, "status"),
    dueDate: text(fd, "dueDate"),
  }
}

export async function createRisk(_prev: RiskFormState | undefined, formData: FormData): Promise<RiskFormState> {
  const body = payload(formData)
  if (!body.title || body.title.length < 3) return { error: "Give the risk a title (at least 3 characters)." }
  try {
    await apiFetch("/risk/register", { method: "POST", body: JSON.stringify(body) })
  } catch (error) {
    return { error: error instanceof ApiError ? error.message : "Could not save the risk." }
  }
  revalidatePath("/staff/risk", "layout")
  return { success: true }
}

export async function updateRisk(id: string, _prev: RiskFormState | undefined, formData: FormData): Promise<RiskFormState> {
  try {
    await apiFetch(`/risk/register/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload(formData)) })
  } catch (error) {
    return { error: error instanceof ApiError ? error.message : "Could not update the risk." }
  }
  revalidatePath("/staff/risk", "layout")
  return { success: true }
}

export async function setRiskStatus(id: string, status: string) {
  try {
    await apiFetch(`/risk/register/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) })
  } catch {
    return { ok: false }
  }
  revalidatePath("/staff/risk", "layout")
  return { ok: true }
}

export async function deleteRisk(id: string) {
  try {
    await apiFetch(`/risk/register/${encodeURIComponent(id)}`, { method: "DELETE" })
  } catch {
    return { ok: false }
  }
  revalidatePath("/staff/risk", "layout")
  return { ok: true }
}
