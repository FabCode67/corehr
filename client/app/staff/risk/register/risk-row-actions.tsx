"use client"

import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { RISK_STATUSES, type RiskStatus } from "@/lib/risk-constants"
import { deleteRisk, setRiskStatus } from "@/lib/api/risk-actions"

export function RiskRowActions({ id, status }: { id: string; status: RiskStatus }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  function run(key: string, action: () => Promise<{ ok: boolean }>) {
    setBusy(key)
    startTransition(async () => {
      await action()
      setBusy(null)
    })
  }

  return (
    <div className="flex items-center gap-2">
      <Select value={status} disabled={busy !== null} onChange={(e) => run("status", () => setRiskStatus(id, e.target.value))} className="h-8 w-36 text-xs" aria-label="Status">
        {RISK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {formatEnumLabel(s)}
          </option>
        ))}
      </Select>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy !== null}
        onClick={() => {
          if (window.confirm("Delete this risk from the register?")) run("delete", () => deleteRisk(id))
        }}
      >
        {busy === "delete" ? "Deleting…" : "Delete"}
      </Button>
    </div>
  )
}
