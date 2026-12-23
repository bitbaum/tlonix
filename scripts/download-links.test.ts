import { describe, expect, it } from "vitest";
import { downloadLinks } from "./download-links.mjs";

describe("one-file download links", () => {
  const links = downloadLinks(".");

  it("exist on the site and in docs/install.md", () => {
    expect(links.length).toBeGreaterThan(0);
    expect(links.some((l) => l.file.endsWith("docs/install.md"))).toBe(true);
  });

  it("all name the same image, so no page points at an old version", () => {
    expect([...new Set(links.map((l) => l.url))]).toHaveLength(1);
  });

  it("name an image of the tag they sit under", () => {
    for (const l of links) expect(l.url).toContain(`/${l.tag}/tlonix-`);
  });
});
