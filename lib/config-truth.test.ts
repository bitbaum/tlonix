import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BYOK_VENDORS } from "@bitbaum/ai-kit/byok";
import { describe, expect, it } from "vitest";
import {
  AI_PROVIDERS,
  DEFAULT_MACHINE_PREFS,
  HARDWARE_PROFILES,
  SKY_LOOKS,
  TERMINALS,
  renderFlakeSnippet,
  renderProviderSnippet,
  type MachinePrefs,
} from "@/lib/profile";

/**
 * The website prints configuration for a person to copy. It once printed an
 * option the system does not have (`baseUrl`, where the option is `url`), and
 * whoever copied it got a build that failed. So every line the site can
 * print is held against the module itself: the option must be declared
 * there, and a quoted value must be one it lists.
 */
const MODULE = readFileSync(join(process.cwd(), "distro/modules/tlonix.nix"), "utf8");
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `a.b.c` is declared as `a.b.c = lib.mkOption`, or as `c = lib.mkOption` inside `b = {`. */
function declared(path: string[]): boolean {
  const dotted = new RegExp(`(^|\\s)${escape(path.join("."))} = lib\\.mkOption`, "m");
  if (dotted.test(MODULE)) return true;
  if (path.length < 2) return false;
  const leaf = new RegExp(`(^|\\s)${escape(path.at(-1) ?? "")} = lib\\.mkOption`, "m");
  const parent = new RegExp(`(^|\\s)(\\w+\\.)*${escape(path.at(-2) ?? "")} = \\{`, "m");
  return leaf.test(MODULE) && parent.test(MODULE);
}

/** Every `tlonix.x.y = value;` in a snippet, a `{ ... }` block opened out. */
function assignments(snippet: string): Array<{ path: string[]; value: string }> {
  const out: Array<{ path: string[]; value: string }> = [];
  let prefix: string[] = [];
  for (const raw of snippet.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const open = /^([\w.]+) = \{$/.exec(line);
    if (open) {
      prefix = (open[1] ?? "").split(".");
      continue;
    }
    if (line === "};") {
      prefix = [];
      continue;
    }
    const set = /^([\w.]+) = (.+);$/.exec(line);
    if (!set) throw new Error(`a line that is neither a setting nor a comment: ${line}`);
    out.push({ path: [...prefix, ...(set[1] ?? "").split(".")], value: set[2] ?? "" });
  }
  return out;
}

function holds(snippet: string) {
  for (const { path, value } of assignments(snippet)) {
    expect(path[0], path.join(".")).toBe("tlonix");
    expect(declared(path.slice(1)), `tlonix.nix declares no option ${path.join(".")}`).toBe(true);
    const quoted = /^"(.*)"$/.exec(value);
    // A word the module must list (a terminal, a look, a kind): an address or a model's name is free text.
    const word = quoted?.[1] ?? "";
    if (quoted && !/[/:<]/.test(word) && !["url", "model"].includes(path.at(-1) ?? "")) {
      expect(
        MODULE.includes(`"${word}"`),
        `${path.join(".")} = ${value} is not a value tlonix.nix lists`,
      ).toBe(true);
    }
  }
}

describe("what the site prints for a configuration", () => {
  it("is options the system has, with values it accepts, for every choice", () => {
    let seen = 0;
    for (const hardwareProfile of HARDWARE_PROFILES) {
      for (const skyLook of SKY_LOOKS) {
        for (const [terminal] of TERMINALS) {
          for (const [aiProvider] of AI_PROVIDERS) {
            const prefs: MachinePrefs = {
              ...DEFAULT_MACHINE_PREFS,
              hardwareProfile,
              skyLook,
              terminal,
              aiProvider,
            };
            holds(renderFlakeSnippet(prefs));
            seen++;
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(100);
  });

  it("writes only what was chosen", () => {
    expect(renderFlakeSnippet(DEFAULT_MACHINE_PREFS)).toBe(
      'tlonix.enable = true;\ntlonix.terminal = "kitty-zellij";',
    );
    const all = renderFlakeSnippet({
      ...DEFAULT_MACHINE_PREFS,
      hardwareProfile: "light",
      skyLook: "still",
      aiProvider: "local",
    });
    expect(all).toContain("tlonix.light.enable = true;");
    expect(all).toContain('tlonix.sky.look = "still";');
    expect(all).toContain("tlonix.ai.local.enable = true;");
  });

  it("names a provider by the options the system has, for every vendor in the one list", () => {
    expect(BYOK_VENDORS.length).toBeGreaterThan(0);
    for (const vendor of BYOK_VENDORS) {
      expect(vendor.baseUrl, vendor.id).toMatch(/^https:\/\//);
      holds(renderProviderSnippet(vendor.baseUrl, "the-model"));
    }
    expect(renderProviderSnippet("https://example.invalid/v1", "m")).not.toContain("baseUrl");
  });

  it("catches an option the system does not have", () => {
    expect(declared(["guide", "provider", "baseUrl"])).toBe(false);
    expect(declared(["guide", "provider", "url"])).toBe(true);
    expect(declared(["sky", "look"])).toBe(true);
    expect(declared(["backup", "backend"])).toBe(false);
  });
});
