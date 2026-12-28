import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";

describe("health page", () => {
  it("returns 200", async () => {
    const response = await buildApp().inject("/health");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ app: "Bedamu", status: "ok" });
  });
});

describe("web app delivery", () => {
  let webRoot: string;

  beforeAll(() => {
    webRoot = mkdtempSync(join(tmpdir(), "bedamu-web-"));
    mkdirSync(join(webRoot, "assets"));
    writeFileSync(join(webRoot, "index.html"), "<title>Web app</title>");
    writeFileSync(join(webRoot, "assets/index-abc123.js"), "export {};");
  });

  afterAll(() => {
    rmSync(webRoot, { recursive: true });
  });

  it.each(["/", "/g", "/g/3f1c"])(
    "opens the web app at %s, never from an old copy",
    async (url) => {
      const response = await buildApp({ webRoot }).inject(url);

      expect(response.statusCode).toBe(200);
      expect(response.body).toContain("Web app");
      expect(response.headers["cache-control"]).toBe("public, max-age=0");
    },
  );

  it("lets browsers keep hashed files", async () => {
    const response = await buildApp({ webRoot }).inject(
      "/assets/index-abc123.js",
    );

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toContain("immutable");
  });

  it.each(["/api/v1/unknown", "/assets/missing.js", "/unknown"])(
    "returns 404 for %s",
    async (url) => {
      const response = await buildApp({ webRoot }).inject(url);

      expect(response.statusCode).toBe(404);
    },
  );
});
