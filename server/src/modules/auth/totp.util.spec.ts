import { base32Decode, base32Encode, decryptSecret, encryptSecret, generateTotpSecret, hashCode, otpauthUri, totpAt, verifyTotp } from "./totp.util"

// RFC 6238 test secret: ASCII "12345678901234567890"
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"))

describe("totp.util", () => {
  it("matches the RFC 6238 test vectors (last 6 digits)", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")
    expect(totpAt(RFC_SECRET, 59_000)).toBe("287082")
    expect(totpAt(RFC_SECRET, 1_111_111_109_000)).toBe("081804")
    expect(totpAt(RFC_SECRET, 1_234_567_890_000)).toBe("005924")
    expect(totpAt(RFC_SECRET, 2_000_000_000_000)).toBe("279037")
  })

  it("round-trips base32", () => {
    const buf = Buffer.from("hello world, this is a test")
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true)
  })

  it("generates a 32-character secret", () => {
    expect(generateTotpSecret()).toMatch(/^[A-Z2-7]{32}$/)
  })

  it("accepts the current code and one step of clock drift, returning the step", () => {
    const now = 1_234_567_890_000
    const step = Math.floor(now / 30_000)
    expect(verifyTotp(RFC_SECRET, "005924", now)).toBe(step)
    expect(verifyTotp(RFC_SECRET, "005924", now + 30_000)).toBe(step) // phone clock 30s behind
    expect(verifyTotp(RFC_SECRET, "005924", now - 30_000)).toBe(step) // phone clock 30s ahead
  })

  it("rejects old codes, wrong codes and malformed input", () => {
    const now = 1_234_567_890_000
    expect(verifyTotp(RFC_SECRET, "005924", now + 5 * 30_000)).toBeNull()
    expect(verifyTotp(RFC_SECRET, "000000", now)).toBeNull()
    expect(verifyTotp(RFC_SECRET, "12345", now)).toBeNull()
    expect(verifyTotp(RFC_SECRET, "abcdef", now)).toBeNull()
  })

  it("builds an otpauth URI authenticator apps understand", () => {
    const uri = otpauthUri("ann@x.com", "ABC234")
    expect(uri).toContain("otpauth://totp/")
    expect(uri).toContain("secret=ABC234")
    expect(uri).toContain("issuer=NEXA%20by%20NCBA")
  })

  it("encrypts secrets so they differ each time and decrypt back", () => {
    const a = encryptSecret("SECRETVALUE")
    const b = encryptSecret("SECRETVALUE")
    expect(a).not.toContain("SECRETVALUE")
    expect(a).not.toBe(b)
    expect(decryptSecret(a)).toBe("SECRETVALUE")
  })

  it("refuses a tampered ciphertext", () => {
    const [iv, tag, enc] = encryptSecret("SECRETVALUE").split(".")
    const flipped = Buffer.from(enc, "base64")
    flipped[0] ^= 1
    expect(() => decryptSecret([iv, tag, flipped.toString("base64")].join("."))).toThrow()
  })

  it("hashes codes deterministically", () => {
    expect(hashCode("123456")).toBe(hashCode("123456"))
    expect(hashCode("123456")).not.toBe(hashCode("123457"))
  })
})
