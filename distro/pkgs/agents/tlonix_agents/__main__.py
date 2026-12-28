"""tlonix-agents: the part of `tlonix` that speaks with Virgil and with coding helpers.

`tlonix` calls it (distro/pkgs/cli/tlonix.sh), and holds the help of each command.
"""

import json
import os
import sys

from . import account, ask, box, helpers, here, kept, loki, look, mcp, ports, safety, setups, virgil, webs


def main(argv):
    sys.stdin = sys.stdin or open(os.devnull)
    # (By the line: what another program says in between comes in its place. A name that is not text is still said.)
    sys.stdout.reconfigure(line_buffering=True, errors="backslashreplace")
    sys.stderr.reconfigure(errors="backslashreplace")
    command, args = (argv[0], argv[1:]) if argv else ("", [])
    if command == "ask":  # everything but --json at either end is the question
        as_json = "--json" in args[:1] + args[-1:]
        args = args[1:] if args[:1] == ["--json"] else args[:-1] if as_json else args
        return ask.ask(args[1:] if args[:1] == ["--"] else args, as_json)
    rest = args.index("--") if "--" in args else len(args)
    # What follows -- is words. Before it, only the options a command knows are options.
    own, words = args[:rest], args[rest + 1 :]
    takes = {"explain": ("--json", "--yes", "-y"), "agents": ("--json", "--yes", "-y"), "code-undo": ("--yes", "-y"), "mcp": (), "account": ("--json", "--hourly", "--window"), "setup": ("--account",), "ports": ("--json", "--all", "--yes", "-y")}.get(command, ("--json",))
    flags = {a for a in own if a in takes}
    words = [a for a in own if a not in flags] + words
    as_json, yes = "--json" in flags, bool(flags & {"--yes", "-y"})
    if any(a.startswith("-") for a in own if a not in flags):
        bad = next(a for a in own if a.startswith("-") and a not in flags)
        print(f"tlonix {command}: unknown option '{bad}' (see: tlonix {command} --help)", file=sys.stderr)
        return 1
    if command in ("settings", "programs", "keys", "playing"):
        found = getattr(look, command)(*([words] if command in ("settings", "programs") else []))
        if as_json:
            print(json.dumps(found, ensure_ascii=False, indent=2 if sys.stdout.isatty() else None))
        else:
            for line in look.show(command, found):
                print(virgil.plain(line))
        return 0
    if command == "ports":
        if words[:1] == ["stop"] and len(words) == 2:
            return ports.stop(words[1], yes)
        if words:
            print("tlonix ports [--all] [--json] | stop PORT [--yes]", file=sys.stderr)
            return 1
        found = ports.listing("--all" in flags)
        print(json.dumps(found, ensure_ascii=False) if as_json else "\n".join(virgil.plain(line) for line in ports.show(found)))
        return 0
    if command == "explain":
        return ask.explain(words, yes, as_json)
    if command == "mcp":
        return mcp.serve()
    if command == "agents":
        return agents(words, as_json, yes)
    if command in ("account", "setup"):
        return (account if command == "account" else setups).main(flags, words)
    if command == "web":
        return webs.main(as_json, words)
    if command == "code-before":  # (tlonix code, before it starts a helper)
        kept.before(words[0])
        return 0
    if command == "code-back":
        return 0 if helpers.back(*words) else 1
    if command == "code-box":
        return box.main(*words)
    if command == "code-box-outside":
        print(" ".join(box.names()))
        return 0
    if command == "safety":
        return safety.main(as_json, words)
    if command == "safety-level":
        print(safety.level())
        return 0
    if command == "safety-start":  # (tlonix code, and Loki's agent)
        return safety.start(*words)
    if command == "loki-beside":  # (the service of that name)
        return loki.beside(safety._kept)
    if command == "code-here":
        return here.main(*words)
    if command == "code-undo":
        return kept.undo(words[0], yes)
    print("This is a part of tlonix; see: tlonix help", file=sys.stderr)
    return 2


def agents(words, as_json, yes):
    what = words[0] if words else "list"
    if what in ("add", "remove") and len(words) == 2:
        return helpers.change(words[1], what == "add", yes)
    if what == "running" and len(words) == 1:
        rows = helpers.running()
        if as_json:
            print(json.dumps({"running": rows}, ensure_ascii=False))
        else:
            for r in rows:
                place = f"session {r['session']}" if r["session"] else "a terminal"
                print(virgil.plain(f"  {r['agent']:<10} {helpers._short(r['folder'])}, since {helpers.when(r['since'])}, in {place}: {r['level'].capitalize()}"))
            if not rows:
                print("No coding helper is at work.")
        return 0
    if what == "list" and len(words) <= 1:
        found = helpers.listing()
        if as_json:
            print(json.dumps(found))
            return 0
        for a in found["agents"]:
            if not a["here"]:
                print(f"  {a['name']:<12} not on this computer")
                continue
            knows = "knows this computer" if a["knowsThisComputer"] else "does not know this computer"
            tools = "can read and propose" if a["hasItsTools"] else "has no tools for it"
            print(f"  {a['name']:<12} {knows}, {tools}")
        print("Give one the tools: tlonix agents add <helper>")
        return 0
    print("tlonix agents [list | running | add <helper> | remove <helper>]", file=sys.stderr)
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except virgil.NotRunning as e:
        print(e, file=sys.stderr)
        sys.exit(ask.NO_VIRGIL)
    except (virgil.Refused, account.Trouble) as e:
        print(virgil.plain(e), file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)
    except BrokenPipeError:
        sys.stderr.close()
        sys.exit(0)
