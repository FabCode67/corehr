"use client"

import { Pencil } from "lucide-react"
import { useActionState, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { updateProfileSummary, type ActionState } from "@/lib/api/professional-profile-actions"

function Preview({ summary, interests }: { summary: string; interests: string }) {
  return (
    <div className="flex flex-col gap-5 text-sm">
      <div>
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Professional summary</p>
        {summary ? (
          <p className="whitespace-pre-line leading-relaxed text-foreground">{summary}</p>
        ) : (
          <p className="text-muted-foreground">No professional summary yet.</p>
        )}
      </div>
      <div>
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Career interests</p>
        {interests ? (
          <p className="whitespace-pre-line leading-relaxed text-foreground">{interests}</p>
        ) : (
          <p className="text-muted-foreground">No career interests yet.</p>
        )}
      </div>
    </div>
  )
}

export function AboutSection({
  employeeId,
  professionalSummary,
  careerInterests,
  editable,
}: {
  employeeId: string
  professionalSummary: string | null
  careerInterests: string | null
  editable: boolean
}) {
  const updateAction = updateProfileSummary.bind(null, employeeId)
  const [summary, setSummary] = useState(professionalSummary ?? "")
  const [interests, setInterests] = useState(careerInterests ?? "")
  const [editing, setEditing] = useState(false)

  // After a successful save, show the saved text as a preview straight away.
  const [state, formAction, pending] = useActionState<ActionState | undefined, FormData>(async (prev, formData) => {
    const result = await updateAction(prev, formData)
    if (result?.success) {
      setSummary(String(formData.get("professionalSummary") ?? ""))
      setInterests(String(formData.get("careerInterests") ?? ""))
      setEditing(false)
    }
    return result
  }, undefined)

  if (!editable) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">About</CardTitle>
        </CardHeader>
        <CardContent>
          <Preview summary={summary} interests={interests} />
        </CardContent>
      </Card>
    )
  }

  if (!editing) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="text-base">About</CardTitle>
            <CardDescription>This is how your summary appears on your profile.</CardDescription>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
            <Pencil className="mr-1.5 size-3.5" /> {summary || interests ? "Edit" : "Add"}
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Preview summary={summary} interests={interests} />
          {state?.success ? <p className="text-xs text-emerald-600">Saved.</p> : null}
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">About</CardTitle>
        <CardDescription>Edit your summary, then save to see the preview.</CardDescription>
      </CardHeader>
      <form action={formAction}>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="professionalSummary" className="text-xs text-muted-foreground">
              Professional summary
            </Label>
            <Textarea id="professionalSummary" name="professionalSummary" rows={4} defaultValue={summary} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="careerInterests" className="text-xs text-muted-foreground">
              Career interests
            </Label>
            <Textarea id="careerInterests" name="careerInterests" rows={2} defaultValue={interests} />
          </div>
          {state?.error ? <p className="text-xs text-destructive">{state.error}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </CardContent>
      </form>
    </Card>
  )
}
