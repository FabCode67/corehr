import { NextRequest, NextResponse } from "next/server"

import { decodeSession, SESSION_COOKIE } from "@/lib/session"

const STAFF_PREFIX = "/staff"
const ADMIN_PREFIX = "/admin"

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isStaffRoute = pathname.startsWith(STAFF_PREFIX)
  const isAdminRoute = pathname.startsWith(ADMIN_PREFIX)

  const session = await decodeSession(request.cookies.get(SESSION_COOKIE)?.value)

  // The site opens on the login page: "/" never shows the landing page.
  // Signed-out visitors go to /login; signed-in users go to their portal.
  // A signed-in user also never sees /login again.
  if (pathname === "/" || pathname === "/login") {
    if (!session) {
      return pathname === "/" ? NextResponse.redirect(new URL("/login", request.url)) : NextResponse.next()
    }
    const home = session.mustChangePassword ? "/change-password" : session.role === "admin" ? "/admin" : "/staff"
    return NextResponse.redirect(new URL(home, request.url))
  }

  if (!isStaffRoute && !isAdminRoute) {
    return NextResponse.next()
  }

  if (!session) {
    const loginUrl = new URL("/login", request.url)
    loginUrl.searchParams.set("next", pathname)
    return NextResponse.redirect(loginUrl)
  }

  // Staff cannot reach the admin portal. Admins are allowed into the staff
  // portal too, since every admin is also an employee with their own profile.
  if (isAdminRoute && session.role !== "admin") {
    return NextResponse.redirect(new URL("/staff", request.url))
  }

  // First Login Security — belt-and-braces alongside the redirect already
  // done at the end of app/login/actions.ts, in case an old tab still has
  // a pre-change-password session cookie and tries to deep-link in.
  if (session.mustChangePassword) {
    return NextResponse.redirect(new URL("/change-password", request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: ["/", "/login", "/staff/:path*", "/admin/:path*"],
}
