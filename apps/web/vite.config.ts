import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The headers that Cloudflare sends, so that the browser test runs under the same rules. */
const headers = Object.fromEntries(
  readFileSync(new URL("public/_headers", import.meta.url), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("  "))
    .map((line) => line.trim().split(/: (.*)/)),
) as Record<string, string>;

export default defineConfig({
  plugins: [react()],
  preview: { headers },
});
