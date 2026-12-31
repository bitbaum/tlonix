#!/usr/bin/env python3
"""After works were added to the Library: write in every language what follows from the page's own conventions.

    python3 -I scripts/site/library-sync.py                       # say what it would write and what is left
    python3 -I scripts/site/library-sync.py --todo todo.json      # also list what a translator has to do (key -> English)
    python3 -I scripts/site/library-sync.py --merge DIR --write   # take DIR/<language>.json (key -> translation) in, and write

Run it after scripts/site/library-add.py and scripts/site/i18n.py, with the change not yet committed: it compares
the site with the last commit (--base REF for another one). It writes, by rule, what a translator would only copy:

    author lines      "A and B · 1999 · technical"  (the language's "and", its word for the reading level)
    shelf counts      "24 works"
    titles            unchanged: a work's title stays in its own form (translating.md, rule 5)
    link lines        "open: …", "book: no free legal copy. Publisher: …": any wording the page already has
    "also on this shelf" lines, and the page's total
    the day of checking   one more day in the sentence that lists them, the way that language's list goes

The languages were translated in batches, and the batches chose different words for the same thing ("for the
curious" is «для любопытных» on one shelf and «для любознательных» on another). A new entry therefore takes the
words its neighbours on the same shelf use, and falls back to the whole page only where its shelf has none. The
same goes for the labels ("Says", "Read") of what a translator hands in: they are set to the shelf's.

What is left (what a work says, why it matters, where it appeared, a link wording the page did not have) needs
a translator: scripts/site/translating.md. Translations of texts the page no longer has are dropped. Then run
scripts/site/i18n.py --build and --check.
"""
import collections
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LANGS = ["de", "fr", "es", "pt-BR", "ru", "ja", "zh", "ko"]
LEVELS = ["for anyone", "for the curious", "technical", "research"]
TAG = re.compile(r"</?(\d+)/?>")
LABELLED = re.compile(r"^<0>(.*?)</0>(\s?)(.*)$", re.S)
LABELS = ("Says", "Why it matters", "Read")
# A publisher or journal that may stand alone in brackets after a link, as "(Springer)" does on the page.
BARE_NAMES = {"Wiley", "Elsevier", "Scientific American"}


def tags(s):
    return sorted(TAG.findall(s))


def top(counter):
    return counter.most_common(1)[0][0] if counter else None


def ru_plural(n, one, few, many):
    if n % 10 == 1 and n % 100 != 11:
        return one
    if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14):
        return few
    return many


def ru_works(n):
    return ru_plural(n, "работа", "работы", "работ")


COUNT = {
    "de": lambda n: f"{n} Werke", "fr": lambda n: f"{n} œuvres", "es": lambda n: f"{n} obras",
    "pt-BR": lambda n: f"{n} obras", "ru": lambda n: f"{n} {ru_works(n)}", "ja": lambda n: f"{n}作",
    "zh": lambda n: f"{n} 部作品", "ko": lambda n: f"{n}편",
}
AND = {"de": " und ", "fr": " et ", "es": " y ", "pt-BR": " e ", "ru": " и "}
OTHERS = {"de": " und andere", "fr": " et al.", "es": " y otros", "pt-BR": " e outros", "ru": " и другие",
          "ja": "ほか", "zh": " 等", "ko": " 외"}
FURTHER = {
    "de": lambda n: f" und {n} weitere Autoren", "fr": lambda n: f" et {n} autres auteurs",
    "es": lambda n: f" y otros {n} autores", "pt-BR": lambda n: f" e mais {n} autores",
    "ru": lambda n: f" и ещё {n} {ru_plural(n, 'автор', 'автора', 'авторов')}", "ja": lambda n: f"ほか{n}名",
    "zh": lambda n: f" 等，另有 {n} 位作者", "ko": lambda n: f" 외 {n}명",
}
ENGLISHED = {
    "de": "{a} (englische Übersetzung von {x})", "fr": "{a} (traduction anglaise de {x})",
    "es": "{a} (traducción al inglés de {x})", "pt-BR": "{a} (tradução inglesa de {x})",
    "ru": "{a} (английский перевод {x})", "ja": "{a}（英訳{x}）", "zh": "{a}（{x} 英译）", "ko": "{a}(영어 번역 {x})",
}


def authors(a, lang):
    """The author part of a line under a title, as the page writes it in that language. Names stay as they are."""
    m = re.match(r"^(.+) \(English translation by (.+)\)$", a)
    if m:
        return ENGLISHED[lang].format(a=authors(m.group(1), lang), x=m.group(2))
    tail = ""
    m = re.search(r" and (\d+) further authors$", a)
    if m:
        a, tail = a[: m.start()], FURTHER[lang](int(m.group(1)))
    elif a.endswith(" and others"):
        a, tail = a[: -len(" and others")], OTHERS[lang]
    if tail:
        return ("、" if lang in ("ja", "zh") else ", ").join(a.split(", ")) + tail
    if " and " not in a:
        return a
    head, last = a.rsplit(" and ", 1)
    names = head.split(", ") + [last]
    if lang in ("ja", "zh"):
        return "と".join(names) if lang == "ja" and len(names) == 2 else "、".join(names)
    if lang == "ko":
        return ", ".join(names)
    return ", ".join(names[:-1]) + AND[lang] + names[-1]


DAY_LIST = re.compile(r"\bon ((?:\d{1,2}(?:, | and ))+\d{1,2}) ([A-Z][a-z]+ \d{4})\.")


def one_more_day(v, gone, old_en, old_tr):
    """The sentence that lists the days on which entries were checked, when all that changed in English is one
    more day at the end of the list (library-add.py writes it): the translation's own list goes on in its own
    way, «20. und 26.» becomes «20., 26. und 31.». None when it is not that, or when a day cannot be told from
    the sentence's other figures."""
    m = DAY_LIST.search(v)
    for o in gone if m else ():
        mo = DAY_LIST.search(old_en[o])
        if not mo or o not in old_tr or old_en[o].replace(mo.group(1), m.group(1)) != v:
            continue
        was, now = re.findall(r"\d+", mo.group(1)), re.findall(r"\d+", m.group(1))
        if now[:-1] != was or len(was) < 3:
            return None
        t, spans = old_tr[o], []
        for d in was:
            hits = list(re.finditer(r"(?<!\d)%s(?!\d)" % d, t))
            if len(hits) != 1 or (spans and hits[0].start() < spans[-1][1]):
                return None
            spans.append(hits[0].span())
        sep, conj = t[spans[-3][1]: spans[-2][0]], t[spans[-2][1]: spans[-1][0]]
        return t[: spans[-2][1]] + sep + was[-1] + conj + now[-1] + t[spans[-1][1]:]
    return None


def shelf_of_keys(page):
    """Message key -> the shelves it stands on, by the site's own extractor run on one shelf at a time."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import messages as M  # scripts/site/messages.py: what a key is

    out = collections.defaultdict(set)
    for m in re.finditer(r'<section class="lib-shelf" id="shelf-(\w)"', page):
        frag = page[m.start(): page.index("</section>", m.start()) + len("</section>")]
        for u in M.units(frag)[0]:
            out[u.key].add(m.group(1).upper())
    return out


class Learned:
    """What one language already does, shelf by shelf and on the whole page."""

    def __init__(self, old_en, tr, where):
        counter, by_shelf = collections.Counter, lambda: collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
        self.level, self.label, self.frame = by_shelf(), by_shelf(), by_shelf()
        self.level_all, self.label_all, self.frame_all = (collections.defaultdict(counter) for _ in range(3))
        self.g_prefix, self.g_sep, self.g_end = counter(), counter(), counter()
        for k, v in old_en.items():
            if k not in tr:
                continue
            t, shelves = tr[k], where.get(k, ())
            m = re.search(r" · <0>(%s)</0>$" % "|".join(LEVELS), v)
            mt = re.search(r"<0>(.*?)</0>$", t)
            if m and mt:
                self.level_all[m.group(1)][mt.group(1)] += 1
                for s in shelves:
                    self.level[s][m.group(1)][mt.group(1)] += 1
            me, ml = LABELLED.match(v), LABELLED.match(t)
            if me and ml and me.group(1) in LABELS and me.group(2) == " ":
                self.label_all[me.group(1)][ml.group(1)] += 1
                for s in shelves:
                    self.label[s][me.group(1)][ml.group(1)] += 1
                if me.group(1) == "Read" and tags(v) == ["0", "0", "1", "1"]:
                    frame = re.sub(r"<1>.*?</1>", "<1>§</1>", me.group(3))
                    body = re.sub(r"<1>.*?</1>", "<1>§</1>", ml.group(3))
                    self.frame_all[frame][body] += 1
                    for s in shelves:
                        self.frame[s][frame][body] += 1
            if v.startswith("Also on this shelf, filed elsewhere: "):
                self.g_prefix[t[: t.index("<0>")]] += 1
                self.g_end[t[t.rindex(">") + 1:]] += 1
                m2 = re.search(r"</1>(.*?)<2>", t)
                if m2:
                    self.g_sep[m2.group(1)] += 1

    def level_word(self, shelf, level):
        """The shelf's word for a reading level; if it has no work of that level, the word of the shelves that
        agree with it on the levels it has (they came from the same batch); else the page's."""
        if self.level[shelf][level]:
            return top(self.level[shelf][level])
        mine = {lv: top(c) for lv, c in self.level[shelf].items() if c}
        pool = collections.Counter()
        for other, levels in list(self.level.items()):
            theirs = {lv: top(c) for lv, c in levels.items() if c}
            common = [lv for lv in mine if lv in theirs]
            if other != shelf and common and all(mine[lv] == theirs[lv] for lv in common):
                pool.update(levels[level])
        return top(pool) or top(self.level_all[level])

    def label_word(self, shelf, label):
        return top(self.label[shelf][label]) or top(self.label_all[label])

    def read_line(self, shelf, english):
        """A link line with one link, in the wording its shelf already uses; None when the wording is new."""
        me = LABELLED.match(english)
        if tags(english) != ["0", "0", "1", "1"] or not me:
            return None
        link = re.search(r"<1>(.*?)</1>", english).group(1)
        frame = re.sub(r"<1>.*?</1>", "<1>§</1>", me.group(3))
        body = top(self.frame[shelf][frame]) or top(self.frame_all[frame])
        if body is None:
            m = re.match(r"^<1>§</1> \((.+)\)$", frame)
            like = "<1>§</1> (Springer)"
            known = top(self.frame[shelf][like]) or top(self.frame_all[like])
            if m and m.group(1) in BARE_NAMES and known:
                body = known.replace("Springer", m.group(1))
        if body is None:
            return None
        return f"<0>{self.label_word(shelf, 'Read')}</0> {body.replace('§', link)}"


def option(name):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else None


def main():
    site = Path(option("--site") or ROOT / "site")
    base, was = option("--base") or "HEAD", option("--old")  # --old DIR: the site as it was, where there is no git

    def old(path):
        if was:
            return (Path(was) / path).read_text(encoding="utf-8")
        return subprocess.run(["git", "-C", str(ROOT), "show", f"{base}:site/{path}"],
                              check=True, capture_output=True, text=True, encoding="utf-8").stdout

    write, merge, todo_path = "--write" in sys.argv, option("--merge"), option("--todo")
    en = json.loads((site / "i18n" / "en.json").read_text(encoding="utf-8"))
    old_en = json.loads(old("i18n/en.json"))
    where_old = shelf_of_keys(old("library.html"))
    where_new = shelf_of_keys((site / "library.html").read_text(encoding="utf-8"))
    new_keys = [k for k in en if k not in old_en]
    gone = [k for k in old_en if k not in en]
    todo, report, said, out = {}, collections.Counter(), [], {}

    for lang in LANGS:
        path = site / "i18n" / f"{lang}.json"
        tr = json.loads(path.read_text(encoding="utf-8"))
        old_tr = json.loads(old(f"i18n/{lang}.json"))
        given = json.loads((Path(merge) / f"{lang}.json").read_text(encoding="utf-8")) if merge and (Path(merge) / f"{lang}.json").exists() else {}
        learned = Learned(old_en, old_tr, where_old)
        g_prefix, g_sep, g_end = top(learned.g_prefix), top(learned.g_sep), top(learned.g_end)

        for k in new_keys:
            v = en[k]
            shelf = sorted(where_new.get(k, {""}))[0]
            got = None
            m = re.match(r"^(.+?) · ([^·<]+) · <0>(%s)</0>$" % "|".join(LEVELS), v)
            mc = re.match(r"^<0>([A-Z])</0><1>(\d+) works</1><2></2>$", v)
            if m:
                got = f"{authors(m.group(1), lang)} · {m.group(2)} · <0>{learned.level_word(shelf, m.group(3))}</0>"
                report["author line"] += 1
            elif mc:
                got = f"<0>{mc.group(1)}</0><1>{COUNT[lang](int(mc.group(2)))}</1><2></2>"
                report["shelf count"] += 1
            elif re.match(r"^<0>[A-Z]\d\d</0> <1>.*</1>$", v):
                got = v
                report["title"] += 1
            elif v.startswith("<0>Read</0> "):
                got = learned.read_line(shelf, v)
                report["link line"] += got is not None
            elif v.startswith("Also on this shelf, filed elsewhere: "):
                items = re.findall(r"<(\d+)>([A-Z]\d\d)</\1> <(\d+)>(.*?)</\3>", v)
                olds = [o for o in gone if old_en[o].startswith("Also on this shelf") and v.startswith(old_en[o][:-1] + ",") and o in old_tr]
                if olds:  # the shelf named some already: keep that sentence and go on in its own way
                    old_t = old_tr[max(olds, key=lambda o: len(old_en[o]))]
                    have = len(re.findall(r"<(\d+)>[A-Z]\d\d</\1>", old_t))
                    body, end = old_t[: old_t.rindex(">") + 1], old_t[old_t.rindex(">") + 1:]
                    sep = g_sep if have < 2 else re.search(r"</1>(.*?)<2>", old_t).group(1)
                    for a, wid, b, title in items[have:]:
                        body += f"{sep}<{a}>{wid}</{a}> <{b}>{title}</{b}>"
                    got = body + end
                else:
                    got = g_prefix + g_sep.join(f"<{a}>{wid}</{a}> <{b}>{title}</{b}>" for a, wid, b, title in items) + g_end
                report["also on this shelf"] += 1
            else:
                mt = re.match(r"^(\d+) works\b", v)
                olds = [o for o in gone if mt and re.sub(r"^\d+ works", "", old_en[o]) == re.sub(r"^\d+ works", "", v) and o in old_tr]
                if olds:  # the page's total: the same sentence with the new figure
                    n, before, t = int(mt.group(1)), re.match(r"^(\d+) works", old_en[olds[0]]).group(1), old_tr[olds[0]]
                    if t.count(before) != 1:
                        raise SystemExit(f"{lang}: the total {before} stands {t.count(before)} times in {t[:60]!r}")
                    got = re.sub(r"%s (работа|работы|работ)\b" % before, f"{n} {ru_works(n)}", t) if lang == "ru" else t.replace(before, str(n))
                    if str(n) not in got:
                        raise SystemExit(f"{lang}: the total was not written into {t[:60]!r}")
                    report["total"] += 1
                else:
                    got = one_more_day(v, gone, old_en, old_tr)
                    report["day of checking"] += got is not None
            if got is None and k in given:
                got = given[k]
                me, ml = LABELLED.match(v), LABELLED.match(got)
                if me and me.group(1) in LABELS:
                    if not ml:
                        raise SystemExit(f"{lang} {k}: the translation does not begin with its label\n  {got}")
                    want = learned.label_word(shelf, me.group(1))
                    if ml.group(1) != want:
                        said.append(f"{lang}, shelf {shelf}: the label «{ml.group(1)}» became «{want}», as on that shelf")
                        got = f"<0>{want}</0>{ml.group(2)}{ml.group(3)}"
                report["from a translator"] += 1
            if got is None:
                if k not in tr:
                    todo[k] = v
                continue
            if tags(got) != tags(v):
                raise SystemExit(f"{lang} {k}: the numbered tags differ\n  en: {v}\n  {lang}: {got}")
            tr[k] = got
        for k in gone:
            tr.pop(k, None)
        out[lang] = (path, tr, sum(1 for k in en if k not in tr), sum(1 for k in tr if k not in en))

    print(f"English: {len(new_keys)} new texts, {len(gone)} gone")
    print("by rule, in each language:", {k: v // len(LANGS) for k, v in report.items() if v} or "nothing")
    print("left for a translator:", len(todo))
    for line in sorted(set(said)):
        print("  ", line)
    if todo_path:
        Path(todo_path).write_text(json.dumps(todo, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for lang, (path, tr, missing, extra) in out.items():
        if write:  # the form scripts/site/i18n.py keeps a language in
            path.write_text(json.dumps(tr, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        print(f"  {lang}: {len(tr)} texts, {missing} missing, {extra} too many" + (" (written)" if write else ""))


if __name__ == "__main__":
    main()
