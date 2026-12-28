import { defineConfig } from "@playwright/test";

const PORT = 4173;

/** The browser test. It needs a temporary database, see .github/workflows/check.yml. */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    // Already on GitHub's machines, so nothing has to be downloaded.
    channel: "chrome",
    timezoneId: "Asia/Colombo",
    locale: "en-US",
  },
  webServer: {
    // The same files and security headers that go online.
    command: `pnpm build && pnpm --filter @bedamu/web exec vite preview --port ${String(PORT)} --strictPort`,
    port: PORT,
  },
});
