import { apiFetch } from "./client"

/** A finished sign-in: a signed JWT carrying the SessionUser claims (see
 *  server/src/modules/auth/auth.service.ts); lib/session.ts's decodeSession()
 *  verifies and decodes it. */
export interface SessionResponse {
  accessToken: string
}

/** Password was right, but a second factor is needed before a session exists. */
export interface TwoFactorRequiredResponse {
  twoFactorRequired: true
  method: "EMAIL" | "TOTP"
  challengeToken: string
  emailHint: string
}

/** Password was right, but the user has not set up two-factor yet. */
export interface TwoFactorSetupRequiredResponse {
  twoFactorSetupRequired: true
  setupToken: string
}

export type LoginResponse = SessionResponse | TwoFactorRequiredResponse | TwoFactorSetupRequiredResponse

export interface TwoFactorSetupStartResponse {
  method: "EMAIL" | "TOTP"
  emailHint?: string
  secret?: string
  qrDataUrl?: string
}

/** Only ever called from Server Actions (see app/login/actions.ts) — like
 *  the rest of lib/api, this talks to the internal NestJS API URL and must
 *  never be imported into a Client Component. No Authorization header is
 *  sent (there's no session cookie yet) — the API's @Public() login route
 *  doesn't require one. */
export function loginRequest(email: string, password: string) {
  return apiFetch<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  })
}

export function twoFactorVerifyRequest(challengeToken: string, code: string) {
  return apiFetch<SessionResponse>("/auth/2fa/verify", { method: "POST", body: JSON.stringify({ challengeToken, code }) })
}

export function twoFactorResendRequest(challengeToken: string) {
  return apiFetch<{ success: boolean; emailHint: string }>("/auth/2fa/resend", { method: "POST", body: JSON.stringify({ challengeToken }) })
}

export function twoFactorSetupStartRequest(setupToken: string, method: "EMAIL" | "TOTP") {
  return apiFetch<TwoFactorSetupStartResponse>("/auth/2fa/setup/start", { method: "POST", body: JSON.stringify({ setupToken, method }) })
}

export function twoFactorSetupConfirmRequest(setupToken: string, method: "EMAIL" | "TOTP", code: string) {
  return apiFetch<SessionResponse>("/auth/2fa/setup/confirm", { method: "POST", body: JSON.stringify({ setupToken, method, code }) })
}

/** Fresh token for the CURRENT session (needs the session cookie). Used after changing the temporary password. */
export function refreshSessionRequest() {
  return apiFetch<SessionResponse>("/auth/refresh-session", { method: "POST" })
}

export function changePasswordRequest(employeeId: string, currentPassword: string, newPassword: string) {
  return apiFetch<{ success: boolean }>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ employeeId, currentPassword, newPassword }),
  })
}

export function acceptTermsRequest(employeeId: string) {
  return apiFetch<{ success: boolean }>("/auth/accept-terms", {
    method: "POST",
    body: JSON.stringify({ employeeId }),
  })
}

export function forgotPasswordRequest(email: string) {
  return apiFetch<{ success: boolean }>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  })
}

export function resetPasswordRequest(token: string, newPassword: string) {
  return apiFetch<{ success: boolean }>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, newPassword }),
  })
}
