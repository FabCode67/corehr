"use client"

import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import {
  confirmTwoFactorSetup,
  resendTwoFactorCode,
  startTwoFactorSetup,
  verifyTwoFactor,
  type StepResult,
  type TwoFactorStep,
} from "./actions"

type Method = "EMAIL" | "TOTP"

/** Second step of sign-in: enter a code, or (first time) choose and set up a method. */
export function TwoFactorPanel({ step, onCancel }: { step: TwoFactorStep; onCancel: () => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [code, setCode] = useState("")
  const [done, setDone] = useState(false)
  // Setup only
  const [method, setMethod] = useState<Method | null>(null)
  const [setupInfo, setSetupInfo] = useState<StepResult["setup"] | null>(null)
  const [emailHint, setEmailHint] = useState(step.kind === "verify" ? step.emailHint : "")

  function handle(result: StepResult) {
    if (result.error) {
      setError(result.error)
      return false
    }
    if (result.redirectTo) {
      setDone(true)
      window.location.href = result.redirectTo
    }
    return true
  }

  function choose(m: Method) {
    if (step.kind !== "setup") return
    setError(null)
    setMethod(m)
    startTransition(async () => {
      const result = await startTwoFactorSetup(step.setupToken, m)
      if (!handle(result)) {
        setMethod(null)
        return
      }
      setSetupInfo(result.setup ?? null)
      if (result.setup?.emailHint) setEmailHint(result.setup.emailHint)
    })
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    startTransition(async () => {
      const result =
        step.kind === "verify"
          ? await verifyTwoFactor(step.challengeToken, code)
          : await confirmTwoFactorSetup(step.setupToken, method!, code)
      handle(result)
    })
  }

  function resend() {
    if (step.kind !== "verify") return
    setError(null)
    setNotice(null)
    startTransition(async () => {
      const result = await resendTwoFactorCode(step.challengeToken)
      if (handle(result)) {
        setNotice("A new code was sent.")
        if (result.emailHint) setEmailHint(result.emailHint)
      }
    })
  }

  const showCodeInput = step.kind === "verify" || (method !== null && setupInfo !== null)
  const usingEmail = step.kind === "verify" ? step.method === "EMAIL" : method === "EMAIL"

  return (
    <div className="flex flex-col gap-4 px-6" data-testid="two-factor-panel">
      {step.kind === "setup" && !showCodeInput ? (
        <>
          <div>
            <h2 className="text-xl font-semibold" data-testid="two-factor-title">Set up two-factor sign-in</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              For your security, NEXA asks for a second step every time you sign in. Choose how you want to receive your code.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Button type="button" variant="outline" className="h-auto justify-start whitespace-normal py-3 text-left" disabled={pending} onClick={() => choose("EMAIL")}>
              <span>
                <span className="block font-medium">Email code</span>
                <span className="block text-xs font-normal text-muted-foreground">We email a 6-digit code to your work email. Nothing to install.</span>
              </span>
            </Button>
            <Button type="button" variant="outline" className="h-auto justify-start whitespace-normal py-3 text-left" disabled={pending} onClick={() => choose("TOTP")}>
              <span>
                <span className="block font-medium">Authenticator app</span>
                <span className="block text-xs font-normal text-muted-foreground">Microsoft or Google Authenticator on your phone. Works without a signal.</span>
              </span>
            </Button>
          </div>
          {pending ? <p className="text-sm text-muted-foreground">Preparing…</p> : null}
        </>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-semibold" data-testid="two-factor-title">
              {step.kind === "setup" ? (usingEmail ? "Confirm your email" : "Scan the QR code") : "Enter your code"}
            </h2>
            {usingEmail ? (
              <p className="mt-1 text-sm text-muted-foreground">
                We sent a 6-digit code to <span className="font-medium text-foreground">{emailHint}</span>. It expires in 5 minutes.
              </p>
            ) : step.kind === "verify" ? (
              <p className="mt-1 text-sm text-muted-foreground">Open your authenticator app and enter the 6-digit code for NEXA.</p>
            ) : (
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Open Microsoft or Google Authenticator and add an account.</li>
                <li>Scan this QR code, then enter the 6-digit code it shows.</li>
              </ol>
            )}
          </div>

          {step.kind === "setup" && method === "TOTP" && setupInfo?.qrDataUrl ? (
            <div className="flex flex-col items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setupInfo.qrDataUrl} alt="QR code for your authenticator app" width={180} height={180} className="rounded-md border bg-white p-1" />
              <p className="text-center text-xs text-muted-foreground">
                Can&apos;t scan? Enter this key manually:
                <br />
                <span className="select-all font-mono text-foreground">{setupInfo.secret}</span>
              </p>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="otp">6-digit code</Label>
            <Input
              id="otp"
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="123456"
              autoFocus
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="text-center text-lg tracking-[0.5em]"
            />
          </div>

          {error ? (
            <p role="alert" data-testid="two-factor-error" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}

          <Button type="submit" className="w-full" disabled={pending || done || code.length !== 6}>
            {pending || done ? "Checking…" : step.kind === "setup" ? "Turn on and sign in" : "Verify and sign in"}
          </Button>
          {step.kind === "verify" && step.method === "EMAIL" ? (
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={resend}>
              Resend code
            </Button>
          ) : null}
        </form>
      )}

      {step.kind === "setup" && !showCodeInput && error ? (
        <p role="alert" data-testid="two-factor-error" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <button type="button" onClick={onCancel} className="self-center text-xs text-muted-foreground transition-colors hover:text-foreground">
        Back to sign in
      </button>
    </div>
  )
}
