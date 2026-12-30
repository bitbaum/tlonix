import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";

// The Library's search field has a label and a hint, and its order is a menu.
// Only the first attribute was translated and a menu not at all, so English
// words stood on eight languages' pages and no check noticed.
it("translates every attribute of a tag, the choices of a menu, and keeps the drawings", () => {
  const script = `
import sys
sys.path.insert(0, sys.argv[1])
import messages as M
page = '<html lang="en"><body><input aria-label="Search" placeholder="Title"><svg><use href="#k-book"/></svg><a href="#a01">A01</a><div><select><option value="a">Newest</option></select></div></body></html>'
words = {M.key_of("Search"): "Suchen", M.key_of("Title"): "Titel", M.key_of("Newest"): "Neueste"}
print(M.translate_page(page, words, "de", "ltr", "de", "x.html"))
`;
  const page = execFileSync("python3", ["-I", "-c", script, join(import.meta.dirname, "site")], {
    encoding: "utf8",
  });
  expect(page).toContain('<input aria-label="Suchen" placeholder="Titel">');
  expect(page).toContain('<option value="a">Neueste</option>');
  // a link goes to this language's page; a drawing on the page is not found by a page's address
  expect(page).toContain('href="de/x.html#a01"');
  expect(page).toContain('<use href="#k-book"/>');
});
