"""Asking Virgil from the terminal, only when asked to.

    tlonix ask WHAT YOU WANT TO KNOW        a pipe goes along: journalctl -b -p err | tlonix ask what is wrong
    tlonix ask --about FILE …               a file goes along: a text, a PDF, a picture, or what is in a folder
    tlonix explain                          the last command that failed in this terminal
    tlonix explain crash [PROGRAM]          the last program that crashed

The words go to the model the person chose in Virgil and to no other. What is
sent is said (ask) or shown whole and waits for a yes (explain). Nothing is
changed from here: a change waits in Virgil's window for the person's yes.
"""

import base64
import json
import mimetypes
import os
import re
import subprocess
import sys

from . import virgil

FILES = 4  # at once (the same place)
PICTURE = 4_500_000  # bytes, before it is packed for the way
PICTURES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
MOST = 100_000  # what he takes in one file (guide/server/model/attachments.mjs)
BUSY, NO_VIRGIL, NO_MODEL = 3, 4, 5

_SECRETS = [
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S), "[taken out]"),
    (re.compile(r"\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bglpat-[\w-]{16,}|\bxox[abprs]-[\w-]{10,}|\bAKIA[A-Z0-9]{16}\b|\bAIza[\w-]{30,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*"), "[taken out]"),
    (re.compile(r"(\b[a-z][a-z0-9+.-]{0,20}://[^\s:/@]{0,200}:)[^\s@/]+(?=@)", re.I), r"\1[taken out]"),
    (re.compile(r"(\bauthorization\b\W{1,4}(?:bearer|basic|token)?\s*)[^\s\"']+", re.I), r"\1[taken out]"),
    (re.compile(r"((?:pass(?:word|wd|phrase)?|secret|token|api[-_]?key|access[-_]?key|psk)\w*[\"']?\s*[=:]\s*[\"']?)(?!\[taken out\])[^\s\"',;]+", re.I), r"\1[taken out]"),
    (re.compile(r"(--?(?:password|passwd|token|secret|api-key)\s+)(?!\[taken out\])[^\s\"']+", re.I), r"\1[taken out]"),
]


def without_secrets(text):
    """The text without what looks like a password or a key, and how many there were."""
    n = 0
    for pattern, instead in _SECRETS:
        text, k = pattern.subn(instead, text)
        n += k
    return text, n


def who(models):
    """Which model answers, and where the words go. None when there is none."""
    own, pick, kept = models.get("own"), models.get("pick") or "", models.get("given") or []
    if own:
        name = next((v["label"] for v in models.get("vendors", []) if v["id"] == own["vendor"]), own["vendor"])
        return f"{name} ({own['model']}), online, with your key"
    if pick.startswith("local:"):
        return f"{pick[6:]}, on this computer"
    if pick:
        return f"Claude ({pick}), online, with your account"
    where = {
        "ollama": lambda m: f"{m}, on this computer",
        "openai-compat": lambda m: f"{m}, at the address in your configuration",
        "api-key": lambda m: f"{m} at Anthropic, online, with your key",
        "claude-cli": lambda m: "Claude, online, with your account",
    }
    names = [where[g["kind"]](g.get("model", "")) for g in kept if g.get("kind") in where]
    # He goes on to the next when one cannot answer, so all of them are said.
    return "; if that cannot answer, ".join(names) or None


def say(text):
    print(text, file=sys.stderr, flush=True)


def turn(words, files, as_json=False, out=sys.stdout):
    """One question to Virgil and what came of it. Returns the exit code."""
    before = {p["id"] for p in virgil.call("GET", "/api/system").get("proposals", [])}
    tried = virgil.call("GET", "/api/pending").get("sentence", "")
    done, wrote = {}, False
    live = out.isatty() and not as_json
    events = virgil.stream("/api/ask", {"text": words, "attachments": files})
    try:
        for event, data in events:
            if event == "refused":
                busy = "still answering" in data["message"]
                say("Virgil is still answering something else. Ask again in a moment." if busy else data["message"])
                return BUSY if busy else 1
            if event == "error":
                say(f"No answer: {virgil.plain(data.get('message', ''))}")
                return 1
            if event == "text" and live:
                out.write(virgil.plain(data.get("text", "")))
                out.flush()
                wrote = True
            if event == "done":
                done = data
    except KeyboardInterrupt:
        try:
            virgil.call("POST", "/api/stop", {}, timeout=5)
        except (virgil.NotRunning, virgil.Refused):
            pass
        say("\nStopped.")
        return 130
    if not done.get("ok"):
        if wrote:
            print(file=out)
        say(f"No answer: {virgil.plain(done.get('error') or 'Virgil stopped before he was done.')}")
        return 1
    waiting = [p["sentence"] for p in virgil.call("GET", "/api/system").get("proposals", []) if p["id"] not in before]
    now = virgil.call("GET", "/api/pending").get("sentence", "")
    now = now if now != tried else ""
    answer = virgil.plain(done.get("text") or "")
    if as_json:
        print(json.dumps({"answer": answer, "waitingForYes": waiting, "triedNow": now or None}, ensure_ascii=False), file=out)
        return 0
    if not wrote:
        print(answer, file=out)
    else:
        print(file=out)
        if done.get("corrected"):  # something he had said was not so; the window replaces it, here it is said again
            print(f"\nCorrected:\n{answer}", file=out)
    for sentence in waiting:
        say(f"Waiting for your yes in Virgil (Meta+Space): {virgil.plain(sentence)}")
    if now:
        say(f"To try, not kept yet: {virgil.plain(now)}\n  Keep it: tlonix-guide keep    Put it back: tlonix-guide undo")
    return 0


def _file(name, text):
    """A text for him, without secrets, cut to what he takes, and what to say about it."""
    text, hidden = without_secrets(virgil.plain(text))
    notes = []
    if hidden:
        notes.append(f"{hidden} thing{'s' if hidden > 1 else ''} that looked like a password or key taken out")
    if len(text) > MOST:
        notes.append(f"only the last {MOST:,} characters")
        text = text[-MOST:]
    return {"kind": "text", "name": name, "content": text}, notes


def _piped(most=1 << 20):
    """What comes through the pipe, whatever bytes it is; of a very long one the end, which is all he takes."""
    if sys.stdin.isatty():
        return ""
    end = b""
    while piece := sys.stdin.buffer.read(1 << 20):
        end += piece
        if len(end) > 2 * most:
            end = end[-most:]
    return end.decode("utf-8", "replace")


class Not(Exception):
    """This file cannot go along, and why."""


def _folder(path):
    lines = []
    for e in sorted(os.scandir(path), key=lambda e: e.name)[:500]:
        try:
            lines.append(f"{e.name}/" if e.is_dir() else f"{e.name}  {e.stat().st_size:,} bytes")
        except OSError:  # (a link to nothing)
            lines.append(e.name)
    return "What is in this folder, by name:\n" + "\n".join(lines) + "\n"


def from_disk(path):
    """A file as he takes it, and what to say about it. Only read, and never a device or a pipe."""
    name = os.path.basename(os.path.abspath(path)) or "/"
    try:
        if os.path.isdir(path):
            return _file(name, _folder(path))
        if not os.path.isfile(path):
            raise Not(f"{path} is not a file or a folder.")
        kind, size = mimetypes.guess_type(path)[0], os.path.getsize(path)
        if kind in PICTURES:
            if size > PICTURE:
                raise Not(f"{name} is a large picture ({size / 1e6:.0f} MB); 4.5 MB can go along.")
            with open(path, "rb") as f:
                return {"kind": "image", "name": name, "mimeType": kind, "dataBase64": base64.b64encode(f.read()).decode()}, []
        if kind == "application/pdf":
            try:
                r = subprocess.run(["pdftotext", "-q", "-l", "200", "--", os.path.abspath(path), "-"], capture_output=True, timeout=60)
            except (OSError, subprocess.TimeoutExpired):
                raise Not(f"The text of {name} cannot be read here.")
            text = r.stdout.decode("utf-8", "replace")
            if not text.strip():
                raise Not(f"{name} has no text in it that can be read: it may be a scan, or locked.")
            return _file(name, text)
        with open(path, "rb") as f:
            start = f.read(8192)
            if b"\0" in start:
                raise Not(f"{name} is neither a text nor a picture he can look at.")
            if size > 2 * MOST * 4:
                f.seek(-2 * MOST * 4, os.SEEK_END)
                start = b""
            return _file(name, (start + f.read()).decode("utf-8", "replace"))
    except OSError as e:
        raise Not(f"{name} cannot be read: {e.strerror}.")


def window(paths):
    """The files in Virgil's window, with the question still to be written. Nothing is sent yet."""
    try:
        if not paths:
            raise Not("Which file?")
        if len(paths) > FILES:
            raise Not(f"At most {FILES} files at once.")
        virgil.call("POST", "/api/say", {"attachments": [from_disk(p)[0] for p in paths]})
        return 0
    except Not as e:
        said, code = str(e), 1
    except virgil.NotRunning:
        said, code = "Virgil is not running.", NO_VIRGIL
    say(said)
    try:  # (from the file manager there is no terminal to say it in)
        subprocess.run(["notify-send", "--app-name=Tlonix", "--icon=tlonix-virgil", "Virgil cannot look at that", said], timeout=5, stderr=subprocess.DEVNULL)
    except (OSError, subprocess.TimeoutExpired):
        pass
    return code


def ask(words, as_json=False):
    if words[:1] == ["--window"]:
        return window(words[1:])
    about = []
    while words[:1] == ["--about"]:
        if len(words) < 2:
            say("Which file?   tlonix ask --about letter.pdf what do they want from me")
            return 2
        about.append(words[1])
        words = words[2:]
    words = " ".join(words).strip()
    piped = "" if about else _piped()
    if len(about) > FILES:
        say(f"At most {FILES} files at once.")
        return 1
    if not words and not about and not piped.strip():
        say("What do you want to know?   tlonix ask why is the fan so loud")
        return 1
    if len(words) > 2000:
        say("That is long for a question (2000 characters at most). Send the long part through a pipe: tlonix ask what is this < file")
        return 1
    model = who(virgil.call("GET", "/api/catalogue")["models"])
    files, sent = [], "your question" if words else "“What is this?”"
    try:
        for path in about:
            f, notes = from_disk(path)
            files.append(f)
            sent += f", {f['name']}" + "".join(f" ({n})" for n in notes)
    except Not as e:
        say(f"{e} Nothing was sent.")
        return 1
    if piped.strip():
        f, notes = _file("standard input", piped)
        files = [f]
        sent += f" and {len(f['content']):,} characters from the pipe" + "".join(f" ({n})" for n in notes)
    if model:
        say(f"Sent to {model}: {sent}.")
    return turn(words or "What is this, and is anything wrong with it?", files, as_json)


def _screen(command):
    """What this terminal showed for the command, where zellij can say it."""
    if not os.environ.get("ZELLIJ"):
        return ""
    pane = os.environ.get("ZELLIJ_PANE_ID")
    try:
        r = subprocess.run(["zellij", "action", "dump-screen", "--full", *(["--pane-id", pane] if pane else [])], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return output_of(command, r.stdout) if r.returncode == 0 else ""


def output_of(command, screen, most=80):
    """What stands between the command and the next prompt; nothing when that is not sure."""
    lines = [l.rstrip() for l in screen.splitlines()]
    first = command.splitlines()[0].rstrip() if command.strip() else ""
    # The prompt is what stands before the `tlonix explain` just typed.
    typed = [(i, m[1]) for i, l in enumerate(lines) if (m := re.match(r"(.*?\S.*?)tlonix explain\b", l))]
    if not first or not typed:
        return ""
    end, prompt = typed[-1]
    at = [i for i, l in enumerate(lines[:end]) if l == prompt + first]
    if not at:
        return ""
    rest = lines[at[-1] + 1 : end + 1]
    rest = rest[: next(i for i, l in enumerate(rest) if l.startswith(prompt.rstrip()))]
    if prompt.strip() == "›" and rest:  # (Tlonix's own prompt has a line above it: the folder, the branch)
        rest.pop()
    while rest and not rest[-1].strip():
        rest.pop()
    return "\n".join(rest[-most:])


def _failed():
    command = os.environ.get("TLONIX_FAILED_COMMAND", "").strip()
    if not command:
        say("This terminal remembers no command that failed.")
        say("Send what it said instead:   make 2>&1 | tlonix ask why does this fail")
        return None
    code, where = os.environ.get("TLONIX_FAILED_CODE", "?"), os.environ.get("TLONIX_FAILED_FOLDER", "")
    home = os.path.expanduser("~")
    where = "~" + where[len(home) :] if where == home or where.startswith(home + "/") else where
    shown = _screen(command)
    text = f"Command: {command}\nEnded with: {code}\nFolder: {where}\n"
    text += f"What it said:\n{shown}\n" if shown else "(What it said is not known here.)\n"
    return "A command failed in my terminal. Say in a few plain words why, and what to type to fix it. Only explain; change nothing.", "the command that failed", text


def _crash(name):
    try:
        r = subprocess.run(["coredumpctl", "info", "--no-pager", "-1", *(["--", name] if name else [])], capture_output=True, text=True, timeout=30, env={**os.environ, "LC_ALL": "C.UTF-8", "SYSTEMD_COLORS": "0"})
    except (OSError, subprocess.TimeoutExpired):
        say("This computer keeps no record of crashes (coredumpctl).")
        return None
    if r.returncode:
        say(f"No crash of {name} is on record." if name else "No crash is on record.")
        return None
    return "A program crashed. Say in a few plain words what happened, whether it is likely to come again, and what I can do. Only explain; change nothing.", "the crash", crash_summary(r.stdout)


def crash_summary(text):
    """What a crash record says of the program; not of the person, the machine or the start of the computer."""
    keep, inside = [], False
    for line in text.splitlines():
        if re.match(r"\s*(PID|Signal|Timestamp|Command Line|Executable|Package|Unit|User Unit|Message):", line):
            keep.append(line)
            inside = "Message:" in line
        elif inside:
            keep.append(line)
        if len(keep) >= 60:
            break
    return "\n".join(keep).replace(os.path.expanduser("~"), "~") + "\n"


def explain(args, yes=False, as_json=False):
    if args and args[0] != "crash":
        say("tlonix explain, or tlonix explain crash [PROGRAM]")
        return 2
    found = _crash(args[1] if len(args) > 1 else "") if args else _failed()
    if not found:
        return 1
    words, name, text = found
    model = who(virgil.call("GET", "/api/catalogue")["models"])
    if not model:
        say("No model is chosen, so there is nobody to explain it. Choose one: tlonix virgil models")
        return NO_MODEL
    f, notes = _file(name, text)
    say(f"This goes to {model}:\n")
    for line in f["content"].splitlines():
        say(f"  | {line}")
    for n in notes:
        say(f"  ({n})")
    if not yes:
        if not sys.stdin.isatty():
            say("\nNothing was sent. --yes sends it without asking.")
            return 1
        sys.stderr.write("\nSend it? [y/N] ")
        sys.stderr.flush()
        try:
            answer = sys.stdin.readline().strip().lower()
        except KeyboardInterrupt:
            answer = ""
        if answer not in ("y", "yes"):
            say("Nothing was sent.")
            return 1
    say("")
    return turn(words, [f], as_json)
