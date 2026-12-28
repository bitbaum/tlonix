"""One thing with a mailbox, over IMAP and SMTP, and then this program ends.

One line of JSON comes in (with the password: never in the arguments, where
other programs could see it), one line of JSON goes out. Nothing is marked as
read, moved or deleted: a mailbox is opened read-only, except to put a draft
in. Called by mail.mjs; tried in test/mail.test.mjs with a stand-in mailbox.
"""

import email
import email.policy
import email.utils
import html
import imaplib
import json
import re
import smtplib
import ssl
import sys
import time
from email.message import EmailMessage

WAIT = 25
MOST = 12_000  # letters of one mail
BIG = 3_000_000  # bytes: beyond this only the beginning is fetched
UID = re.compile(r"[0-9]{1,12}")


class Said(Exception):
    """In words for the person."""


def tls(at):
    """Certificates are checked, always; only a program on this very computer (Proton's) signs its own."""
    c = ssl.create_default_context()
    if at["host"] == "127.0.0.1":
        c.check_hostname = False
        c.verify_mode = ssl.CERT_NONE
    return c


def box(j):
    at = j["imap"]
    how = at.get("tls", "tls")
    if how == "none" and at["host"] != "127.0.0.1":
        raise Said("that mailbox would be read without encryption")
    if how == "tls":
        m = imaplib.IMAP4_SSL(at["host"], at["port"], ssl_context=tls(at), timeout=WAIT)
    else:
        m = imaplib.IMAP4(at["host"], at["port"], timeout=WAIT)
        if how == "starttls":
            m.starttls(tls(at))
    try:
        m.login(j.get("reader") or j["user"], j["password"])
    except imaplib.IMAP4.error as e:
        raise Said("the mailbox did not take that address and password") from e
    return m


def ok(r, what):
    if r[0] != "OK":
        raise Said(f"the mailbox did not {what}")
    return r[1]


def folders(m):
    """{ what it is for: its name }, by the marks most mailboxes give (RFC 6154)."""
    out = {}
    for line in ok(m.list(), "list its folders"):
        if not isinstance(line, bytes):
            continue
        f = re.match(rb'\((?P<marks>[^)]*)\) (?:"[^"]*"|NIL) (?P<name>.+)$', line)
        if not f:
            continue
        for mark in (b"\\All", b"\\Drafts", b"\\Sent"):
            if mark.lower() in f["marks"].lower():
                out.setdefault(mark[1:].decode().lower(), f["name"].decode("ascii", "replace"))
    return out


def one_line(v, most=300):
    return re.sub(r"\s+", " ", str(v or "")).strip()[:most]


def words_of(msg):
    part = msg.get_body(preferencelist=("plain", "html"))
    if part is None:
        return ""
    try:
        t = part.get_content()
    except (LookupError, UnicodeError):
        t = (part.get_payload(decode=True) or b"").decode("utf-8", "replace")
    if part.get_content_type() == "text/html":
        t = re.sub(r"(?is)<(style|script|head)\b.*?</\1>", " ", t)
        t = re.sub(r"(?i)<(br|/p|/div|/tr|/li|/h[1-6])\b[^>]*>", "\n", t)
        t = html.unescape(re.sub(r"(?s)<[^>]+>", " ", t))
    t = re.sub(r"[ \t\xa0]+", " ", t.replace("\r", ""))
    return re.sub(r"\n\s*\n\s*\n+", "\n\n", t).strip()


def head(msg, uid, flags=b""):
    return {
        "id": uid,
        "from": one_line(msg["from"]),
        "to": one_line(msg["to"]),
        "subject": one_line(msg["subject"]),
        "date": one_line(msg["date"], 60),
        "unread": b"\\Seen" not in flags,
    }


def parts_of(answer):
    """[(uid, flags, bytes)] of a FETCH."""
    out = []
    for i, x in enumerate(answer):
        if isinstance(x, tuple):
            after = answer[i + 1] if i + 1 < len(answer) and isinstance(answer[i + 1], bytes) else b""
            said = x[0] + b" " + after
            uid = re.search(rb"UID (\d+)", said)
            flags = re.search(rb"FLAGS \(([^)]*)\)", said)
            if uid:
                out.append((uid[1].decode(), flags[1] if flags else b"", x[1]))
    return out


def day(days):
    # Not strftime: the month has to be in English.
    t = time.gmtime(time.time() - days * 86400)
    return f"{t.tm_mday:02d}-{'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()[t.tm_mon - 1]}-{t.tm_year}"


def look(m, j):
    ok(m.select("INBOX", readonly=True), "open the inbox")
    ask = []
    # Everything in a search is either ours or a literal: nobody's words become a command.
    words = one_line(j.get("words"), 200)
    sender = one_line(j.get("from"), 200)
    if j.get("unread"):
        ask.append("UNSEEN")
    if j.get("days"):
        ask += ["SINCE", day(min(max(int(j["days"]), 1), 3650))]
    for key, v in (("FROM", sender), ("TEXT", words)):
        if v:
            ask += [key, '"' + v.replace("\\", "\\\\").replace('"', '\\"') + '"']
    line = " ".join(ask or ["ALL"])
    if line.isascii():
        found = ok(m.uid("SEARCH", *(ask or ["ALL"])), "search")
    else:
        # One literal is all imaplib sends: the words, or else the sender.
        last = words if words else sender
        rest = ask[:-2]
        if not " ".join(rest).isascii():
            raise Said("search for the sender or for the words, not both, when they have special letters")
        m.literal = last.encode()
        found = ok(m.uid("SEARCH", "CHARSET", "UTF-8", *rest, "TEXT" if words else "FROM"), "search")
    uids = (found[0] or b"").split()
    n = min(max(int(j.get("most") or 10), 1), 25)
    newest = [u.decode() for u in uids[-n:]]
    if not newest:
        return {"mails": [], "all": 0}
    got = ok(m.uid("FETCH", ",".join(newest), "(UID FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])"), "show them")
    mails = {u: head(email.message_from_bytes(b, policy=email.policy.default), u, f) for u, f, b in parts_of(got)}
    return {"mails": [mails[u] for u in reversed(newest) if u in mails], "all": len(uids)}


def fetch(m, uid):
    if not UID.fullmatch(str(uid)):
        raise Said("that is no mail of a list")
    ok(m.select("INBOX", readonly=True), "open the inbox")
    got = parts_of(ok(m.uid("FETCH", str(uid), f"(UID FLAGS BODY.PEEK[]<0.{BIG}>)"), "show it"))
    if not got:
        raise Said("that mail is not in the inbox any more")
    return got[0][0], got[0][1], email.message_from_bytes(got[0][2], policy=email.policy.default)


def read(m, j):
    uid, flags, msg = fetch(m, j["id"])
    t = words_of(msg)
    files = [one_line(p.get_filename(), 120) for p in msg.iter_attachments() if p.get_filename()]
    return {**head(msg, uid, flags), "text": t[:MOST], **({"cut": True} if len(t) > MOST else {}), **({"files": files[:20]} if files else {})}


def written(j, answered=None):
    msg = EmailMessage(policy=email.policy.SMTP)
    msg["From"] = j["address"]
    to = [a for _, a in email.utils.getaddresses([str(x) for x in j["to"]])]
    if not to or any(not re.fullmatch(r"[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+", a) for a in to):
        raise Said("one of the addresses is no address")
    msg["To"] = ", ".join(to)
    msg["Subject"] = one_line(j.get("subject"))
    msg["Date"] = email.utils.localtime()
    msg["Message-ID"] = email.utils.make_msgid(domain=j["address"].rsplit("@", 1)[-1])
    if answered is not None and answered["message-id"]:
        ident = one_line(answered["message-id"], 900)
        msg["In-Reply-To"] = ident
        msg["References"] = one_line(f"{answered['references'] or ''} {ident}", 3000)
    msg.set_content(str(j.get("text") or ""))
    return msg, to


def draft(m, j):
    msg, _ = written(j, fetch(m, j["answers"])[2] if j.get("answers") else None)
    name = folders(m).get("drafts")
    if not name:
        raise Said("the mailbox does not say where its drafts are")
    ok(m.append(name, "(\\Draft)", imaplib.Time2Internaldate(time.time()), msg.as_bytes()), "keep the draft")
    return {"kept": True}


def send(j):
    answered = None
    if j.get("answers"):
        m = box(j)
        try:
            answered = fetch(m, j["answers"])[2]
        finally:
            bye(m)
    msg, to = written(j, answered)
    at = j["smtp"]
    how = at.get("tls", "tls")
    if how == "none" and at["host"] != "127.0.0.1":
        raise Said("that mail would be sent without encryption")
    s = smtplib.SMTP_SSL(at["host"], at["port"], context=tls(at), timeout=WAIT) if how == "tls" else smtplib.SMTP(at["host"], at["port"], timeout=WAIT)
    try:
        if how == "starttls":
            s.starttls(context=tls(at))
        try:
            s.login(j["user"], j["password"])
        except smtplib.SMTPAuthenticationError as e:
            raise Said("the mail server did not take that address and password") from e
        refused = s.send_message(msg, to_addrs=to)
    finally:
        try:
            s.quit()
        except (smtplib.SMTPException, OSError):
            pass
    return {"sent": True, **({"refused": sorted(refused)} if refused else {})}


def bye(m):
    try:
        m.logout()
    except (imaplib.IMAP4.error, OSError):
        pass


def main():
    j = json.loads(sys.stdin.readline())
    try:
        if j["do"] == "send":
            out = send(j)
        else:
            m = box(j)
            try:
                out = {"look": look, "read": read, "draft": draft, "check": lambda m, j: {"ok": True}}[j["do"]](m, j)
            finally:
                bye(m)
    except Said as e:
        out = {"error": str(e)}
    except ssl.SSLCertVerificationError:
        out = {"error": "the mail server could not prove who it is, so nothing was sent to it"}
    except (OSError, imaplib.IMAP4.error, smtplib.SMTPException) as e:
        out = {"error": f"the mail server did not answer as it should ({type(e).__name__})"}
    print(json.dumps(out))


if __name__ == "__main__":
    main()
