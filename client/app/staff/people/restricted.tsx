import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export function Restricted({ title, text }: { title: string; text: string }) {
  return (
    <Card className="max-w-xl border-dashed">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{text}</CardDescription>
      </CardHeader>
    </Card>
  )
}
