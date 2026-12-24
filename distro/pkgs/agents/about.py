"""Writes what a coding agent is told about this computer. Run when the system is built.

    about.py CLI FACTS OPTIONS OUT

CLI      the `tlonix` command, asked for its own help: the commands below are the ones it has
FACTS    what this system is built with (default.nix), as JSON
OPTIONS  the tlonix.* options, as JSON
OUT      gets AGENTS.md, options.md, skill/tlonix/SKILL.md

The words that no program can know are in about.md. Everything between
@marks@ comes from the system, and an unknown mark ends the build.
"""

import json
import os
import re
import subprocess
import sys

cli, facts, options, out = sys.argv[1:5]
facts, options = (json.load(open(f, encoding="utf-8")) for f in (facts, options))
here = os.path.dirname(os.path.abspath(__file__))


def said(*args):
    return subprocess.run([cli, *args], capture_output=True, text=True, check=True).stdout


def commands():
    """The commands `tlonix help` lists: first those whose own help offers --json and says they change nothing."""
    listed = re.search(r"^Commands:\n(.*?)\n\n", said("help"), re.S | re.M)
    rows = re.findall(r"^  (\w+)\s{2,}(.+)$", listed[1], re.M)
    assert len(rows) > 5, "tlonix help lists no commands"
    answers, others = [], []
    for name, about in rows:
        text = said("help", name)
        reads = re.match(rf"Usage: tlonix {name}\b.*--json", text) and "Nothing is changed" in text
        (answers if reads else others).append((name, about))
    assert {"status", "doctor", "settings", "programs", "keys", "playing"} <= {n for n, _ in answers}, answers
    return answers, others


def options_page():
    rows = []
    for o in sorted(options, key=lambda o: o["name"]):
        about = " ".join(o["description"].split())
        first = re.match(r".*?\.(?=\s|$)", about)
        rows.append(f"- `{o['name']}` ({o['type']}; default {o['default']}): {first[0] if first else about}")
    return rows


answers, others = commands()
marks = {
    **{k: str(v) for k, v in facts.items() if isinstance(v, str)},
    "commands": "\n".join(f"- `tlonix {n} --json`: {a}" for n, a in answers),
    "others": ", ".join(f"`tlonix {n}`" for n, _ in others if n != "help"),
}
text = open(os.path.join(here, "about.md"), encoding="utf-8").read()
# [name] … [/name] stays only where the system has that thing.
text = re.sub(r"^\[(\w+)\]\n(.*?)^\[/\1\]\n", lambda m: m[2] if facts[m[1]] else "", text, flags=re.S | re.M)
text = re.sub(r"@(\w+)@", lambda m: marks[m[1]], text)
# What the text names must exist: a command the CLI has, an option the module has.
known = {n for n, _ in answers + others}
for name in re.findall(r"`tlonix (\w+)", text):
    assert name in known, f"about.md names `tlonix {name}`, which is not a command"
names = {o["name"] for o in options}
for name in re.findall(r"`(tlonix\.[\w.]*\w)", text):
    assert name in names or any(n.startswith(name + ".") for n in names), f"about.md names {name}, which is not an option"
assert len(text) < 6000, f"{len(text)} characters: every session of every agent reads this, so it stays short"

os.makedirs(f"{out}/skill/tlonix")
open(f"{out}/AGENTS.md", "w", encoding="utf-8").write(text)
open(f"{out}/options.md", "w", encoding="utf-8").write(
    f"# The tlonix options of this computer\n\nMade when the system was built. They are set in {facts['flake']}; the ones of NixOS itself: `man configuration.nix`.\n\n" + "\n".join(options_page()) + "\n"
)
open(f"{out}/skill/tlonix/SKILL.md", "w", encoding="utf-8").write(
    "---\nname: tlonix\ndescription: How this computer works (Tlonix, a NixOS). Read it before installing a program or package, using sudo, "
    "editing anything under /etc, changing a system or desktop setting, starting a service, or when a command is not found or a downloaded program does not start.\n---\n\n" + text
)
