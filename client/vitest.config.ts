import path from "node:path"

import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    env: { JWT_SECRET: "unit-test-secret-unit-test-secret-unit-test" },
  },
})
