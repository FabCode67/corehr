import { defineConfig } from "@playwright/test"

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000"

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  // Locally: start the API and `npm run dev`/`npm start` first, or set E2E_BASE_URL.
  // In CI the workflow starts both before running the tests.
})
