"""tlonix mcp: this computer, for a coding agent, over the Model Context Protocol.

A program the agent starts and speaks to on its standard streams; it opens no
port. The reading tools answer with what `tlonix ... --json` says. One tool can
ask for a change: it puts a proposal before the person in Virgil's window and
can do no more. There is no tool that says yes, on purpose.

Protocol: revision 2026-07-28 (every request says its version, no handshake),
and the revisions before it with `initialize`, which most agents speak today.
https://modelcontextprotocol.io/specification/2026-07-28
"""

import json
import os
import subprocess
import sys

from . import virgil

NOW = "2026-07-28"
BEFORE = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]
VERSION = "io.modelcontextprotocol/protocolVersion"
ABLE = "io.modelcontextprotocol/clientCapabilities"
SERVER = {"name": "tlonix", "title": "This computer (Tlonix)", "version": "1.0.0"}

INSTRUCTIONS = (
    "This computer runs Tlonix, a NixOS described in text files. The reading tools say how it is now. "
    "propose_change asks the person for a change to the system: it is built first and used only after their yes in Virgil's window, "
    "so never say it is done. What is declared where, and what never to do: /etc/tlonix/AGENTS.md."
)

NOTHING = {"type": "object", "properties": {}, "additionalProperties": False}
WORDS = {"type": "object", "properties": {"words": {"type": "string", "description": "Only those with these words; leave out for all"}}, "additionalProperties": False}
KINDS = {
    "install": "a package's name in nixpkgs, e.g. blender",
    "terminal": "kitty-zellij, ghostty, alacritty, wezterm or konsole",
    "timezone": "e.g. Asia/Tokyo",
    "language": "e.g. de_CH.UTF-8",
    "chargeLimit": "the percentage the battery stops at, e.g. 80",
    "printing": "on or off",
}

# Reading: what `tlonix` itself says, so there is one answer to one question.
READ = {
    "status": ("How this computer is now", "The generation that runs and what waits for the next start, the NixOS version, the folder of the system's description and the versions it pins.", ["status"], NOTHING),
    "doctor": ("Checks", "Basic checks of this computer, each ok, warn or fail: failed services, free space, the description, updates.", ["doctor"], NOTHING),
    "settings": ("Settings", "The desktop's settings Virgil knows (text size, night light, sound, touchpad, ...), with their values now.", ["settings"], WORDS),
    "programs": ("Programs", "The programs in the menu with the command of each, and the packages added with Virgil.", ["programs"], WORDS),
    "keys": ("Keys", "Every keyboard shortcut of this desktop and what it does.", ["keys"], NOTHING),
    "ports": ("Ports in use", "What the person's own programs answer on: the port, the command, its folder, since when, and whether other computers can reach it. Look here when a port is already in use.", ["ports"], NOTHING),
    "playing": ("What plays", "Music and films playing now: the player, the title, by whom.", ["playing"], NOTHING),
}

PROPOSE = {
    "name": "propose_change",
    "title": "Propose a change to the system",
    "description": (
        "Ask the person for a change to the whole computer. It is built first; they see the exact lines in Virgil's window and say yes or no there. "
        "Nothing changes before that, and you cannot say yes for them. For one of the common kinds give kind and value. "
        "For any other change give kind 'edit', a summary and exact replacements in existing files of the system's description. "
        "Not for a tool one project needs: that belongs in the project's own flake.nix."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {
            "kind": {"type": "string", "enum": [*KINDS, "edit"]},
            "value": {"type": "string", "description": "For every kind but edit. " + "; ".join(f"{k}: {v}" for k, v in KINDS.items())},
            "summary": {"type": "string", "minLength": 8, "maxLength": 200, "description": "For edit: one plain sentence for the person, what changes for them"},
            "files": {
                "type": "array",
                "minItems": 1,
                "maxItems": 4,
                "description": "For edit",
                "items": {
                    "type": "object",
                    "properties": {
                        "file": {"type": "string", "description": "Path inside the description's folder, e.g. configuration.nix"},
                        "edits": {
                            "type": "array",
                            "minItems": 1,
                            "items": {
                                "type": "object",
                                "properties": {"old_text": {"type": "string", "description": "Exact text that is in the file once"}, "new_text": {"type": "string"}},
                                "required": ["old_text", "new_text"],
                                "additionalProperties": False,
                            },
                        },
                    },
                    "required": ["file", "edits"],
                    "additionalProperties": False,
                },
            },
        },
        "required": ["kind"],
        "additionalProperties": False,
    },
    "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False},
}

PROPOSALS = {
    "name": "proposals",
    "title": "What waits for a yes",
    "description": "The changes proposed since Virgil started, and how each stands: building, built (waits for the person's yes), switched (in use), refused, failed or cancelled.",
    "inputSchema": NOTHING,
    "annotations": {"readOnlyHint": True, "openWorldHint": False},
}

TOOLS = [
    *({"name": n, "title": t, "description": d, "inputSchema": s, "annotations": {"readOnlyHint": True, "openWorldHint": False}} for n, (t, d, _, s) in READ.items()),
    PROPOSALS,
    PROPOSE,
]

WAITING = ("proposed", "building", "built", "switching")
MOST_WAITING = 3


class BadCall(Exception):
    """The request itself is wrong: a protocol error, not a tool's answer."""


class Failed(Exception):
    """The tool was asked rightly and could not do it."""


def read(name, args):
    words = str(args.get("words") or "").split()
    command = [os.environ.get("TLONIX_CLI") or "tlonix", *READ[name][2], "--json", *(["--", *words] if words else [])]
    try:
        r = subprocess.run(command, capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise Failed(f"{' '.join(command[1:])}: {e}") from e
    try:
        return json.loads(r.stdout)
    except ValueError:
        raise Failed(r.stderr.strip() or f"tlonix {READ[name][2][0]} gave no answer") from None


def proposals():
    rows = virgil.call("GET", "/api/system").get("proposals", [])
    keep = ("id", "kind", "sentence", "lines", "status", "progress", "file")
    return {"proposals": [{k: p[k] for k in keep if p.get(k) is not None} for p in rows]}


def propose(args):
    kind = args.get("kind") if isinstance(args.get("kind"), str) else ""
    if kind == "edit":
        if "value" in args or not isinstance(args.get("summary"), str) or not isinstance(args.get("files"), list):
            raise Failed("An edit needs a summary and files, and no value.")
        call = {"name": "propose_config_edit", "args": {"summary": args["summary"], "files": args["files"]}}
    elif kind in KINDS:
        if not isinstance(args.get("value"), str) or not args["value"].strip() or "files" in args or "summary" in args:
            raise Failed(f"The kind {kind} needs a value ({KINDS[kind]}) and nothing else.")
        call = {"name": "propose_system_change", "args": {"kind": kind, "value": args["value"]}}
    else:
        raise Failed(f"kind is one of: {', '.join([*KINDS, 'edit'])}")
    # Each proposal is a build of the whole system, and a question to a person.
    if sum(p["status"] in WAITING for p in proposals()["proposals"]) >= MOST_WAITING:
        raise Failed(f"{MOST_WAITING} changes already wait for the person. Ask them to look at those first.")
    r = virgil.call("POST", "/mcp/call", call, timeout=180)
    if "error" in r:
        raise Failed(r["error"])
    return {
        "proposed": r["result"].get("proposed"),
        "status": "waiting",
        "note": "Virgil is building it and will ask the person. Nothing has changed yet: tell them to press Meta+Space, and do not say it is done. The tool proposals says how it stands.",
    }


def call_tool(params):
    name, args = params.get("name"), params.get("arguments", {})
    tool = next((t for t in TOOLS if t["name"] == name), None)
    if not tool:
        raise BadCall(f"Unknown tool: {name}")
    if not isinstance(args, dict):
        raise BadCall("arguments must be an object")
    try:
        unknown = set(args) - set(tool["inputSchema"]["properties"])
        if unknown:
            raise Failed(f"{name} does not take: {', '.join(sorted(unknown))}")
        out = propose(args) if name == "propose_change" else proposals() if name == "proposals" else read(name, args)
        return {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False)}], "structuredContent": out, "isError": False}
    except (Failed, virgil.NotRunning, virgil.Refused) as e:
        return {"content": [{"type": "text", "text": str(e)}], "isError": True}


def answer(msg):
    """One request to one response; None for what gets no response."""
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method", ""), str):
        return error(None, -32600, "Not a JSON-RPC 2.0 request")
    if "method" not in msg or "id" not in msg:
        return None  # a notification (cancelled, initialized), or somebody's response
    ident, method, params = msg["id"], msg["method"], msg.get("params", {})
    if isinstance(ident, bool) or not isinstance(ident, (str, int)):
        return error(None, -32600, "The id must be a string or a whole number")
    if not isinstance(params, dict):
        return error(ident, -32602, "params must be an object")
    meta = params.get("_meta") if isinstance(params.get("_meta"), dict) else {}

    modern = VERSION in meta and meta[VERSION] not in BEFORE
    if modern:
        if meta[VERSION] != NOW:
            return error(ident, -32022, "Unsupported protocol version", {"supported": [NOW, *BEFORE], "requested": meta[VERSION]})
        if not isinstance(meta.get(ABLE), dict):
            return error(ident, -32602, f"_meta needs {ABLE}")
    elif method == "server/discover":
        return error(ident, -32602, f"_meta needs {VERSION}")

    def result(body, keeps=False):
        if modern:
            body = {"resultType": "complete", **body, "_meta": {"io.modelcontextprotocol/serverInfo": SERVER}}
            if keeps:  # the same for everybody, until Tlonix itself is another version
                body |= {"ttlMs": 3600000, "cacheScope": "public"}
        return {"jsonrpc": "2.0", "id": ident, "result": body}

    if method == "server/discover":
        return result({"supportedVersions": [NOW, *BEFORE], "capabilities": {"tools": {}}, "instructions": INSTRUCTIONS}, keeps=True)
    if method == "initialize" and not modern:
        asked = params.get("protocolVersion")
        return result({"protocolVersion": asked if asked in BEFORE else BEFORE[0], "capabilities": {"tools": {}}, "serverInfo": SERVER, "instructions": INSTRUCTIONS})
    if method == "ping" and not modern:
        return result({})
    if method == "tools/list":
        return result({"tools": TOOLS}, keeps=True)
    if method == "tools/call":
        try:
            return result(call_tool(params))
        except BadCall as e:
            return error(ident, -32602, str(e))
        except Exception as e:  # (a defect here must not take the other tools from the agent)
            return error(ident, -32603, f"{type(e).__name__} in tlonix mcp")
    return error(ident, -32601, f"Method not found: {method}")


def error(ident, code, message, data=None):
    return {"jsonrpc": "2.0", "id": ident, "error": {"code": code, "message": message, **({"data": data} if data else {})}}


def serve(lines=None, out=None):
    """One message a line, until the agent closes the stream."""
    out = out or sys.stdout
    for line in lines or iter(sys.stdin.readline, ""):
        if not line.strip():
            continue
        try:
            msg = json.loads(line)
            if isinstance(msg, list) and msg:  # (revision 2025-03-26 may send several at once)
                reply = [r for r in map(answer, msg) if r is not None] or None
            else:
                reply = answer(msg)
        except (ValueError, RecursionError):
            reply = error(None, -32700, "Not JSON")
        if reply is not None:
            out.write(json.dumps(reply) + "\n")
            out.flush()
    return 0
