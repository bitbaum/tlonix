import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The guide on the install page (site/js/install-guide.js): what it says when
// the stick does not start a computer, and what it must not promise.
const read = (file: string) => readFileSync(new URL(`../site/${file}`, import.meta.url), "utf8");
const guide = read("js/install-guide.js");
const block = guide.slice(
  guide.indexOf("function notStarting"),
  guide.indexOf("function stepCard"),
);
const said = [...block.matchAll(/t\("((?:[^"\\]|\\.)*)"\)/g)].map((m) => m[1] ?? "");

describe("the install guide", () => {
  it("speaks of BitLocker before Secure Boot is changed, and of switching it on again", () => {
    expect(block).toContain("find your BitLocker recovery key");
    expect(block).toContain("Switch Secure Boot on again before you start Windows");
    expect(block.indexOf("BitLocker")).toBeLessThan(block.indexOf("switch Secure Boot off"));
    expect(guide).not.toContain("turn it back on anytime");
  });

  it("says that installing deletes Windows, and offers no choice the installer does not have", () => {
    expect(guide).toContain("deletes Windows with every file on it");
    expect(guide).not.toMatch(/Full or Light|Full \(modern PC\)/);
  });

  it.each(["de", "fr", "es", "pt-BR", "ru", "ja", "zh", "ko"])(
    "says what to do when it does not start in %s",
    (locale) => {
      const messages = read(`${locale}/messages.js`);
      const words = JSON.parse(
        messages.slice(messages.indexOf("{"), messages.lastIndexOf("}") + 1),
      );
      expect(said.length).toBeGreaterThan(8);
      for (const line of said.filter((s) => !/Virgil|on my laptop/.test(s))) {
        expect(words[line], line).toBeTruthy();
        expect(words[line], line).not.toBe(line);
      }
    },
  );
});
