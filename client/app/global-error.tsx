"use client"

import "./globals.css"

import { ErrorRecovery } from "@/components/error-recovery"

/**
 * Last-resort error page — used when the root layout itself fails, or the
 * client router crashes (e.g. after a new deployment while a tab was open).
 * It replaces the whole document, so it renders its own <html>/<body>.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <ErrorRecovery error={error} />
      </body>
    </html>
  )
}
