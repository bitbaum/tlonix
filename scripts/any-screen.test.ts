import { globSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_SCREENS, HEADER_SCREENS, siteScreens } from "./lib/screens.mjs";

const paths = [...APP_SCREENS, ...HEADER_SCREENS].map((screen) => screen.path.split("?")[0]!);
const site = siteScreens(".").map((screen) => screen.path);

describe("the screens any-screen.mjs opens", () => {
  it("are all the app has", () => {
    const unseen = globSync("app/**/page.tsx")
      .map((file) => file.replace(/^app/, "").replace(/\/page\.tsx$/, ""))
      .filter((route) => {
        const shape = new RegExp(`^${route.replace(/\[[^\]]+\]/g, "[^/]+")}$`);
        return !paths.some((path) => shape.test(path));
      });
    expect(unseen).toEqual([]);
  });

  it("are all the site has, and some of every language", () => {
    for (const file of readdirSync("site").filter((name) => name.endsWith(".html"))) {
      expect(site).toContain(file === "index.html" ? "/" : `/${file}`);
    }
    for (const code of ["de", "fr", "es", "pt-BR", "ru", "ja", "zh", "ko"]) {
      // 33 pages over eight languages: three or four each, the front page (`/ru`) not counted here.
      expect(site.filter((path) => path.startsWith(`/${code}/`)).length).toBeGreaterThan(2);
    }
  });
});
