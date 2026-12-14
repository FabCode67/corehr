import { cn } from "@/lib/utils"

/**
 * The NEXA by NCBA logo. Each variant ships as a dark version (navy, for light
 * surfaces) and a white version (for dark surfaces); the right one is picked
 * automatically from the active theme. Pass `tone="onDark"` for a surface that
 * is always dark (e.g. the landing hero) to force the white version.
 *
 *  - mark      : the N symbol only (sidebars, favicons, small spaces)
 *  - wordmark  : symbol + NEXA + tagline
 *  - full      : wordmark + "by NCBA" (landing, sign-in)
 */
type Variant = "mark" | "wordmark" | "full"

const FILES: Record<Variant, string> = {
  mark: "/nexa-mark",
  wordmark: "/nexa-logo",
  full: "/nexa-logo-full",
}

const ALT = "NEXA by NCBA"

export function NexaLogo({
  variant = "wordmark",
  tone = "auto",
  className,
}: {
  variant?: Variant
  tone?: "auto" | "onDark" | "onLight"
  className?: string
}) {
  const base = FILES[variant]
  if (tone === "onDark") return <img src={`${base}-white.png`} alt={ALT} className={cn("w-auto", className)} />
  if (tone === "onLight") return <img src={`${base}.png`} alt={ALT} className={cn("w-auto", className)} />
  return (
    <>
      <img src={`${base}.png`} alt={ALT} className={cn("w-auto dark:hidden", className)} />
      <img src={`${base}-white.png`} alt={ALT} className={cn("hidden w-auto dark:block", className)} />
    </>
  )
}
