import Image from "next/image"
import Link from "next/link"
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CalendarClock,
  ClipboardCheck,
  FileText,
  GraduationCap,
  LockKeyhole,
  Scale,
  ShieldCheck,
  UserCheck,
  Users,
  Workflow,
} from "lucide-react"

import { NexaLogo } from "@/components/brand/nexa-logo"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const metadata = {
  title: "NEXA by NCBA",
  description: "Human Capital Management, built for NCBA Bank Rwanda.",
}

const FEATURES = [
  {
    icon: Briefcase,
    title: "Recruitment",
    description: "From requisition and approval to job posting, shortlisting and hiring, in a few clicks.",
  },
  {
    icon: Users,
    title: "Employee Lifecycle",
    description: "Profiles, positions, contracts, onboarding and exit in one complete employment record.",
  },
  {
    icon: CalendarClock,
    title: "Leave & Attendance",
    description: "Leave requests, approvals, balances, annual plans and attendance, with live visibility.",
  },
  {
    icon: GraduationCap,
    title: "Learning & Development",
    description: "Course catalogue, assignments, mandatory training and compliance tracking.",
  },
  {
    icon: Scale,
    title: "Employee Relations",
    description: "Disciplinary cases and grievances handled in a controlled, confidential workflow.",
  },
  {
    icon: FileText,
    title: "Forms & Documents",
    description: "HR forms and documents filled, approved and stored online instead of on paper.",
  },
  {
    icon: BarChart3,
    title: "Analytics & Dashboards",
    description: "Live HR analytics and role-based dashboards for managers and executives.",
  },
  {
    icon: ShieldCheck,
    title: "Secure by Design",
    description: "Role-based access, full audit trail and secure file storage.",
  },
]

const STEPS = [
  { title: "Recruit", text: "Request, approve, advertise and hire." },
  { title: "Onboard", text: "Documents, tasks and a smooth start." },
  { title: "Manage", text: "Leave, attendance and records." },
  { title: "Develop", text: "Training, skills and performance insight." },
  { title: "Exit", text: "Clearance and exit documents." },
]

const PORTALS = [
  { icon: UserCheck, title: "Staff", text: "Your profile, leave, learning, forms and requests in one place." },
  { icon: ClipboardCheck, title: "Managers", text: "Raise requisitions, approve requests and see your department at a glance." },
  { icon: Workflow, title: "HR", text: "Run every HR process, automate approvals and keep records in order." },
  { icon: BarChart3, title: "Executives", text: "Dashboards on people, performance and hiring, without waiting for reports." },
]

function SectionDivider() {
  return <div aria-hidden="true" className="h-6 w-full sm:h-8" style={{ backgroundColor: "#061a3a" }} />
}

export default function LandingPage() {
  return (
    <div className="min-h-svh bg-background">
      <header className="flex h-16 items-center border-b border-border px-6">
        <NexaLogo variant="full" className="h-9" />
      </header>

      <section className="relative overflow-hidden bg-[#00295d]">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-95"
          style={{
            backgroundImage: "url(/background.svg)",
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#00295d]/70 via-[#00295d]/55 to-[#00295d]" />
        <div className="relative mx-auto flex max-w-5xl flex-col items-center gap-6 px-6 py-24 text-center">
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-[#7fdcff] backdrop-blur-sm">
            Smarter HR. Better People Experience.
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
            One platform for every HR process at NCBA Bank Rwanda
          </h1>
          <p className="max-w-2xl text-balance text-white/85">
            From the first requisition to the final exit clearance, NEXA brings recruitment, the employee
            lifecycle, leave, learning and reporting into one secure, auditable system, working alongside SAP.
          </p>
          <div className="flex flex-col items-center gap-3">
            <Link href="/login" className={cn(buttonVariants({ size: "lg" }), "bg-[#02c0f4] text-[#00213f] hover:bg-[#38cdf7]")}>
              Sign in
              <ArrowRight className="ml-1.5 size-4" />
            </Link>
            <Link href="/jobs" className="text-sm text-white/80 underline-offset-4 hover:text-white hover:underline">
              View open vacancies
            </Link>
          </div>
          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-white/80">
            {["Single source of truth", "Role-based access", "Full audit trail", "Self-service for every employee"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <LockKeyhole className="size-3.5 text-[#02c0f4]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <SectionDivider />

      <section className="mx-auto max-w-5xl px-6 py-16">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">The whole employee journey, in one place</h2>
          <p className="mt-2 text-sm text-muted-foreground">Every stage of an employee&apos;s time at the bank, connected.</p>
        </div>
        <ol className="grid grid-cols-1 gap-4 sm:grid-cols-5">
          {STEPS.map((step, i) => (
            <li key={step.title} className="relative rounded-xl border border-border p-4 text-center">
              <span className="mx-auto mb-2 flex size-8 items-center justify-center rounded-full bg-secondary/15 text-sm font-semibold text-secondary">
                {i + 1}
              </span>
              <h3 className="font-semibold text-foreground">{step.title}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-16">
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Everything HR needs, and more</h2>
          <p className="mt-2 text-sm text-muted-foreground">Built around NCBA Rwanda&apos;s own processes and approval chains.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature) => {
            const Icon = feature.icon
            return (
              <div key={feature.title} className="rounded-xl border border-border p-5 transition-shadow hover:shadow-md">
                <Icon className="mb-3 size-5 text-secondary" />
                <h3 className="mb-1 font-semibold text-foreground">{feature.title}</h3>
                <p className="text-sm text-muted-foreground">{feature.description}</p>
              </div>
            )
          })}
        </div>
      </section>

      <SectionDivider />

      <section className="mx-auto max-w-5xl px-6 py-16">
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Built for everyone who works with people</h2>
          <p className="mt-2 text-sm text-muted-foreground">One sign-in. You see the tools and information that match your role.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PORTALS.map((portal) => {
            const Icon = portal.icon
            return (
              <div key={portal.title} className="rounded-xl bg-muted/40 p-5">
                <Icon className="mb-3 size-5 text-secondary" />
                <h3 className="mb-1 font-semibold text-foreground">{portal.title}</h3>
                <p className="text-sm text-muted-foreground">{portal.text}</p>
              </div>
            )
          })}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-16">
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Built for how NCBA Rwanda actually works</h2>
          <p className="mt-2 text-sm text-muted-foreground">From head office to every branch counter — one system HR and staff can trust.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="group relative overflow-hidden rounded-2xl border border-border">
            <Image
              src="/ncba.jpg"
              alt="An NCBA Bank Rwanda branch"
              width={1000}
              height={664}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4">
              <p className="text-sm font-medium text-white">A branch you know</p>
            </div>
          </div>
          <div className="group relative overflow-hidden rounded-2xl border border-border">
            <Image
              src="/IMG_5753.jpg"
              alt="NCBA Bank Rwanda serving customers"
              width={2560}
              height={1578}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4">
              <p className="text-sm font-medium text-white">People behind every process</p>
            </div>
          </div>
        </div>
      </section>

      <SectionDivider />

      <footer className="flex flex-col items-center gap-2 border-t border-border px-6 py-6 text-center text-xs text-muted-foreground">
        <NexaLogo variant="full" className="h-8 opacity-90" />
        <span>© {new Date().getFullYear()} NCBA Bank Rwanda. Internal use only.</span>
      </footer>
    </div>
  )
}
