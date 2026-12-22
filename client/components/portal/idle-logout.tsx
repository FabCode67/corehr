"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { idleLogout } from "@/app/login/actions"

/** Sign the user out after this much inactivity. */
const IDLE_LIMIT_MS = 60 * 60 * 1000
/** Show a "still there?" prompt this long before the limit. */
const WARN_BEFORE_MS = 2 * 60 * 1000
const STORAGE_KEY = "nexa:lastActivity"
const EVENTS = ["mousedown", "keydown", "scroll", "touchstart", "mousemove"] as const

function readLast(): number {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY))
    return Number.isFinite(v) && v > 0 ? v : Date.now()
  } catch {
    return Date.now()
  }
}

/**
 * Signs the user out after 1 hour with no mouse, keyboard, scroll or touch
 * activity. The last-activity time lives in localStorage so every open tab
 * shares it, and it is compared against the clock (not a countdown) so a
 * sleeping laptop or a reopened tab is still signed out on time.
 */
export function IdleLogout() {
  const [warning, setWarning] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const signingOut = useRef(false)
  const lastWrite = useRef(0)

  const touch = useCallback(() => {
    const now = Date.now()
    // Throttle writes; mousemove fires constantly.
    if (now - lastWrite.current < 5000) return
    lastWrite.current = now
    try {
      localStorage.setItem(STORAGE_KEY, String(now))
    } catch {
      /* storage unavailable — in-memory timer below still works */
    }
  }, [])

  const stay = useCallback(() => {
    lastWrite.current = 0
    touch()
    setWarning(false)
  }, [touch])

  useEffect(() => {
    lastWrite.current = 0
    touch()

    const onActivity = () => {
      // While the warning is showing only an explicit click on the button counts.
      if (!document.getElementById("nexa-idle-warning")) touch()
    }
    EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))

    const check = () => {
      if (signingOut.current) return
      const idle = Date.now() - readLast()
      if (idle >= IDLE_LIMIT_MS) {
        signingOut.current = true
        // If the server call fails (e.g. the app was redeployed meanwhile),
        // still end up on the sign-in page instead of an error screen.
        idleLogout().catch(() => {
          window.location.href = "/login?reason=idle"
        })
        return
      }
      const left = IDLE_LIMIT_MS - idle
      if (left <= WARN_BEFORE_MS) {
        setWarning(true)
        setSecondsLeft(Math.ceil(left / 1000))
      } else {
        setWarning(false)
      }
    }
    const timer = window.setInterval(check, 1000)
    document.addEventListener("visibilitychange", check)
    check()

    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, onActivity))
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", check)
    }
  }, [touch])

  if (!warning) return null
  const mm = Math.floor(secondsLeft / 60)
  const ss = String(secondsLeft % 60).padStart(2, "0")
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="alertdialog" aria-modal="true" id="nexa-idle-warning">
      <div className="w-full max-w-sm rounded-lg border bg-card p-6 shadow-lg">
        <h2 className="text-lg font-semibold">Still there?</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          For your security you will be signed out in {mm}:{ss} because of inactivity.
        </p>
        <div className="mt-5 flex justify-end">
          <Button onClick={stay}>Stay signed in</Button>
        </div>
      </div>
    </div>
  )
}
