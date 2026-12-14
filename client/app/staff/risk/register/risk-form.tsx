"use client"

import { useActionState, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { formatEnumLabel } from "@/lib/api/employee-utils"
import { RISK_CATEGORIES, RISK_STATUSES } from "@/lib/risk-constants"
import { createRisk, type RiskFormState } from "@/lib/api/risk-actions"

const SCALE = [1, 2, 3, 4, 5]

export function RiskForm({ departments }: { departments: { id: string; name: string }[] }) {
  const [state, formAction, pending] = useActionState<RiskFormState | undefined, FormData>(createRisk, undefined)
  const [open, setOpen] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset()
      setOpen(false)
    }
  }, [state?.success])

  if (!open) {
    return (
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        Log a risk
      </Button>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Log a risk</CardTitle>
        <CardDescription>Rating is likelihood × impact (1 to 25). 15 or more is High, 8 or more is Medium.</CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} action={formAction} className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <Label htmlFor="title">Risk</Label>
            <Input id="title" name="title" placeholder="e.g. Loss of key IT staff to competitors" required minLength={3} />
          </div>
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" name="description" rows={2} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="category">Category</Label>
            <Select id="category" name="category" defaultValue="OTHER">
              {RISK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {formatEnumLabel(c)}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="departmentId">Department</Label>
            <Select id="departmentId" name="departmentId" defaultValue="">
              <option value="">Bank-wide</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="likelihood">Likelihood (1 rare – 5 almost certain)</Label>
            <Select id="likelihood" name="likelihood" defaultValue="3">
              {SCALE.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="impact">Impact (1 minor – 5 severe)</Label>
            <Select id="impact" name="impact" defaultValue="3">
              {SCALE.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ownerId">Owner (staff ID)</Label>
            <Input id="ownerId" name="ownerId" placeholder="e.g. EMP-0123" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dueDate">Review by</Label>
            <Input id="dueDate" name="dueDate" type="date" />
          </div>
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <Label htmlFor="mitigation">Mitigation</Label>
            <Textarea id="mitigation" name="mitigation" rows={2} placeholder="What is being done to reduce it?" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="status">Status</Label>
            <Select id="status" name="status" defaultValue="OPEN">
              {RISK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {formatEnumLabel(s)}
                </option>
              ))}
            </Select>
          </div>
          {state?.error ? (
            <p role="alert" className="text-sm text-destructive md:col-span-2">
              {state.error}
            </p>
          ) : null}
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving…" : "Save risk"}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
