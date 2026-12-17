import { NextRequest, NextResponse } from "next/server"

import { authHeader } from "@/lib/api/client"

/** Proxies to `GET /leave/analytics/export`, forwarding filters + format in
 *  the query string — API_URL is server-only, so a browser download link
 *  can't hit the API directly. Same pattern as app/api/employees/export/route.ts. */
export async function GET(request: NextRequest) {
  const apiBaseUrl = process.env.API_URL ?? "http://localhost:4000/api"
  const response = await fetch(`${apiBaseUrl}/leave/analytics/export${request.nextUrl.search}`, {
    cache: "no-store",
    headers: await authHeader(),
  })

  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    try {
      const body = (await response.json()) as { message?: string | string[] }
      if (body?.message) message = Array.isArray(body.message) ? body.message.join(", ") : body.message
    } catch {
      // Response wasn't JSON — fall back to the status text above.
    }
    return NextResponse.json({ message }, { status: response.status })
  }

  const requested = request.nextUrl.searchParams.get("format")
  const extension = requested === "csv" || requested === "pptx" ? requested : "xlsx"
  const fallbackType = {
    csv: "text/csv",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }[extension]
  const buffer = await response.arrayBuffer()
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": response.headers.get("content-type") ?? fallbackType,
      "Content-Disposition": response.headers.get("content-disposition") ?? `attachment; filename="leave-report.${extension}"`,
    },
  })
}
