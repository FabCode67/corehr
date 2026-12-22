"use client"

import { useEffect, useState } from "react"

/**
 * Errors that mean "this tab is running an older build than the server" —
 * typical right after a new Vercel deployment while a tab was open: the old
 * page asks for JavaScript chunks or Server Actions that no longer exist.
 * A full reload loads the new build and fixes it.
 */
const STALE_BUILD_PATTERNS = [
  /ChunkLoadError/i,
  /Loading (CSS )?chunk [\w-]+ failed/i,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /Failed to find Server Action/i,
  /Server Action .* was not found/i,
  /error loading dynamically imported module/i,
]

const RELOAD_KEY = "nexa:auto-reloaded-at"
/** Don't auto-reload again within this window — avoids a reload loop if the
 *  error isn't actually fixed by reloading. */
const RELOAD_COOLDOWN_MS = 60_000

export function isStaleBuildError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "")
  return STALE_BUILD_PATTERNS.some((p) => p.test(text))
}

function shouldAutoReload(error: unknown): boolean {
  if (typeof window === "undefined" || !isStaleBuildError(error)) return false
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0
    return Date.now() - last >= RELOAD_COOLDOWN_MS
  } catch {
    return true
  }
}

/** Reloads the page once (per minute) when the error is a stale-build one.
 *  Returns true while a reload is under way. */
export function useAutoReloadOnStaleBuild(error: unknown): boolean {
  // Decided once when the error screen appears.
  const [reloading] = useState(() => shouldAutoReload(error))
  useEffect(() => {
    if (!reloading) return
    try {
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
    } catch {
      /* storage unavailable */
    }
    window.location.reload()
  }, [reloading])
  return reloading
}

/**
 * The body of the app-wide error pages (app/error.tsx, app/global-error.tsx):
 * NEXA-styled, a reference code to find the cause in the Vercel logs, and a
 * one-time automatic reload when a new deployment is the cause.
 */
export function ErrorRecovery({ error, onRetry }: { error: Error & { digest?: string }; onRetry?: () => void }) {
  const reloading = useAutoReloadOnStaleBuild(error)

  useEffect(() => {
    // Shows up in the browser console (F12) — useful to send to support.
    console.error("NEXA page error", error)
  }, [error])

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-6">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div aria-hidden="true" className="h-2 w-full bg-primary" />
        <div className="flex flex-col gap-4 p-6">
          <div>
            <h1 className="text-lg font-semibold text-foreground">{reloading ? "Updating NEXA…" : "This page couldn’t load"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {reloading
                ? "A newer version of NEXA was just released. Reloading to pick it up."
                : "Something went wrong while opening this page. Reloading usually fixes it. If it keeps happening, send the reference below to support."}
            </p>
          </div>
          {!reloading && error.digest ? (
            <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
          ) : null}
          {!reloading && process.env.NODE_ENV !== "production" && error.message ? (
            <p className="text-xs break-words text-destructive">{error.message}</p>
          ) : null}
          {!reloading ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"
              >
                Reload
              </button>
              {onRetry ? (
                <button type="button" onClick={onRetry} className="h-9 rounded-lg border border-border px-4 text-sm font-medium text-foreground hover:bg-muted">
                  Try again
                </button>
              ) : null}
              <a href="/" className="inline-flex h-9 items-center rounded-lg border border-border px-4 text-sm font-medium text-foreground hover:bg-muted">
                Go to my dashboard
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
