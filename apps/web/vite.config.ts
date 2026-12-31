import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

/** The headers that Cloudflare sends, so that the browser test runs under the same rules. */
const headers = Object.fromEntries(
  readFileSync(new URL("public/_headers", import.meta.url), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("  "))
    .map((line) => line.trim().split(/: (.*)/)),
) as Record<string, string>;

export default defineConfig(({ mode }) => {
  if (mode === "development") {
    const env = loadEnv(mode, import.meta.dirname);
    if (!env.VITE_DATABASE_URL || !env.VITE_PUBLIC_KEY) {
      throw new Error(
        "Copy apps/web/.env.example to apps/web/.env.local and fill it in. See README.md.",
      );
    }
  }
  return { plugins: [react()], preview: { headers } };
});
