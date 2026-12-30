"""The site's words as messages, and pages rebuilt from them in another language.

The English pages at the root are the source: they are written and read as HTML, and nothing about them changes.
This module reads each page and finds its translatable units:
  - every innermost block of words (a paragraph, a list item, a heading, a cell, a button);
  - every visible attribute (alt, title, aria-label, placeholder, data-ask, data-tip, data-index);
  - the title, the description and the social-card tags;
  - the first argument of every t("...") in a script (js_messages).
Inline markup inside a unit becomes numbered placeholders, so a translation can reorder it:
  'Read <a href="x">the paper</a> now.'  ->  'Read <0>the paper</0> now.'
Code, keyboard keys, pictures and drawings inside a sentence are kept whole, as <1/>, and so is anything marked
translate="no" and the product's name ([data-os]); a block of only those is not a message at all.

A message's key is a short hash of its English text, so the same words share one translation wherever they appear,
and changed English is a new key: its old translation can never stand for new meaning.
"""
import hashlib
import html
import re
from html.parser import HTMLParser

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
BLOCK = {"address", "article", "aside", "blockquote", "body", "button", "caption", "dd", "details", "dialog", "div", "dl", "dt",
         "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "html", "label",
         "legend", "li", "main", "nav", "noscript", "ol", "option", "p", "section", "select", "summary", "table", "tbody", "td",
         "textarea", "tfoot", "th", "thead", "title", "tr", "ul", "head", "output"}
SKIP = {"script", "style", "template", "pre", "svg", "canvas", "math"}  # never words to translate
OPAQUE = {"code", "kbd", "samp", "img", "svg", "canvas", "input", "select", "textarea", "br", "wbr", "math", "var"}  # kept whole
ATTRS = ("alt", "title", "aria-label", "placeholder", "data-ask", "data-tip", "data-index")
META = {("name", "description"), ("property", "og:title"), ("property", "og:image:alt"), ("property", "og:description"), ("name", "twitter:title"), ("name", "twitter:description")}
WORD = re.compile(r"[^\W\d_]", re.U)  # a letter in any script
PLACE = re.compile(r"(</?\d+/?>)")


def key_of(text):
    return hashlib.sha1(text.encode()).hexdigest()[:10]


def norm(s):
    return re.sub(r"[ \t\r\n\f]+", " ", s).strip(" ")  # not \s: a no-break space is meant


class Node:
    __slots__ = ("tag", "attrs", "start", "inner", "end", "children", "parent")

    def __init__(self, tag, attrs, start, inner, parent):
        self.tag, self.attrs, self.start, self.inner, self.end = tag, attrs, start, inner, None
        self.children, self.parent = [], parent


class Tree(HTMLParser):
    """A tree of the page with each element's source offsets, so a translation is spliced into the original text."""

    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src = src
        self.lines = [0]
        for m in re.finditer("\n", src):
            self.lines.append(m.end())
        self.root = Node("#root", [], 0, 0, None)
        self.cur = self.root
        self.feed(src)
        self.close()
        while self.cur is not self.root:
            self.cur.end = len(src)
            self.cur = self.cur.parent

    def off(self):
        line, col = self.getpos()
        return self.lines[line - 1] + col

    def handle_starttag(self, tag, attrs):
        start = self.off()
        text = self.get_starttag_text()
        node = Node(tag, attrs, start, start + len(text), self.cur)
        self.cur.children.append(node)
        if tag in VOID or text.endswith("/>"):
            node.end = node.inner
        else:
            self.cur = node

    def handle_startendtag(self, tag, attrs):
        start = self.off()
        text = self.get_starttag_text()
        node = Node(tag, attrs, start, start + len(text), self.cur)
        node.end = node.inner
        self.cur.children.append(node)

    def handle_endtag(self, tag):
        n = self.cur
        while n is not self.root and n.tag != tag:
            n = n.parent
        if n is self.root:
            return  # a stray end tag
        here = self.off()
        while self.cur is not n:  # close anything left open inside it
            self.cur.end = here
            self.cur = self.cur.parent
        n.end = here  # the start of "</tag>"
        self.cur = n.parent

    def handle_data(self, data):
        self.cur.children.append(("#text", self.off(), self.off() + len(data)))

    def handle_entityref(self, name):
        o = self.off()
        self.cur.children.append(("#text", o, o + len(name) + 2))

    def handle_charref(self, name):
        o = self.off()
        self.cur.children.append(("#text", o, o + len(name) + 3))


def is_text(c):
    return isinstance(c, tuple)


def kept(node):
    """Kept as it is in every language: translate="no" (HTML's own switch), and the product's name, which brand.js
    writes into every [data-os]."""
    a = dict(node.attrs)
    return a.get("translate") == "no" or "data-os" in a


def has_words(src, node):
    for c in node.children:
        if is_text(c):
            if WORD.search(html.unescape(src[c[1]:c[2]])):
                return True
        elif c.tag not in SKIP and c.tag not in OPAQUE and not kept(c) and has_words(src, c):
            return True
    return False


def has_block(node):
    return any(not is_text(c) and c.tag not in SKIP and (c.tag in BLOCK or has_block(c)) for c in node.children)


class Unit:
    """One message: its key, its English text with placeholders, and how to put a translation back."""

    def __init__(self, src, node, kind, attr=None):
        self.node, self.kind, self.attr = node, kind, attr
        if kind == "attr":
            self.text = norm(html.unescape(dict(node.attrs)[attr]))
            self.slots = []
        else:
            self.slots = []  # (open source, close source) or (whole source, None)
            self.text = norm(self._flatten(src, node))
        self.key = key_of(self.text)

    def _flatten(self, src, node):
        out = []
        for c in node.children:
            if is_text(c):
                out.append(html.unescape(src[c[1]:c[2]]))  # messages are plain text; render() escapes
                continue
            if c.tag in OPAQUE or c.tag in SKIP or kept(c):
                i = len(self.slots)
                self.slots.append((src[c.start:self._outer_end(src, c)], None))
                out.append(f"<{i}/>")
            else:
                i = len(self.slots)
                close_start = c.end
                self.slots.append((src[c.start:c.inner], src[close_start:self._outer_end(src, c)]))
                out.append(f"<{i}>{self._flatten(src, c)}</{i}>")
        return "".join(out)

    @staticmethod
    def _outer_end(src, c):
        if c.tag in VOID or src[c.start:c.inner].endswith("/>"):
            return c.end
        m = re.match(r"</\s*%s\s*>" % re.escape(c.tag), src[c.end:], re.I)
        return c.end + (m.end() if m else 0)

    def render(self, translated):
        """The translated message, with this unit's own markup put back around its placeholders."""
        if self.kind == "attr":
            return html.escape(translated, quote=True)

        translated = "".join(t if PLACE.fullmatch(t) else html.escape(t, quote=False) for t in PLACE.split(translated))

        def back(m):
            i = int(m.group(1) or m.group(3))
            if m.group(3) is not None:  # <i/>
                return self.slots[i][0]
            return self.slots[i][0] + re.sub(r"<(\d+)>(.*?)</\1>|<(\d+)/>", back, m.group(2), flags=re.S) + self.slots[i][1]
        return re.sub(r"<(\d+)>(.*?)</\1>|<(\d+)/>", back, translated, flags=re.S)


def units(src):
    """Every translatable unit of a page, in source order, and every stray word outside one (which the check refuses)."""
    tree = Tree(src)
    found, stray = [], []

    def walk(node, in_head):
        for c in node.children:
            if is_text(c):
                continue
            if c.tag in SKIP or kept(c):
                continue
            for a in ATTRS:
                v = dict(c.attrs).get(a)
                if v and WORD.search(v):
                    found.append(Unit(src, c, "attr", a))
            if c.tag == "meta":
                d = dict(c.attrs)
                if any(d.get(k) == v for k, v in META) and d.get("content"):
                    found.append(Unit(src, c, "attr", "content"))
                continue
            if c.tag in OPAQUE and c.tag != "select":  # a menu standing by itself: each choice is a message
                continue
            # the innermost element that holds words and no block: a paragraph, or a link or label standing among blocks
            if has_words(src, c) and not has_block(c):
                found.append(Unit(src, c, "inner"))
                continue
            # words loose in a container, beside blocks, belong to no unit: the check refuses them
            for t in c.children:
                if is_text(t) and WORD.search(html.unescape(src[t[1]:t[2]])):
                    stray.append(norm(html.unescape(src[t[1]:t[2]]))[:80])
            walk(c, in_head or c.tag == "head")
    walk(tree.root, False)
    return found, stray


JS_T = re.compile(r"""\bt\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')""")


def js_messages(code):
    """The words a script writes: the first argument of every t("...") call, a plain string literal."""
    import json
    out = []
    code = re.sub(r"(?m)^\s*//.*$", "", code)  # examples in comments are not words on the page
    for m in JS_T.finditer(code):
        lit = m.group(1)
        if lit[0] == "'":
            lit = '"' + lit[1:-1].replace('\\\'', "'").replace('"', '\\"') + '"'
        out.append(json.loads(lit))
    return out


ORIGIN = "https://tlonix.com/"
ALT = re.compile(r"\n<!-- i18n: the same page in each language -->(?:\n<link rel=\"alternate\"[^>]*>)*")


def with_alternates(page, name, locales):
    """Links from a page to itself in every language (none while the site has one), after its og:url."""
    page = ALT.sub("", page)
    if len(locales) < 2:
        return page
    links = [f'<link rel="alternate" hreflang="{l["code"]}" href="{ORIGIN}{"" if l["code"] == "en" else l["code"] + "/"}{name}">' for l in locales]
    links.append(f'<link rel="alternate" hreflang="x-default" href="{ORIGIN}{name}">')
    block = "\n<!-- i18n: the same page in each language -->\n" + "\n".join(links)
    m = re.search(r'<meta property="og:url"[^>]*>(?:\n<link rel="canonical"[^>]*>)?', page) or re.search(r"<title>.*?</title>", page)
    return page[:m.end()] + block + page[m.end():]


def translate_page(src, msgs, lang, dir_, locale, name):
    """The page in another language: every unit replaced by its translation (English where none exists yet), the
    <html> element's lang and dir set, and links rewritten for a page that lives one folder down."""
    found, _ = units(src)
    edits, tags = [], {}
    for u in found:
        t = msgs.get(u.key)
        if t is None:
            continue
        if u.kind == "attr":
            n = u.node
            # a tag can carry two of them (a search field's label and its hint): both go into one edit
            tag = tags.get((n.start, n.inner), src[n.start:n.inner])
            tags[n.start, n.inner] = re.sub(r'(\s%s\s*=\s*)("[^"]*"|\'[^\']*\')' % re.escape(u.attr), lambda m: f'{m.group(1)}"{u.render(t)}"', tag, count=1)
        else:
            edits.append((u.node.inner, u.node.end, u.render(t)))
    edits += [(start, end, new) for (start, end), new in tags.items()]
    # attribute edits on a tag inside a replaced unit are already in that unit's slots: apply in order, never overlap
    edits.sort(key=lambda e: (e[0], -e[1]))
    out, last = [], 0
    for s_, e, new in edits:
        if s_ < last:
            continue
        out.append(src[last:s_]); out.append(new); last = e
    out.append(src[last:])
    page = "".join(out)
    page = re.sub(r'<html lang="[^"]*"', f'<html lang="{lang}" dir="{dir_}" data-locale="{locale}"', page, count=1)
    page = page.replace(f'<meta property="og:url" content="{ORIGIN}{name}">', f'<meta property="og:url" content="{ORIGIN}{locale}/{name}">', 1)
    # each language's page is its own address, not a copy of the English one
    page = page.replace(f'<link rel="canonical" href="{ORIGIN}{name}">', f'<link rel="canonical" href="{ORIGIN}{locale}/{name}">', 1)
    # the script words, before any script that uses them (defer keeps the order)
    page = re.sub(r'(<script src="js/common\.js" defer></script>)', f'<script src="{locale}/messages.js" defer></script>\n\\1', page, count=1)
    return relink(page, locale, name)


ASSET = re.compile(r"^(?:css|js|img|fonts|audio|data|worlds)/|^[\w.-]+\.(?:css|js|xml|txt|svg|png|webp|jpg|woff2|mp3|json)$")


def relink(page, locale, name):
    """One folder down, with <base href="../"> so every script, style and fetch still finds the shared files; page
    links and in-page anchors point back into this language's folder."""
    page = page.replace("<head>", '<head>\n<base href="../">', 1)

    def fix(m):
        attr, q, url = m.group(1), m.group(2), m.group(3)
        if re.match(r"^(?:[a-z][a-z0-9+.-]*:|//|/)", url, re.I) or ASSET.match(url):
            return m.group(0)
        if url.startswith("#"):
            return f"{attr}={q}{locale}/{name}{url}{q}"
        if re.match(r"^[\w.-]+\.html(?:#.*)?$", url):
            return f"{attr}={q}{locale}/{url}{q}"
        return m.group(0)
    # a drawing used from this very page (<use href="#…">) is found by its bare name, whatever the base
    return re.sub(r'(?<!<use )\b(href)=(["\'])([^"\']*)\2', fix, page)
