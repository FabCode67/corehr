"use client"

import Link from "next/link"
import { useActionState, useEffect, useState } from "react"

import { NexaLogo } from "@/components/brand/nexa-logo"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { login, type LoginState } from "./actions"
import { TwoFactorPanel } from "./two-factor-panel"

const initialState: LoginState = {}

/** Set NEXT_PUBLIC_AUTH_MODE=ldap (same value as the API's AUTH_MODE) to
 *  sign in with Windows / Active Directory credentials. */
const AD_MODE = process.env.NEXT_PUBLIC_AUTH_MODE === "ldap"

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(login, initialState)
  const [idle, setIdle] = useState(false)
  // Set when the user chooses "Back to sign in" from the second step.
  const [cancelledFor, setCancelledFor] = useState<unknown>(null)
  const twoFactor = state?.twoFactor && cancelledFor !== state ? state.twoFactor : null
  useEffect(() => {
    setIdle(new URLSearchParams(window.location.search).get("reason") === "idle")
  }, [])

  // A full navigation (not router.push) on purpose: by now the Set-Cookie
  // from the login action's response has actually landed in the browser,
  // so this request to /staff or /admin carries the session cookie like
  // any normal request and middleware.ts sees it — see the comment in
  // login/actions.ts on why that cookie isn't reliable yet if we instead
  // called redirect() straight from the Server Action.
  useEffect(() => {
    if (state?.redirectTo) {
      window.location.href = state.redirectTo
    }
  }, [state?.redirectTo])

  return (
    <div
      className="flex min-h-svh items-center justify-center bg-muted/40 p-6"
      style={{
        backgroundImage: "url(/background.svg)",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      <Card className="w-full max-w-sm gap-0 overflow-hidden py-0">
        <div aria-hidden="true" className="h-2 w-full bg-primary" />
        <div className="flex flex-col gap-6 py-6">
          <CardHeader>
            <div className="mb-3">
              <NexaLogo variant="wordmark" className="h-12" />
            </div>
            {twoFactor ? null : (
              <>
                <CardTitle className="text-xl">Sign in</CardTitle>
                <CardDescription>
                  {AD_MODE ? "Use your Windows (NCBA network) username and password." : "Access your Staff or Admin HR portal."}
                </CardDescription>
              </>
            )}
          </CardHeader>

          {twoFactor ? (
            <TwoFactorPanel step={twoFactor} onCancel={() => setCancelledFor(state)} />
          ) : null}

          <form action={formAction} className={twoFactor ? "hidden" : undefined}>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">{AD_MODE ? "Username or work email" : "Work email"}</Label>
                <Input
                  id="email"
                  name="email"
                  type={AD_MODE ? "text" : "email"}
                  placeholder={AD_MODE ? "jdoe or you@ncbarwanda.com" : "you@ncbarwanda.com"}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
                <Link href="/forgot-password" className="self-end text-xs text-primary hover:underline">
                  {AD_MODE ? "Forgot your Windows password?" : "Forgot password?"}
                </Link>
              </div>

              {idle && !state?.error ? (
                <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                  You were signed out after an hour of inactivity. Please sign in again.
                </p>
              ) : null}

              {state?.error ? (
                <p role="alert" data-testid="login-error" className="text-sm text-destructive">
                  {state.error}
                </p>
              ) : null}
            </CardContent>

            <CardFooter className="flex flex-col gap-3 pt-4">
              <Button type="submit" className="w-full" disabled={pending || Boolean(state?.redirectTo)}>
                {pending || state?.redirectTo ? "Signing in…" : "Sign in"}
              </Button>
            </CardFooter>
          </form>
        </div>
      </Card>
    </div>
  )
}
