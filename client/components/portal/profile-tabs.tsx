"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

const TABS = [
  { label: "Employment Details", href: "/staff/profile" },
  { label: "Professional Profile", href: "/staff/professional-profile" },
  { label: "Family & Dependents", href: "/staff/family" },
  { label: "My Onboarding", href: "/staff/onboarding" },
]

/** Tab bar shared by the pages under the "My Profile" menu group. */
export function ProfileTabs() {
  const pathname = usePathname()
  return (
    <nav aria-label="My Profile sections" className="flex gap-1 overflow-x-auto border-b border-border">
      {TABS.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(tab.href + "/")
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
              active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}
