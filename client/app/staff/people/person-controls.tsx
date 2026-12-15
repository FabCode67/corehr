"use client"

import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { assignRole, resetTwoFactor, revokeRole, sendAccountReset, setAccountActive } from "@/lib/api/portal-roles-actions"
import { PORTAL_ROLES } from "@/lib/portal-roles"
import type { PortalRole } from "@/lib/session"
import { cn } from "@/lib/utils"

export function PersonControls({
  employeeNumber,
  roles,
  isActive,
  isSelf,
}: {
  employeeNumber: string
  roles: PortalRole[]
  isActive: boolean
  isSelf: boolean
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [, startTransition] = useTransition()

  function run(key: string, action: () => Promise<{ ok: boolean; error?: string }>, success?: string) {
    setMessage(null)
    setBusy(key)
    startTransition(async () => {
      const result = await action()
      setBusy(null)
      setMessage(result.ok ? (success ? { text: success } : null) : { text: result.error ?? "Failed.", error: true })
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {PORTAL_ROLES.map(({ role, label }) => {
          const has = roles.includes(role)
          return (
            <button
              key={role}
              type="button"
              disabled={busy !== null || !isActive}
              onClick={() => run(role, () => (has ? revokeRole(employeeNumber, role) : assignRole(employeeNumber, role)))}
              title={has ? `Remove ${label}` : `Make ${label}`}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50",
                has ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted"
              )}
            >
              {busy === role ? "Saving…" : has ? `✓ ${label}` : `+ ${label}`}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => run("reset", () => sendAccountReset(employeeNumber), "Reset link sent.")}>
          {busy === "reset" ? "Sending…" : "Send reset link"}
        </Button>
        {!isSelf ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() => {
              if (!window.confirm("Reset this person's two-factor sign-in? They will set it up again at their next sign-in.")) return
              run("2fa", () => resetTwoFactor(employeeNumber), "Two-factor reset. They will set it up again at next sign-in.")
            }}
          >
            {busy === "2fa" ? "Resetting…" : "Reset 2FA"}
          </Button>
        ) : null}
        {!isSelf ? (
          <Button
            type="button"
            size="sm"
            variant={isActive ? "outline" : "default"}
            disabled={busy !== null}
            onClick={() => {
              if (isActive && !window.confirm("Deactivate this account? They will no longer be able to sign in.")) return
              run("active", () => setAccountActive(employeeNumber, !isActive))
            }}
          >
            {busy === "active" ? "Saving…" : isActive ? "Deactivate" : "Reactivate"}
          </Button>
        ) : null}
      </div>
      {message ? <p className={cn("text-xs", message.error ? "text-destructive" : "text-emerald-600")}>{message.text}</p> : null}
    </div>
  )
}
