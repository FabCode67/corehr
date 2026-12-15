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
    await expect(page.getByRole("alert")).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })
})

test.describe("signed-in user (seeded HR admin)", () => {
  const email = process.env.SEED_HR_HEAD_EMAIL ?? "mwanafunzifabrice@gmail.com"
  const password = process.env.SEED_HR_HEAD_PASSWORD ?? "Staff@123"

  test("first login goes to change-password, and /login is no longer reachable", async ({ page }) => {
    await page.goto("/login")
    await page.getByLabel("Work email").fill(email)
    await page.getByLabel("Password").fill(password)
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page).toHaveURL(/\/change-password/, { timeout: 20_000 })

    await page.goto("/login")
    await expect(page).toHaveURL(/\/change-password/)
    await page.goto("/")
    await expect(page).toHaveURL(/\/change-password/)
  })
})
