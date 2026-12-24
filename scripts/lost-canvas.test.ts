import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const site = join(__dirname, "..", "site");
const pages = readdirSync(site, { recursive: true, encoding: "utf8" }).filter(
  (file) => file.endsWith(".html") && !file.startsWith("worlds/"), // worlds/demo.html is a bench, not a page
);

// The browser half, which crashes the graphics process, is lost-canvas.mjs.
describe("a canvas that dies", () => {
  it("is guarded on every page of the site, before any script can draw", () => {
    const bare = pages.filter((file) => {
      const head = readFileSync(join(site, file), "utf8").split("</head>")[0] ?? "";
      return !/<script src="(\.\.\/|\/)?js\/theme\.js"><\/script>/.test(head);
    });
    expect(pages.length).toBeGreaterThan(100);
    expect(bare).toEqual([]);
  });

  it("has its pictures drawn again by every script that draws one into a page", () => {
    // Worlds have their own way back (worlds/engine.js); the rest draw on "tlonix:redraw".
    const deaf = readdirSync(join(site, "js"))
      .filter((file) => file.endsWith(".js") && file !== "theme.js")
      .filter((file) => {
        const code = readFileSync(join(site, "js", file), "utf8");
        return code.includes('getContext("2d"') && !code.includes('"tlonix:redraw"');
      });
    expect(deaf).toEqual([]);
  });
});
