"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import {
  loginRequest,
  twoFactorResendRequest,
  twoFactorSetupConfirmRequest,
  twoFactorSetupStartRequest,
  twoFactorVerifyRequest,
  type TwoFactorSetupStartResponse,
} from "@/lib/api/auth"
import { ApiError } from "@/lib/api/client"
import { decodeSession, SESSION_COOKIE } from "@/lib/session"

export type TwoFactorStep =
  | { kind: "verify"; method: "EMAIL" | "TOTP"; challengeToken: string; emailHint: string }
  | { kind: "setup"; setupToken: string }

export interface LoginState {
  error?: string
  /** Set when the password was right but a second factor is still needed. */
  twoFactor?: TwoFactorStep
  /** Set on success instead of calling redirect() directly here — see the
   *  comment above the final return below for why. */
  redirectTo?: string
}

export async function login(
  _prevState: LoginState | undefined,
  formData: FormData
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase()
  const password = String(formData.get("password") ?? "")

  if (!email || !password) {
    return {
      error: process.env.NEXT_PUBLIC_AUTH_MODE === "ldap" ? "Username and password are required." : "Email and password are required.",
    }
  }

  let response: Awaited<ReturnType<typeof loginRequest>>
  try {
    response = await loginRequest(email, password)
  } catch (error) {
    return { error: errorMessage(error) }
  }

  if ("twoFactorRequired" in response) {
    return { twoFactor: { kind: "verify", method: response.method, challengeToken: response.challengeToken, emailHint: response.emailHint } }
  }
  if ("twoFactorSetupRequired" in response) {
    return { twoFactor: { kind: "setup", setupToken: response.setupToken } }
  }
  return establishSession(response.accessToken)
}

const errorMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : "Could not reach the server. Please try again."

/**
 * Turns the API's signed token into the session cookie and says where to go next.
 * The cookie IS the token the API just signed — see lib/session.ts's doc comment.
 * Verify it here (rather than trusting it blindly) so a misconfigured JWT_SECRET
 * between the two apps fails loudly at login instead of silently producing
 * sessions middleware.ts can never decode.
 */
async function establishSession(accessToken: string): Promise<LoginState> {
  const sessionUser = await decodeSession(accessToken)
  if (!sessionUser) {
    return { error: "Could not establish a session. Please contact support if this keeps happening." }
  }

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8, // 8 hours — matches the token's own expiry (see server/src/modules/auth/jwt.constants.ts)
  })

  // Deliberately NOT calling redirect() here. redirect() from a Server
  // Action resolves the destination server-side in the same turnaround as
  // this response — including rerunning middleware.ts — and middleware
  // doesn't reliably see the Set-Cookie above yet. Returning the target and
  // letting the client navigate (see login/page.tsx) means the cookie has
  // actually landed in the browser before /staff or /admin is requested.
  //
  // First Login Security: a temporary password sends the employee straight
  // to the forced change-password/terms page instead of their portal.
  return {
    redirectTo: sessionUser.mustChangePassword ? "/change-password" : sessionUser.role === "admin" ? "/admin" : "/staff",
  }
}

export interface StepResult {
  error?: string
  redirectTo?: string
  emailHint?: string
  setup?: TwoFactorSetupStartResponse
}

/** Step 2 of sign-in: the 6-digit code from the email or authenticator app. */
export async function verifyTwoFactor(challengeToken: string, code: string): Promise<StepResult> {
  try {
    const { accessToken } = await twoFactorVerifyRequest(challengeToken, code.trim())
    return await establishSession(accessToken)
  } catch (error) {
    return { error: errorMessage(error) }
  }
}

export async function resendTwoFactorCode(challengeToken: string): Promise<StepResult> {
  try {
    const { emailHint } = await twoFactorResendRequest(challengeToken)
    return { emailHint }
  } catch (error) {
    return { error: errorMessage(error) }
  }
}

/** First sign-in with two-factor: pick a method (this sends the email code, or returns the QR code). */
export async function startTwoFactorSetup(setupToken: string, method: "EMAIL" | "TOTP"): Promise<StepResult> {
  try {
    return { setup: await twoFactorSetupStartRequest(setupToken, method) }
  } catch (error) {
    return { error: errorMessage(error) }
  }
}

export async function confirmTwoFactorSetup(setupToken: string, method: "EMAIL" | "TOTP", code: string): Promise<StepResult> {
  try {
    const { accessToken } = await twoFactorSetupConfirmRequest(setupToken, method, code.trim())
    return await establishSession(accessToken)
  } catch (error) {
    return { error: errorMessage(error) }
  }
}

export async function logout() {
  "use server"

  const cookieStore = await cookies()
  cookieStore.delete(SESSION_COOKIE)
  redirect("/login")
}

/** Signs the user out after an hour of inactivity (see components/portal/idle-logout.tsx). */
export async function idleLogout() {
  const cookieStore = await cookies()
  cookieStore.delete(SESSION_COOKIE)
  redirect("/login?reason=idle")
}
