import { buildClientUrl, getClientBaseUrl } from "./client-url.util"

describe("client-url.util", () => {
  const saved = { ...process.env }
  afterEach(() => {
    process.env = { ...saved }
  })

  it("prefers CLIENT_APP_URL and strips a trailing slash", () => {
    process.env.CLIENT_APP_URL = "https://nexa.example.com/"
    expect(getClientBaseUrl()).toBe("https://nexa.example.com")
  })

  it("strips quotes accidentally saved in the env value", () => {
    process.env.CLIENT_APP_URL = '"http://localhost:3000"'
    expect(getClientBaseUrl()).toBe("http://localhost:3000")
  })

  it("falls back to the first CORS_ORIGIN entry", () => {
    delete process.env.CLIENT_APP_URL
    process.env.CORS_ORIGIN = "https://a.example.com, https://b.example.com"
    expect(getClientBaseUrl()).toBe("https://a.example.com")
  })

  it("falls back to localhost when nothing is set", () => {
    delete process.env.CLIENT_APP_URL
    delete process.env.CORS_ORIGIN
    expect(getClientBaseUrl()).toBe("http://localhost:3000")
  })

  it("builds URLs with or without a leading slash", () => {
    process.env.CLIENT_APP_URL = "https://nexa.example.com"
    expect(buildClientUrl("/reset-password?token=x")).toBe("https://nexa.example.com/reset-password?token=x")
    expect(buildClientUrl("login")).toBe("https://nexa.example.com/login")
  })
})
