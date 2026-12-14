import Link from "next/link"

import { EmployeeProfile } from "@/components/account/employee-profile"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { fetchFullProfile } from "@/lib/api/professional-profile"
import { getSession } from "@/lib/get-session"
import { canUseRole } from "@/lib/portal-access"

import { AboutSection } from "../../professional-profile/about-section"
import { CertificationsSection } from "../../professional-profile/certifications-section"
import { EducationSection } from "../../professional-profile/education-section"
import { ExperienceSection } from "../../professional-profile/experience-section"
import { SkillsSection } from "../../professional-profile/skills-section"
import { Restricted } from "../restricted"

export default async function PersonProfilePage({ params }: { params: Promise<{ employeeId: string }> }) {
  const session = await getSession()
  if (!session || !canUseRole(session, "PROFILE_MANAGER")) {
    return <Restricted title="Employee profile" text="This page is available to Profile Managers and HR administrators." />
  }
  const { employeeId } = await params
  const profile = await fetchFullProfile(employeeId, session.employeeId)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/staff/people" className="text-xs font-medium text-primary hover:underline">
          ← Back to directory
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-foreground">Employee profile</h1>
        <p className="text-sm text-muted-foreground">Read-only view. Use the Directory to give roles or manage the account.</p>
      </div>

      <EmployeeProfile employeeId={employeeId} showSecurity={false} />

      {!profile.ok ? (
        <Card className="border-dashed border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base">Can&apos;t load the professional profile</CardTitle>
            <CardDescription>{profile.error}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <AboutSection employeeId={employeeId} professionalSummary={profile.data.employee.professionalSummary} careerInterests={profile.data.employee.careerInterests} editable={false} />
          <ExperienceSection employeeId={employeeId} experience={profile.data.workExperience} editable={false} />
          <EducationSection employeeId={employeeId} actingEmployeeId={session.employeeId} education={profile.data.education} editable={false} />
          <CertificationsSection employeeId={employeeId} actingEmployeeId={session.employeeId} certifications={profile.data.certifications} editable={false} />
          <SkillsSection employeeId={employeeId} actingEmployeeId={session.employeeId} skills={profile.data.skills} editable={false} />
        </>
      )}
    </div>
  )
}
