// @vitest-environment node
import { expect, it } from "vitest";
import page from "../index.html?raw";
import icon from "../public/apple-touch-icon.png?inline";
import picture from "../public/preview.png?inline";

const tags = new Map(
  [...page.matchAll(/property="(og:[^"]+)"\s+content="([^"]*)"/g)].map(
    ([, name = "", content = ""]) => [name, content],
  ),
);

/** An inlined PNG file, with its width and height. */
function readPicture(address: string) {
  const file = Uint8Array.from(atob(address.split(",")[1] ?? ""), (letter) =>
    letter.charCodeAt(0),
  );
  const numbers = new DataView(file.buffer);
  return {
    size: file.length,
    width: numbers.getUint32(16),
    height: numbers.getUint32(20),
  };
}

it("shows a card for a shared link", () => {
  expect(tags.get("og:title")).toContain("Bedamu");
  expect(tags.get("og:description")).toContain("who pays whom");
});

it("points to a picture that exists, with the right size", () => {
  expect(tags.get("og:image")).toMatch(/^https:\/\/[^/]+\/preview\.png$/);
  const { size, width, height } = readPicture(picture);
  expect(String(width)).toBe(tags.get("og:image:width"));
  expect(String(height)).toBe(tags.get("og:image:height"));
  // Chat apps may leave out a large picture.
  expect(size).toBeLessThan(300_000);
});

it("has an icon for the home screen of a phone, which opens the same browser", () => {
  expect(page).toContain('rel="apple-touch-icon" href="/apple-touch-icon.png"');
  expect(readPicture(icon)).toMatchObject({ width: 180, height: 180 });
  expect(page).not.toContain('rel="manifest"');
});

it("does not send people to another address than the link", () => {
  expect(tags.has("og:url")).toBe(false);
  expect(page).not.toContain('rel="canonical"');
});
