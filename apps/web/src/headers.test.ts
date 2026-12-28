// @vitest-environment node
import { expect, it } from "vitest";
import headers from "../public/_headers?raw";
import { DATABASE_URL } from "./config.ts";

const policy = new Map(
  /Content-Security-Policy: (.*)/
    .exec(headers)?.[1]
    ?.split("; ")
    .map((rule) => {
      const [name = "", ...sources] = rule.split(" ");
      return [name, sources.join(" ")];
    }),
);

it("runs only our own scripts", () => {
  expect(policy.get("default-src")).toBe("'none'");
  expect(policy.get("script-src")).toBe("'self'");
  expect(policy.get("base-uri")).toBe("'none'");
});

it("sends data only to our database", () => {
  expect(policy.get("connect-src")).toBe(DATABASE_URL);
  expect(policy.get("form-action")).toBe("'none'");
});
