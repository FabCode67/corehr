"use client"

import {
  Building2,
  CalendarDays,
  CalendarCheck,
  ClipboardCheck,
  FileText,
  GraduationCap,
  BarChart3,
  Crown,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  LayoutDashboard,
  LogOut,
  Scale,
  Target,
  User,
  Users,
  UserCircle,
} from "lucide-react"

import { PortalShell, type PortalNavItem } from "@/components/portal/portal-shell"
import { canUseRole } from "@/lib/portal-access"
import type { SessionUser } from "@/lib/session"

import { logout } from "../login/actions"

const STAFF_NAV: PortalNavItem[] = [
  { label: "Dashboard", href: "/staff", icon: LayoutDashboard },
  {
    label: "My Profile",
    href: "/staff/profile",
    icon: User,
    children: [
      { label: "Employment Details", href: "/staff/profile", icon: User },
      { label: "Professional Profile", href: "/staff/professional-profile", icon: UserCircle },
      { label: "Family & Dependents", href: "/staff/family", icon: Users },
      { label: "My Onboarding", href: "/staff/onboarding", icon: ClipboardCheck },
    ],
  },
  { label: "Leave", href: "/staff/leave", icon: CalendarDays },
  // Shown to everyone, not just managers: the session carries no live
  // "is a manager / Head of Department" flag, and the pages render a clean
  // empty state when there is nothing to show.
  {
    label: "My Team",
    href: "/staff/department-dashboard",
    icon: Building2,
    children: [
      { label: "Department Dashboard", href: "/staff/department-dashboard", icon: Building2 },
      { label: "Team Approvals", href: "/staff/leave/approvals", icon: CalendarCheck },
    ],
  },
  {
    label: "Performance & Learning",
    href: "/staff/performance",
    icon: Target,
    children: [
      { label: "Performance", href: "/staff/performance", icon: Target },
      { label: "Learning", href: "/staff/learning", icon: GraduationCap },
    ],
  },
  {
    label: "Requests & Cases",
    href: "/staff/forms",
    icon: FileText,
    children: [
      { label: "Forms & Requests", href: "/staff/forms", icon: FileText },
      // Relevant once HR starts your exit process, or if you are a named
      // clearance reviewer; the page handles the empty state.
      { label: "Exit Clearance", href: "/staff/exit-clearance", icon: LogOut },
      { label: "Employee Relations", href: "/staff/employee-relations", icon: Scale },
    ],
  },
]

const COO_NAV: PortalNavItem = { label: "COO Dashboard", href: "/staff/coo", icon: BarChart3 }

const PEOPLE_NAV: PortalNavItem = {
  label: "People Admin",
  href: "/staff/people",
  icon: UserCog,
  children: [
    { label: "Directory & Roles", href: "/staff/people", icon: UserCog },
    { label: "Verification Queue", href: "/staff/people/verification", icon: ShieldCheck },
    { label: "Role Audit Log", href: "/staff/people/audit", icon: ClipboardCheck },
  ],
}

const COMPLIANCE_NAV: PortalNavItem = { label: "Compliance", href: "/staff/compliance", icon: ShieldCheck }

const RISK_NAV: PortalNavItem = {
  label: "Risk Management",
  href: "/staff/risk",
  icon: ShieldAlert,
  children: [
    { label: "Risk Dashboard", href: "/staff/risk", icon: ShieldAlert },
    { label: "Risk Register", href: "/staff/risk/register", icon: ClipboardCheck },
  ],
}

const MD_NAV: PortalNavItem = { label: "MD Dashboard", href: "/staff/md", icon: Crown }

export function StaffShell({
  user,
  children,
}: {
  user: SessionUser
  children: React.ReactNode
}) {
  const executive = user.isDirector ? [MD_NAV, COO_NAV] : user.isDeputyDirector ? [COO_NAV] : []
  const roleNav = [
    ...(canUseRole(user, "PROFILE_MANAGER") ? [PEOPLE_NAV] : []),
    ...(user.roles?.includes("COMPLIANCE_MANAGER") ? [COMPLIANCE_NAV] : []),
    ...(user.roles?.includes("RISK_MANAGER") ? [RISK_NAV] : []),
  ]
  const nav = [STAFF_NAV[0], ...executive, ...roleNav, ...STAFF_NAV.slice(1)]

  return (
    <PortalShell user={user} portalLabel="Staff Portal" nav={nav} logoutAction={logout}>
      {children}
    </PortalShell>
  )
}
