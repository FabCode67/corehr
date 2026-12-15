import { expect, test } from "@playwright/test"

test.describe("signed-out visitor", () => {
  test("opening the site lands on the login page", async ({ page }) => {
    await page.goto("/")
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible()
  })

  for (const path of ["/staff", "/admin", "/staff/leave", "/admin/employees"]) {
    test(`${path} redirects to login`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveURL(/\/login\?next=/)
    })
  }

  test("public pages stay reachable", async ({ page }) => {
    await page.goto("/forgot-password")
    await expect(page).toHaveURL(/\/forgot-password/)
    await page.goto("/jobs")
    await expect(page).toHaveURL(/\/jobs/)
  })

  test("login form validates required fields", async ({ page }) => {
    await page.goto("/login")
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page).toHaveURL(/\/login/)
  })

  test("wrong credentials show an error and keep the user on login", async ({ page }) => {
    await page.goto("/login")
    await page.getByLabel("Work email").fill("nobody@example.com")
    await page.getByLabel("Password").fill("wrong-password")
    await page.getByRole("button", { name: "Sign in" }).click()
    const alert = page.getByTestId("login-error")
    await expect(alert).toBeVisible()
    // Must be a credentials error, not "could not reach the server" (API down).
    await expect(alert).not.toContainText(/could not reach|establish a session/i)
    await expect(page).toHaveURL(/\/login/)
  })
})

test.describe("password is correct (seeded HR admin)", () => {
  const email = process.env.SEED_HR_HEAD_EMAIL ?? "mwanafunzifabrice@gmail.com"
  const password = process.env.SEED_HR_HEAD_PASSWORD ?? "Staff@123"

  test("a correct password alone does not sign you in: the second step is required", async ({ page }) => {
    await page.goto("/login")
    await page.getByLabel("Work email").fill(email)
    await page.getByLabel("Password").fill(password)
    await page.getByRole("button", { name: "Sign in" }).click()

    // Either "Set up two-factor sign-in" (first time) or "Enter your code" (already set up).
    // Fail with the on-screen error text if the password itself was rejected.
    await Promise.race([
      page.getByTestId("two-factor-title").waitFor({ timeout: 20_000 }),
      page
        .getByTestId("login-error")
        .waitFor({ timeout: 20_000 })
        .then(async () => {
          throw new Error(`Login failed with message: "${await page.getByTestId("login-error").innerText()}"`)
        }),
    ])
    await expect(page.getByTestId("two-factor-title")).toHaveText(/Set up two-factor sign-in|Enter your code/)

    // No session exists yet, so protected pages still bounce to login.
    await page.goto("/admin")
    await expect(page).toHaveURL(/\/login\?next=/)
  })

  test("the setup step offers both methods", async ({ page }) => {
    await page.goto("/login")
    await page.getByLabel("Work email").fill(email)
    await page.getByLabel("Password").fill(password)
    await page.getByRole("button", { name: "Sign in" }).click()
    await page.getByTestId("two-factor-title").waitFor({ timeout: 20_000 })
    test.skip((await page.getByTestId("two-factor-title").innerText()) === "Enter your code", "This account already has two-factor set up.")
    await expect(page.getByRole("button", { name: /Email code/ })).toBeVisible()
    await expect(page.getByRole("button", { name: /Authenticator app/ })).toBeVisible()
  })
})
