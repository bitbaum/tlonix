#!/usr/bin/env python3
"""Add works to the Library (site/library.html) from a list, in the page's own form, and check the page.

    python3 -I scripts/site/library-add.py works.json          # add them
    python3 -I scripts/site/library-add.py works.json --dry    # say what would change, write nothing
    python3 -I scripts/site/library-add.py --check             # only check the page as it is

Nothing here invents a fact: every word of an entry comes from the list. The script knows the page's shape
only: where an entry goes, how a link's text is shortened, how a shelf counts its works, how a shelf names the
works that belong on it but stand on another, where the page states its total, and where it says on which days
its entries were checked. Read a work's facts at its publisher, or at one of the records the page's "How?"
names, before it goes into the list; a work whose facts could not be seen there stays off the page.

The list is JSON:

    {"checked": "2026-12-31",             the day the facts were read: the page names the days of its checks
     "works": [{
        "id": "I11",                      the next free number under a letter (the letter is history, not the shelf)
        "shelves": "I T",                 the shelf it stands on first, then the others it belongs to
        "level": "curious",               anyone | curious | technical | research
        "kind": "book",                   book | paper | essay | report
        "tags": "bees hive nature",       words the search finds it by
        "v": 1,                           which of the six cover drawings, 0 to 5
        "vibe": "Vast Sacred",            optional
        "title": "...", "author": "...", "year": "1901",
        "author_plain": "...",            optional: the author without a translator, for the tooltip
        "pub": "<em>Nature</em> 75, pp. 450–451",   optional, HTML: where it appeared
        "says": "...", "why": "...",      plain text
        "read": {"before": "open: ", "url": "https://...", "after": ""}
     }],
     "intro": {"I": "One more paragraph about shelf I."}}      optional

Use a wording for "read" that the page already has ("open: ", "book: no free legal copy. Publisher: ", "open,
Project Gutenberg: ") wherever it is true: its translations exist. Then run scripts/site/i18n.py, then
scripts/site/library-sync.py for the other languages.
"""
import datetime
import html
import json
import re
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parents[2] / "site"
MONTHS = "January February March April May June July August September October November December".split()
# "Every entry was checked against its publisher or a canonical record on 18, 19 and 20 December 2026."
CHECKED = re.compile(r"(Every entry was checked against its publisher or a canonical record on )([^.<]+)\.")
DAYS = re.compile(r"((?:\d{1,2}(?:, | and ))*\d{1,2}) (%s) (\d{4})" % "|".join(MONTHS))
KIND = {
    "book": ("k-book", "Book", "books"),
    "paper": ("k-paper", "Paper", "papers"),
    "essay": ("k-essay", "Essay", "essays"),
    "report": ("k-report", "Report", "papers"),
}
LEVEL = {"anyone": "for anyone", "curious": "for the curious", "technical": "technical", "research": "research"}
ENTRY = re.compile(r'<article class="lib-entry".*?</article>', re.S)
GUEST = re.compile(r'<a class="ref" href="#(\w+)" title="([^"]*)">(\w+)</a> <cite>(.*?)</cite>')


def link_text(url):
    s = re.sub(r"^https?://(www\.)?", "", url)
    return s if len(s) <= 48 else s[:45] + "…"


def esc(s):
    """Text for the page: & < > only; quotes stay as typed, as the page has them."""
    return html.escape(s, quote=False)


def read_line(w):
    r = w["read"]
    a = f'<a href="{html.escape(r["url"], quote=True)}">{esc(link_text(r["url"]))}</a>'
    return f'{esc(r.get("before", ""))}{a}{esc(r.get("after", ""))}'


def entry(w):
    wid = w["id"].lower()
    icon, word, typ = KIND[w["kind"]]
    vibe = f' data-vibe="{w["vibe"]}"' if w.get("vibe") else ""
    out = [
        f'      <article class="lib-entry" id="{wid}" data-work-id="{wid}" data-home="{w["shelves"].split()[0]}" data-v="{w["v"]}"'
        f' data-shelves="{w["shelves"]}" data-level="{w["level"]}"{vibe} data-tags="{w["tags"]}" data-kind="{w["kind"]}"'
        f' data-type="{typ}" data-year="{w.get("data_year", w["year"])}" data-rec="" data-author="{w.get("author_slug", "")}">',
        f'        <p class="lib-cover" aria-hidden="true" data-id="{w["id"]}"><svg class="kic" viewBox="0 0 24 24">'
        f'<use href="#{icon}"/></svg><span class="lib-kw">{word}</span></p>',
        f'        <h4 data-work-title><button type="button" class="lib-toggle" aria-expanded="false" aria-controls="w-{wid}">'
        f'<span class="lib-id">{w["id"]}</span> <cite>{esc(w["title"])}</cite></button></h4>',
        f'        <p class="lib-meta">{esc(w["author"])} · {esc(w["year"])} · <span class="lib-level">{LEVEL[w["level"]]}</span></p>',
        f'        <div class="lib-body" id="w-{wid}">',
    ]
    if w.get("pub"):
        out.append(f'        <p class="lib-pub">{w["pub"]}</p>')  # may hold <em>: written as HTML in the list
    out += [
        f'        <p><span class="lib-k">Says</span> {esc(w["says"])}</p>',
        f'        <p class="lib-why"><span class="lib-k">Why it matters</span> {esc(w["why"])}</p>',
        "        ",
        f'        <p class="lib-read"><span class="lib-k">Read</span> {read_line(w)}</p>',
        "        </div>",
        "      </article>",
    ]
    return "\n".join(out)


def shelf_bounds(t, letter):
    s = t.index(f'<section class="lib-shelf" id="shelf-{letter.lower()}"')
    return s, t.index("</section>", s)


def guest(w):
    tip = html.escape(f'{w["title"]}, {w.get("author_plain", w["author"])}', quote=True)
    return f'<a class="ref" href="#{w["id"].lower()}" title="{tip}">{w["id"]}</a> <cite>{esc(w["title"])}</cite>'


def said_days(t):
    """Where the page says on which days its entries were checked, and those days as (year, month, day)."""
    m = CHECKED.search(t)
    days = set()
    for g in DAYS.finditer(m.group(2) if m else ""):
        days |= {(int(g.group(3)), MONTHS.index(g.group(2)) + 1, int(d)) for d in re.findall(r"\d+", g.group(1))}
    return m, days


def say_days(days):
    """18, 19 and 20 December 2026 and 5 January 2027"""
    parts = []
    for year, month in sorted({d[:2] for d in days}):
        ds = [str(d[2]) for d in sorted(days) if d[:2] == (year, month)]
        parts.append((", ".join(ds[:-1]) + " and " + ds[-1] if len(ds) > 1 else ds[0]) + f" {MONTHS[month - 1]} {year}")
    return ", ".join(parts[:-1]) + " and " + parts[-1] if len(parts) > 1 else parts[0]


def add(t, works, intro, checked):
    """The page with the works on it; raises SystemExit on anything that does not fit."""
    before = len(ENTRY.findall(t))
    for w in works:
        if f'id="{w["id"].lower()}"' in t:
            raise SystemExit(f'{w["id"]} is already on the page')

    # 1. each work at the end of the shelf it stands on
    by_shelf = {}
    for w in works:
        by_shelf.setdefault(w["shelves"].split()[0], []).append(w)
    for letter, ws in by_shelf.items():
        s, e = shelf_bounds(t, letter)
        k = t.rindex("</article>", s, e) + len("</article>")
        t = t[:k] + "\n" + "\n".join(entry(w) for w in ws) + t[k:]

    # 2. each shelf says how many works stand on it
    for letter in by_shelf:
        s, e = shelf_bounds(t, letter)
        n = t.count('<article class="lib-entry"', s, e)
        head = re.compile(r'(<div class="sh"><span class="n">%s</span><span class="t">)\d+( works</span>)' % letter)
        seg, c = head.subn(lambda m: f"{m.group(1)}{n}{m.group(2)}", t[s:e], count=1)
        if c != 1:
            raise SystemExit(f"shelf {letter}: no count line")
        t = t[:s] + seg + t[e:]

    # 3. a shelf names the works that belong on it but stand on another
    guests = {}
    for w in works:
        for letter in w["shelves"].split()[1:]:
            guests.setdefault(letter, []).append(w)
    for letter, ws in guests.items():
        s, e = shelf_bounds(t, letter)
        seg = t[s:e]
        more = ", ".join(guest(w) for w in ws)
        m = re.search(r'(<p class="lib-guests">Also on this shelf, filed elsewhere: .*?)(\.</p>)', seg, re.S)
        if m:
            seg = seg[: m.end(1)] + ", " + more + seg[m.end(1):]
        else:
            k = seg.rindex("</div>") + len("</div>")
            seg = seg[:k] + f'\n    <p class="lib-guests">Also on this shelf, filed elsewhere: {more}.</p>' + seg[k:]
        t = t[:s] + seg + t[e:]

    # 4. one more paragraph about a shelf, where the list gives one
    for letter, text in intro.items():
        s, e = shelf_bounds(t, letter)
        seg = t[s:e]
        k = seg.index("</p>", seg.index('<p class="lib-intro">')) + len("</p>")
        seg = seg[:k] + f'\n    <p class="lib-intro">{esc(text)}</p>' + seg[k:]
        t = t[:s] + seg + t[e:]

    # 5. the page's total, wherever it is written
    after = len(ENTRY.findall(t))
    if after != before + len(works):
        raise SystemExit(f"the count went from {before} to {after}, expected {before + len(works)}")
    places = t.count(f"{before} works")
    t = t.replace(f"{before} works", f"{after} works")
    print(f"{len(works)} works added: {before} -> {after}; the total was written in {places} places")
    for letter in sorted(set(by_shelf) | set(guests)):
        s, e = shelf_bounds(t, letter)
        print(f"  shelf {letter}: {t.count('<article class=', s, e)} works"
              + (f", {len(guests[letter])} more named as standing elsewhere" if letter in guests else ""))

    # 6. the days on which the page says its entries were checked
    m, days = said_days(t)
    if m is None:
        print("  the page no longer says on which days its entries were checked: nothing to renew there")
    elif checked not in days:
        if m.group(2) != say_days(days):  # worded in a way this script would spoil by rewriting it
            raise SystemExit(f"add {say_days({checked})} by hand to the sentence that begins {m.group(1)!r}")
        t = t[: m.start(2)] + say_days(days | {checked}) + t[m.end(2):]
        print(f"  the page now says its entries were checked on {say_days(days | {checked})}")
    return t


def check(t, works=(), checked=None):
    """What is wrong with the page: lib/library-page.test.ts said once more, so it can be asked without the test
    suite, and what a new work must also have. A shelf that an OLDER work names without being named there is
    counted, not failed: the page has some."""
    bad, gaps = [], 0
    m, days = said_days(t)
    if checked and m and checked not in days:
        bad.append(f"the list's facts were read on {say_days({checked})}; the page says its entries were checked on {m.group(2)}")
    new = {w["id"].lower() for w in works}
    arts = ENTRY.findall(t)
    ids = [re.search(r'id="(\w+)"', a).group(1) for a in arts]
    if len(ids) != len(set(ids)):
        bad.append("an id stands twice: " + ", ".join(sorted({i for i in ids if ids.count(i) > 1})))
    on_shelves = 0
    for m in re.finditer(r'<section class="lib-shelf" id="shelf-(\w)" data-shelf="(\w)"', t):
        letter = m.group(2)
        body = t[m.start(): t.index("</section>", m.start())]
        here = ENTRY.findall(body)
        on_shelves += len(here)
        if f'<span class="n">{letter}</span><span class="t">{len(here)} works</span>' not in body:
            bad.append(f"shelf {letter} holds {len(here)} works and its count line says otherwise")
        for a in here:
            wid = re.search(r'id="(\w+)"', a).group(1)
            home = re.search(r'data-home="(\w)"', a).group(1)
            named = re.search(r'data-shelves="([^"]*)"', a).group(1).split()
            if home != letter or not named or named[0] != home:
                bad.append(f"{wid} stands on {letter}, names {home} as home and {named} as its shelves")
            for part in ('<span class="lib-k">Says</span> ', '<p class="lib-why"><span class="lib-k">Why it matters</span> ',
                         '<p class="lib-read"><span class="lib-k">Read</span> ', '<p class="lib-meta">'):
                if part not in a:
                    bad.append(f"{wid} has no {part!r}")
            if f'data-work-id="{wid}"' not in a or f'aria-controls="w-{wid}"' not in a or f'id="w-{wid}"' not in a:
                bad.append(f"{wid}: its inner ids do not agree")
            if f'data-id="{wid.upper()}"' not in a or f'<span class="lib-id">{wid.upper()}</span>' not in a:
                bad.append(f"{wid}: the number printed differs from its id")
        g = re.search(r'<p class="lib-guests">(.*?)</p>', body, re.S)
        named_here = GUEST.findall(g.group(1)) if g else []
        for ref, tip, shown, title in named_here:
            a = next((x for x in arts if f'id="{ref}"' in x[:60]), None)
            if a is None:
                bad.append(f"shelf {letter} names {ref}, which is not on the page")
                continue
            real = re.search(r"<cite>(.*?)</cite>", a, re.S).group(1)
            if shown != ref.upper() or title != real or not html.unescape(tip).startswith(html.unescape(real) + ", "):
                bad.append(f"shelf {letter} names {ref} with another title or number")
            if letter not in re.search(r'data-shelves="([^"]*)"', a).group(1).split()[1:]:
                bad.append(f"shelf {letter} names {ref}, which does not name that shelf")
        for a in arts:
            wid = re.search(r'id="(\w+)"', a).group(1)
            if letter in re.search(r'data-shelves="([^"]*)"', a).group(1).split()[1:] and wid not in {r for r, *_ in named_here}:
                if wid in new:
                    bad.append(f"{wid} names shelf {letter}, and that shelf does not name it")
                else:
                    gaps += 1
    total = len(arts)
    if on_shelves != total:
        bad.append("a work stands outside every shelf")
    if f'<p class="lede">{total} works on ' not in t:
        bad.append(f"the first paragraph does not say {total} works")
    for said in re.findall(r'content="(\d+) works', t):
        if int(said) != total:
            bad.append(f"a description says {said} works; there are {total}")
    for w in works:
        a = next((x for x in arts if f'id="{w["id"].lower()}"' in x[:60]), None)
        if a is None:
            bad.append(f'{w["id"]} from the list is not on the page')
            continue
        for field in ("title", "says", "why"):
            if esc(w[field]) not in a:
                bad.append(f'{w["id"]}: its {field} is not on the page as written')
        if f'href="{html.escape(w["read"]["url"], quote=True)}"' not in a:
            bad.append(f'{w["id"]}: its link is not on the page')
    return total, bad, gaps


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    site = SITE
    if "--site" in sys.argv:  # a copy of the site, to try the script on
        site = Path(sys.argv[sys.argv.index("--site") + 1])
        args.remove(str(site))
    page = site / "library.html"
    t = page.read_text(encoding="utf-8")
    works, checked = [], None
    if args:
        spec = json.loads(Path(args[0]).read_text(encoding="utf-8"))
        works = spec["works"]
        try:
            day = datetime.date.fromisoformat(spec["checked"])
        except (KeyError, TypeError, ValueError):
            raise SystemExit('the list must say on which day its facts were read: "checked": "2026-12-31"') from None
        checked = (day.year, day.month, day.day)
        if "--check" not in sys.argv:
            t = add(t, works, spec.get("intro", {}), checked)
    elif "--check" not in sys.argv:
        raise SystemExit(__doc__)
    total, bad, gaps = check(t, works, checked)
    print(f"{total} works;", "nothing wrong" if not bad else f"{len(bad)} things wrong",
          f"({gaps} times an older work names a shelf that does not name it, as before)" if gaps else "")
    for b in bad[:40]:
        print("  -", b)
    if bad:
        raise SystemExit(1)
    if args and "--check" not in sys.argv and "--dry" not in sys.argv:
        page.write_text(t, encoding="utf-8")
        print("written:", page)


if __name__ == "__main__":
    main()
