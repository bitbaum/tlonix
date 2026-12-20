/* Vendored by tools/vendor/build-kits.sh. Do not edit by hand.
 * @bitbaum/langkit 0.3.0 (sha512-Pn7lMz+nTrom6dUL4ZSONGPcIgk7Rwl1Ntz7J5iF1wfbFeEOam8gNtJWOn5mPtlRa7RK6kKTnwYPsEr7fZcxbQ==) MIT, https://github.com/bitbaum/langkit: dist/format.global.js as published.
 * Its licence text: js/vendor/kits.LICENSE.txt. Exposed as window.langkit; js/common.js builds t() from it. */
/*! @bitbaum/langkit 0.3.0 format.global.js, MIT */
(function (root) {
  "use strict";
/**
 * One ICU message formatted with nothing but `Intl`: for a static page, a
 * plain-JS widget or a build script, where next-intl's runtime is not there.
 *
 * It reads the same messages use-intl reads (arguments, `plural` with `=n`,
 * `offset` and `#`, `selectordinal`, `select`, `number`, `date`, `time`,
 * quoting with `'`, `<tags>`), and one thing use-intl does not: numbered
 * placeholders, `<0>…</0>` and `<1/>`, the shape of messages extracted from
 * HTML (react-i18next's `<Trans>` writes them too). Where both read a message
 * they format it the same: `test/format.test.js` runs one table through both.
 *
 * No imports, so `dist/format.js` is the whole thing; `dist/format.global.js`
 * is the same code for a `<script>` tag, as `langkit.format` and
 * `langkit.createFormatter`.
 *
 * The result is text. A tag with a function value becomes what the function
 * returns; a tag without one is kept as written, around its formatted words.
 * Escape values before putting the result into `innerHTML`.
 */
const NAME = /[^\s{}<>,#'=:/]+/y;
// A tag is `<name>`, `</name>` or `<name/>`; a number is a name here. Any
// other `<` is a character ("a <3 b", "x < y").
const OPEN = /<([A-Za-z0-9][\w.-]*)\s*(\/?)>/y;
const CLOSE = /<\/([A-Za-z0-9][\w.-]*)\s*>/y;
const WORD = /[A-Za-z]+/y;
const KEY = /=?-?\d+(?:\.\d+)?|[^\s{}]+/y;
const SPACE = /\s*/y;
/** The parts of one ICU message. Throws a SyntaxError naming where it broke. */
function parseMessage(src) {
    let i = 0;
    const fail = (what) => {
        throw new SyntaxError(`langkit: ${what} at ${i} in "${src}"`);
    };
    const match = (re) => {
        re.lastIndex = i;
        const m = re.exec(src);
        if (!m)
            return "";
        i += m[0].length;
        return m[0];
    };
    const peek = (re) => {
        re.lastIndex = i;
        return re.exec(src);
    };
    const space = () => match(SPACE);
    const expect = (ch) => {
        if (src[i] !== ch)
            fail(`expected "${ch}"`);
        i++;
    };
    const message = (depth, inPlural, closing) => {
        const parts = [];
        const text = (value, start) => {
            const last = parts[parts.length - 1];
            if (last?.kind === "text") {
                last.value += value;
                last.end = i;
            }
            else
                parts.push({ kind: "text", value, start, end: i });
        };
        while (i < src.length) {
            const start = i;
            const c = src[i];
            const next = src[i + 1];
            if (c === "}" && depth > 0)
                break;
            if (c === "{") {
                parts.push(argument(depth));
            }
            else if (c === "#" && inPlural) {
                i++;
                parts.push({ kind: "pound", start, end: i });
            }
            else if (c === "<" && peek(CLOSE)) {
                const [whole, name] = peek(CLOSE);
                if (closing === undefined)
                    fail(`</${name}> closes nothing`);
                if (name !== closing)
                    fail(`expected </${closing}>`);
                i += whole.length;
                return parts;
            }
            else if (c === "<" && peek(OPEN)) {
                const [whole, name = "", self] = peek(OPEN);
                i += whole.length;
                if (self)
                    parts.push({ kind: "void", name, start, end: i });
                else {
                    const children = message(depth + 1, inPlural, name);
                    parts.push({ kind: "tag", name, children, start, end: i });
                }
            }
            else if (c === "'" && next === "'") {
                i += 2;
                text("'", start);
            }
            else if (c === "'" &&
                next !== undefined &&
                ("{}<>".includes(next) || (next === "#" && inPlural))) {
                // Quoted: literal up to the next lone apostrophe ('' inside is one).
                i++;
                let value = "";
                while (i < src.length) {
                    if (src[i] === "'" && src[i + 1] === "'") {
                        value += "'";
                        i += 2;
                    }
                    else if (src[i] === "'") {
                        i++;
                        break;
                    }
                    else
                        value += src[i++];
                }
                text(value, start);
            }
            else {
                i++;
                text(c, start);
            }
        }
        if (closing !== undefined)
            fail(`<${closing}> is never closed`);
        return parts;
    };
    const argument = (depth) => {
        const start = i;
        i++;
        space();
        const name = match(NAME);
        if (!name)
            fail("an argument without a name");
        space();
        if (src[i] === "}") {
            i++;
            return { kind: "arg", name, start, end: i };
        }
        expect(",");
        space();
        const type = match(WORD);
        space();
        if (type === "number" || type === "date" || type === "time") {
            let style;
            if (src[i] === ",") {
                i++;
                const close = src.indexOf("}", i);
                if (close < 0)
                    fail(`{${name}} is never closed`);
                style = src.slice(i, close).trim();
                i = close;
            }
            expect("}");
            return { kind: "arg", name, type, style, start, end: i };
        }
        if (type !== "plural" && type !== "selectordinal" && type !== "select") {
            return fail(`"${type}" is not an argument type`);
        }
        expect(",");
        space();
        let offset = 0;
        if (type !== "select" && src.startsWith("offset:", i)) {
            i += "offset:".length;
            space();
            offset = Number(match(/\d+/y));
            space();
        }
        const options = {};
        while (src[i] !== "}") {
            if (i >= src.length)
                fail(`{${name}} is never closed`);
            const key = match(KEY);
            if (!key)
                fail("an option without a name");
            space();
            expect("{");
            options[key] = message(depth + 1, type !== "select");
            expect("}");
            space();
        }
        i++;
        if (!options.other)
            fail(`{${name}, ${type}} has no "other"`);
        const end = i;
        return type === "select"
            ? { kind: "select", name, options, start, end }
            : { kind: "plural", name, ordinal: type === "selectordinal", offset, options, start, end };
    };
    return message(0, false);
}
const cache = new Map();
const intl = new Map();
function cached(key, make) {
    let found = intl.get(key);
    if (!found)
        intl.set(key, (found = make()));
    return found;
}
const numbers = (locale, style) => cached(`n|${locale}|${style ?? ""}`, () => new Intl.NumberFormat(locale, style === "integer"
    ? { maximumFractionDigits: 0 }
    : style === "percent"
        ? { style: "percent" }
        : {}));
// The styles ICU (and intl-messageformat) mean by short, medium, long, full.
const DATE = {
    short: { month: "numeric", day: "numeric", year: "2-digit" },
    medium: { month: "short", day: "numeric", year: "numeric" },
    long: { month: "long", day: "numeric", year: "numeric" },
    full: { weekday: "long", month: "long", day: "numeric", year: "numeric" },
};
const TIME = {
    short: { hour: "numeric", minute: "numeric" },
    medium: { hour: "numeric", minute: "numeric", second: "numeric" },
    long: { hour: "numeric", minute: "numeric", second: "numeric", timeZoneName: "short" },
    full: { hour: "numeric", minute: "numeric", second: "numeric", timeZoneName: "short" },
};
// Own keys only: a select value of "constructor" is not Object.prototype's.
const option = (options, key) => Object.hasOwn(options, key) ? options[key] : undefined;
function render(src, parts, values, locale, options, count) {
    let out = "";
    for (const part of parts) {
        if (part.kind === "text") {
            out += part.value;
            continue;
        }
        if (part.kind === "pound") {
            out += count === undefined ? "#" : numbers(locale).format(count);
            continue;
        }
        const given = Object.hasOwn(values, part.name);
        const value = given ? values[part.name] : undefined;
        if (part.kind === "tag") {
            const inner = render(src, part.children, values, locale, options, count);
            out += typeof value === "function" ? value(inner) : `<${part.name}>${inner}</${part.name}>`;
            continue;
        }
        if (part.kind === "void") {
            out +=
                typeof value === "function"
                    ? value("")
                    : value === undefined || value === null
                        ? `<${part.name}/>`
                        : String(value);
            continue;
        }
        // A value that was not given shows the argument as written, never "undefined".
        if (!given || typeof value === "function") {
            out += src.slice(part.start, part.end);
            continue;
        }
        if (part.kind === "arg") {
            if (part.type === "number") {
                out += numbers(locale, part.style).format(Number(value));
            }
            else if (part.type === "date" || part.type === "time") {
                const styles = part.type === "date" ? DATE : TIME;
                const style = styles[part.style ?? ""] ?? (part.type === "date" ? {} : TIME.medium);
                const key = `d|${locale}|${part.type}|${part.style ?? ""}|${options.timeZone ?? ""}`;
                const dates = cached(key, () => new Intl.DateTimeFormat(locale, { ...style, timeZone: options.timeZone }));
                out += dates.format(value instanceof Date ? value : new Date(value));
            }
            else {
                // As intl-messageformat: a string or number as written, anything else falsy as nothing.
                const kept = ["string", "number", "bigint"].includes(typeof value) || value;
                out += kept ? String(value) : "";
            }
            continue;
        }
        if (part.kind === "select") {
            const chosen = option(part.options, String(value)) ?? part.options.other;
            out += render(src, chosen, values, locale, options, count);
            continue;
        }
        const n = Number(value);
        let chosen = option(part.options, `=${n}`);
        if (!chosen) {
            const type = part.ordinal ? "ordinal" : "cardinal";
            const rules = cached(`p|${locale}|${type}`, () => new Intl.PluralRules(locale, { type }));
            chosen = option(part.options, rules.select(n - part.offset)) ?? part.options.other;
        }
        out += render(src, chosen, values, locale, options, n - part.offset);
    }
    return out;
}
/**
 * `message` formatted in `locale` with `values`.
 *
 * Throws a SyntaxError when the message is not ICU; a value not given is
 * shown as the argument was written (`{name}`), so a gap is visible, not
 * "undefined".
 */
function format(message, values = {}, locale = "en", options = {}) {
    let parts = cache.get(message);
    if (!parts)
        cache.set(message, (parts = parseMessage(message)));
    return render(message, parts, values, locale, options);
}
/**
 * `t(key, values)` for a page: looks `key` up in `messages`, falls back to
 * the key itself, and never throws (a broken message is shown as written and
 * reported to `onError`).
 */
function createFormatter(options) {
    const { locale, messages = {}, onError, ...rest } = options;
    const lookup = (key) => {
        const flat = messages[key];
        if (typeof flat === "string")
            return flat;
        let node = messages;
        for (const step of key.split(".")) {
            node = typeof node === "object" ? node[step] : undefined;
        }
        return typeof node === "string" ? node : undefined;
    };
    return (key, values = {}) => {
        const message = lookup(key) ?? key;
        try {
            return format(message, values, locale, rest);
        }
        catch (error) {
            onError?.(error, key);
            return message;
        }
    };
}
  root.langkit = Object.assign(root.langkit || {}, { parseMessage, format, createFormatter });
})(typeof globalThis !== "undefined" ? globalThis : self);
