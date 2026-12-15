import { SignJWT } from "jose"

export const TEST_SECRET = "unit-test-secret-unit-test-secret-unit-test"

export async function makeToken(
  claims: Record<string, unknown> = {},
  opts: { secret?: string; expiresIn?: string | number } = {}
) {
  return new SignJWT({ id: "E1", employeeId: "E1", name: "Test User", email: "t@x.com", role: "staff", mustChangePassword: false, ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? "1h")
    .sign(new TextEncoder().encode(opts.secret ?? TEST_SECRET))
}
