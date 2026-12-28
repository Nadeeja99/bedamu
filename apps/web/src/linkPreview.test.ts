// @vitest-environment node
import { expect, it } from "vitest";
import page from "../index.html?raw";
import picture from "../public/preview.png?inline";

const tags = new Map(
  [...page.matchAll(/property="(og:[^"]+)"\s+content="([^"]*)"/g)].map(
    ([, name = "", content = ""]) => [name, content],
  ),
);

it("shows a card for a shared link", () => {
  expect(tags.get("og:title")).toContain("Bedamu");
  expect(tags.get("og:description")).toContain("who pays whom");
});

it("points to a picture that exists, with the right size", () => {
  expect(tags.get("og:image")).toMatch(/^https:\/\/[^/]+\/preview\.png$/);
  const file = Uint8Array.from(atob(picture.split(",")[1] ?? ""), (letter) =>
    letter.charCodeAt(0),
  );
  // Where a PNG file keeps its width and height.
  const numbers = new DataView(file.buffer);
  expect(String(numbers.getUint32(16))).toBe(tags.get("og:image:width"));
  expect(String(numbers.getUint32(20))).toBe(tags.get("og:image:height"));
  // Chat apps may leave out a large picture.
  expect(file.length).toBeLessThan(300_000);
});

it("does not send people to another address than the link", () => {
  expect(tags.has("og:url")).toBe(false);
  expect(page).not.toContain('rel="canonical"');
});
