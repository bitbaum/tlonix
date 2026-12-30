#!/usr/bin/env python3
"""The site's words in message files, and the site in other languages.

    python3 -I scripts/site/i18n.py            # write site/i18n/en.json from the English pages
    python3 -I scripts/site/i18n.py --check    # fail on stale en.json, loose words, or a language missing a message
    python3 -I scripts/site/i18n.py --build    # write site/<locale>/<page>.html for every language in locales.json

The English pages at the root of site/ stay the source, edited as HTML. site/i18n/en.json is derived from them; a
translation is site/i18n/<locale>.json with the same keys (scripts/site/messages.py says what a key and a placeholder
are). A language is published by adding it to site/i18n/locales.json and to LOCALES in site/js/common.js, then
--build; until every key is translated, --check fails, so no page in another language can show stray English.

Never edit site/<locale>/*.html or messages.js by hand: change the English page or the translation, then --build.
`pnpm run check:i18n` is --check, and `verify` runs it, so a page changed without its translations does not merge.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import messages as M  # noqa: E402

SITE = Path(__file__).resolve().parents[2] / "site"
I18N = SITE / "i18n"
PH = re.compile(r"</?\d+/?>")
SAME = I18N / "same-as-english.txt"


def pages():
    return sorted(p for p in SITE.glob("*.html"))


def scripts():
    return sorted((SITE / "js").glob("*.js"))


def english():
    msgs, where, stray = {}, {}, []
    for p in pages():
        found, loose = M.units(p.read_text())
        for u in found:
            msgs[u.key] = u.text
            where.setdefault(u.key, set()).add(p.name)
        stray += [f"{p.name}: {s}" for s in loose]
    for p in scripts():
        for text in M.js_messages(p.read_text()):
            msgs[M.key_of(text)] = text
            where.setdefault(M.key_of(text), set()).add(f"js/{p.name}")
    return dict(sorted(msgs.items())), where, stray


def js_english():
    return sorted({t for p in scripts() for t in M.js_messages(p.read_text())})


# Words in scripts that do not go through t() yet. The list may only shrink: a new sentence in a script is written
# as t("..."), or, if it is not words for a reader (a selector, a file name), added here by hand with that reason.
LIT = re.compile(r"""\"((?:[^\"\\\n]|\\.)*)\"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`""", re.S)
PROSE = re.compile(r"[A-Za-z][a-z']+[,;:]? [a-z][a-z']+|\b[a-z][a-z']+ [A-Z][A-Za-z-]+")


def js_untranslated():
    out = set()
    for p in scripts():
        code = re.sub(r"(?m)^\s*//.*$", "", p.read_text())
        code = re.sub(r"/\*.*?\*/", "", code, flags=re.S)
        for m in LIT.finditer(code):
            if re.search(r"\bt\(\s*$", code[max(0, m.start() - 6):m.start()]):
                continue
            txt = re.sub(r"\$\{[^}]*\}", " ", m.group(1) or m.group(2) or m.group(3) or "")
            for seg in re.sub(r"<[^>]*>", "\n", txt).split("\n"):
                seg = " ".join(seg.split())
                if PROSE.search(seg) and not re.search(r"[{}()\[\]=>]|\bfunction\b", seg):
                    out.add(f"js/{p.name}: {seg[:100]}")
    return sorted(out)


DEBT = I18N / "js-untranslated.txt"
DEBT_HEAD = ("# Words in scripts not yet written as t(\"...\"): what a language other than English would still show in English.\n"
             "# scripts/site/i18n.py --check fails on a sentence not in this list; the list may only shrink.\n")


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, indent=1, sort_keys=True) + "\n"


def locales():
    return json.loads((I18N / "locales.json").read_text())


def still_english(msgs, tr):
    """Sentences a language file repeats from the English instead of translating. The titles of works in the library
    (their number first) and commands stay as they are; the rest of today's is in i18n/same-as-english.txt."""
    prose = lambda s: len(re.findall(r"\b[a-z]{2,}\b", re.sub(r"<[^>]*>", "", s))) >= 7
    work = re.compile(r"<0>[A-Z]\d\d</0> <1>|gh |nix")
    return sorted(k for k in msgs.keys() & tr.keys() if msgs[k] == tr[k] and prose(msgs[k]) and not work.match(msgs[k]))


def check():
    msgs, _, stray = english()
    problems = [f"loose words outside any unit (wrap them in an element): {s}" for s in stray]
    if not (I18N / "en.json").exists() or json.loads((I18N / "en.json").read_text()) != msgs:
        problems.append("i18n/en.json is not what the pages say: run python3 -I scripts/site/i18n.py")
    locs = locales()
    if locs[0]["code"] != "en":
        problems.append("i18n/locales.json: English comes first; it is the root of the site")
    common = (SITE / "js" / "common.js").read_text()
    listed = re.search(r"const LOCALES = (\[.*?\]);", common)
    if not listed or json.loads(listed.group(1)) != [[l["code"], l["name"]] for l in locs]:
        problems.append("js/common.js LOCALES does not match i18n/locales.json")
    debt = [l for l in DEBT.read_text().splitlines() if l and not l.startswith("#")] if DEBT.exists() else []
    now = js_untranslated()
    problems += [f"a sentence in a script, not in t(): {x}" for x in now if x not in debt]
    gone = [x for x in debt if x not in now]
    if gone:
        problems.append(f"i18n/js-untranslated.txt lists {len(gone)} line(s) no longer there, e.g. {gone[0]!r}: run python3 -I scripts/site/i18n.py")
    for p in pages():
        if M.with_alternates(p.read_text(), p.name, locs) != p.read_text():
            problems.append(f"{p.name}: its links to other languages are stale: run --build")
    if not (SITE / "sitemap.xml").exists() or (SITE / "sitemap.xml").read_text() != sitemap(locs):
        problems.append("sitemap.xml is not what the pages and the languages make: run --build")
    known = {l.split(":")[0] for l in SAME.read_text().splitlines() if l and not l.startswith("#")}
    if known - msgs.keys():
        problems.append(f"i18n/same-as-english.txt names a sentence that is gone: {sorted(known - msgs.keys())[0]}")
    for loc in locs[1:]:
        f = I18N / f"{loc['code']}.json"
        if not f.exists():
            problems.append(f"{loc['code']}: i18n/{f.name} is missing")
            continue
        tr = json.loads(f.read_text())
        missing = [k for k in msgs if k not in tr]
        extra = [k for k in tr if k not in msgs]
        if missing:
            problems.append(f"{loc['code']}: {len(missing)} messages untranslated, e.g. {msgs[missing[0]][:60]!r}")
        if extra:
            problems.append(f"{loc['code']}: {len(extra)} translations of English that no longer exists, e.g. {extra[0]}")
        for k in still_english(msgs, tr):
            if k not in known:
                problems.append(f"{loc['code']}: {k} is still English: {msgs[k][:60]!r}")
        for k in msgs.keys() & tr.keys():
            if sorted(PH.findall(msgs[k])) != sorted(PH.findall(tr[k])):
                problems.append(f"{loc['code']}: {k} does not keep the placeholders of {msgs[k][:60]!r}")
        if not (SITE / loc["code"]).is_dir():
            problems.append(f"{loc['code']}: listed but not built: run --build")
        else:
            for p in pages():
                want = M.translate_page(M.with_alternates(p.read_text(), p.name, locs), tr, loc["code"], loc.get("dir", "ltr"), loc["code"], p.name)
                f2 = SITE / loc["code"] / p.name
                if not f2.exists() or f2.read_text() != want:
                    problems.append(f"{loc['code']}/{p.name} is not what the English page and the translation make: run --build")
    if problems:
        print("i18n: " + f"{len(problems)} problem(s)\n  " + "\n  ".join(problems[:40]), file=sys.stderr)
        sys.exit(1)
    print(f"i18n: {len(msgs)} messages from {len(pages())} pages and {len(scripts())} scripts; {len(locs)} language(s), none missing"
          f" a message; {len(now)} sentences in scripts still English-only (i18n/js-untranslated.txt)")


def sitemap(locs):
    """sitemap.xml: every page in every language, each naming the others. A front page is its folder."""
    at = lambda code, name: M.ORIGIN + ("" if code == "en" else code + "/") + name
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
    for p in pages():
        alts = [f'    <xhtml:link rel="alternate" hreflang="{l["code"]}" href="{at(l["code"], p.name)}"/>' for l in locs]
        alts.append(f'    <xhtml:link rel="alternate" hreflang="x-default" href="{at("en", p.name)}"/>')
        for l in locs:
            loc = at(l["code"], p.name)
            if p.name == "index.html":
                loc = M.ORIGIN + ("" if l["code"] == "en" else l["code"])
            out += ["  <url>", f"    <loc>{loc}</loc>", *alts, "  </url>"]
    return "\n".join(out + ["</urlset>"]) + "\n"


def build_locale(code, dir_, tr, out, locs):
    (out / code).mkdir(parents=True, exist_ok=True)
    for p in pages():
        (out / code / p.name).write_text(M.translate_page(M.with_alternates(p.read_text(), p.name, locs), tr, code, dir_, code, p.name))
    words = {t: tr[M.key_of(t)] for t in js_english() if M.key_of(t) in tr}
    (out / code / "messages.js").write_text("// Written by scripts/site/i18n.py from i18n/%s.json: the words scripts write, English -> this language.\n"
                                            "self.MSG = %s;\n" % (code, json.dumps(words, ensure_ascii=False, indent=0, sort_keys=True)))


def main():
    a = sys.argv[1:]
    if not a:
        msgs, _, stray = english()
        I18N.mkdir(exist_ok=True)
        (I18N / "en.json").write_text(dump(msgs))
        now = js_untranslated()  # the list only shrinks here; a line is added by hand, never by this
        old = {l for l in DEBT.read_text().splitlines() if l and not l.startswith("#")} if DEBT.exists() else set(now)
        DEBT.write_text(DEBT_HEAD + "".join(x + "\n" for x in now if x in old))
        print(f"i18n: wrote i18n/en.json, {len(msgs)} messages" + (f"; {len(stray)} loose words to fix" if stray else ""))
    elif a[0] == "--check":
        check()
    elif a[0] == "--build":
        locs = locales()
        for p in pages():
            p.write_text(M.with_alternates(p.read_text(), p.name, locs))
        for loc in locs[1:]:
            build_locale(loc["code"], loc.get("dir", "ltr"), json.loads((I18N / f"{loc['code']}.json").read_text()), SITE, locs)
            print(f"i18n: built {loc['code']}/")
        (SITE / "sitemap.xml").write_text(sitemap(locs))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
