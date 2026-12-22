"use client"

import { ErrorRecovery } from "@/components/error-recovery"

/**
 * App-wide error page. Catches errors that the portal-level boundaries
 * (app/admin/error.tsx etc.) can't: those only cover pages *inside* a
 * layout, so an error in app/admin/layout.tsx, app/staff/layout.tsx or the
 * portal shell itself used to fall through to Next.js's bare default screen.
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorRecovery error={error} onRetry={reset} />
}
