import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  INDEX,
  createRetriever,
  passageHref,
  queryTerms,
  search,
  stem,
  tokenize,
  type Passage,
} from "./retrieve";
import { logPage, readEntries } from "../../scripts/lib/log.mjs";

const passage = (id: number, over: Partial<Passage>): Passage => ({
  id,
  page: "manual.html",
  anchor: null,
  title: "Manual",
  heading: "",
  text: "",
  ...over,
});

describe("tokenize", () => {
  it("drops filler, folds case, accents and plurals", () => {
    expect(tokenize("What are the Rollbacks, and why?")).toEqual(["rollback"]);
    expect(tokenize("Über-café copies")).toEqual(["uber", "cafe", "copy"]);
    expect(tokenize("NixOS 25.05 glass")).toEqual(["nixo", "25", "05", "glas"]);
  });
  it("brings the forms of a word together", () => {
    for (const forms of [
      ["update", "updates", "updated", "updating"],
      ["plan", "plans", "planned", "planning"],
      ["roll", "rolls", "rolled", "rolling"],
      ["install", "installs", "installed", "installing"],
      ["price", "prices", "pricing"],
      ["delete", "deletes", "deleted", "deleting"],
    ]) {
      expect(new Set(forms.map(stem)).size, forms.join(" ")).toBe(1);
    }
    expect(stem("orbis")).toBe("orbis");
    expect(stem("status")).toBe("status");
  });
});

describe("queryTerms", () => {
  it("adds what the pages call the thing a visitor describes", () => {
    expect(queryTerms("an update broke my system")).toEqual(
      expect.arrayContaining(["updat", "rollback", "rol", "generation", "system"]),
    );
    expect(queryTerms("how much money")).toEqual(expect.arrayContaining(["cost", "pric", "free"]));
  });
  it("adds nothing to a question that needs nothing", () => {
    expect(queryTerms("What is a World?")).toEqual(["world"]);
  });
});

describe("createRetriever", () => {
  const find = createRetriever([
    passage(0, {
      anchor: "rollback",
      heading: "Rolling back",
      text: "Rolling back\nEvery change keeps the version before it.",
    }),
    passage(1, {
      anchor: "guide",
      heading: "The guide",
      text: "The guide\nThe guide can roll back a change for you. Rollback is one sentence.",
    }),
    passage(2, {
      page: "hardware.html",
      title: "Hardware",
      anchor: "laptops",
      heading: "Laptops",
      text: "Laptops\nMost laptops from the last ten years run it.",
    }),
  ]);

  it("ranks the passage whose heading is the subject first", () => {
    const hits = find("How does rolling back work?");
    expect(hits[0]?.anchor).toBe("rollback");
    expect(hits.map((hit) => hit.page)).not.toContain("hardware.html");
  });
  it("finds nothing for words the pages never use", () => {
    expect(find("mortgage interest rates")).toEqual([]);
    expect(find("the and of")).toEqual([]);
    expect(find("")).toEqual([]);
  });
  it("takes at most three passages from one page", () => {
    const many = createRetriever(
      Array.from({ length: 6 }, (_, i) =>
        passage(i, { anchor: `s${i}`, text: `update update part ${i}` }),
      ).concat(
        passage(9, {
          page: "technology.html",
          title: "Technology",
          anchor: "updates",
          text: "an update, once",
        }),
      ),
    );
    const hits = many("update", 5);
    expect(hits.filter((hit) => hit.page === "manual.html")).toHaveLength(3);
    expect(hits.some((hit) => hit.page === "technology.html")).toBe(true);
  });
});

describe("passageHref", () => {
  it("is the exact page and anchor", () => {
    expect(passageHref({ page: "technology.html", anchor: "rollback" })).toBe(
      "/technology.html#rollback",
    );
    expect(passageHref({ page: "index.html", anchor: "guide" })).toBe("/#guide");
    expect(passageHref({ page: "index.html", anchor: null })).toBe("/");
    expect(passageHref({ page: null, anchor: null })).toBeNull();
  });
});

describe("the index this build was made with", () => {
  const SITE_DIR = join(process.cwd(), "site");

  it("covers every page of the site", () => {
    const pages = new Set(INDEX.chunks.map((chunk) => chunk.page));
    for (const page of [
      "index.html",
      "technology.html",
      "manual.html",
      "guide.html",
      "hardware.html",
    ]) {
      expect(pages.has(page)).toBe(true);
    }
    expect(INDEX.chunks.length).toBeGreaterThan(50);
  });

  it("links every passage to an id that exists in its page", () => {
    const html = new Map<string, string>();
    for (const chunk of INDEX.chunks) {
      if (!chunk.page || !chunk.anchor) continue;
      if (!html.has(chunk.page))
        // (As it is served: the log's entries are files of their own.)
        html.set(
          chunk.page,
          logPage(
            chunk.page,
            readFileSync(join(SITE_DIR, chunk.page), "utf8"),
            readEntries(SITE_DIR),
          ),
        );
      expect(html.get(chunk.page), `${chunk.page}#${chunk.anchor}`).toContain(
        `id="${chunk.anchor}"`,
      );
    }
  });

  it("answers the questions a visitor starts with", () => {
    for (const question of [
      "What is Tlonix, in plain words?",
      "What works today, and what is only planned?",
      "What happens when an update breaks something?",
      "What does the guide do on my computer?",
    ]) {
      expect(search(question).length, question).toBeGreaterThan(0);
    }
  });

  it("has nothing to say about what the site does not cover", () => {
    expect(search("zzzqqq xylophone")).toEqual([]);
  });
});
