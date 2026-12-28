import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          include: ["{apps/api,packages/shared}/src/**/*.test.ts"],
        },
      },
      {
        extends: "./apps/web/vite.config.ts",
        test: {
          name: "web",
          root: "./apps/web",
          include: ["src/**/*.test.tsx"],
          environment: "happy-dom",
        },
      },
    ],
  },
});
