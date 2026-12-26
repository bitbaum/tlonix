"""`tlonix` for coding agents (distro/pkgs/agents), run as it is installed.

    CLI=<the tlonix package> AGENTS=<tlonix-agents> GUIDE=<guide/server> ABOUT=<AGENTS.md and skill/> python3 distro/tests/agents.py

Virgil is a stand-in here: a program on his socket that writes down what he is
asked and answers as told. What it answers to is compared with his real code
below, so the two cannot grow apart. No network, no model, no real desktop.
"""

import http.server
import json
import os
import pty
import re
import shutil
import signal
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import unittest

TLONIX = os.environ["CLI"] + "/bin/tlonix"
GUIDE = os.environ["GUIDE"]
ABOUT = os.environ["ABOUT"]
NOW = "2026-07-28"
META = {"_meta": {"io.modelcontextprotocol/protocolVersion": NOW, "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": {"name": "test", "version": "1"}}}
SETTINGS = [
    {"id": "textSize", "name": "Text size", "type": "number", "min": 8, "max": 24, "unit": "pt", "synonyms": ["bigger text"]},
    {"id": "nightLight", "name": "Night light", "type": "toggle", "synonyms": ["warmer"]},
]


class Virgil(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True

    def __init__(self, run):
        os.makedirs(f"{run}/tlonix-guide", exist_ok=True)
        with open(f"{run}/tlonix-guide/token", "w") as f:
            f.write("the-token\n")
        self.asked, self.proposals, self.pending = [], [], ""
        self.busy = self.slow = False
        self.models = {"pick": "sonnet", "given": [], "own": None, "vendors": []}
        self.says = [("text", {"text": "It is "}), ("text", {"text": "the fan.\x1b[2J"}), ("done", {"ok": True, "text": "It is the fan.\x1b[2J"})]
        super().__init__(f"{run}/tlonix-guide/guide.sock", Handler)
        threading.Thread(target=self.serve_forever, daemon=True).start()

    def got(self, path):
        return [b for p, b in self.asked if p == path]


class Handler(http.server.BaseHTTPRequestHandler):
    def address_string(self):
        return "socket"

    def log_message(self, *a):
        pass

    def do_GET(self):
        self.reply(None)

    def do_POST(self):
        self.reply(json.loads(self.rfile.read(int(self.headers.get("content-length") or 0)) or b"{}"))

    def reply(self, body):
        v = self.server
        v.asked.append((self.path, body))
        if self.headers.get("x-guide-token") != "the-token":
            return self.json({"error": "no token"}, 401)
        if self.path == "/api/ask" and not v.busy:
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.end_headers()
            self.wfile.write(b": open\n\n")
            self.wfile.flush()
            for event, data in v.says:
                try:
                    self.wfile.write(f"event: {event}\ndata: {json.dumps(data)}\n\n".encode())
                    self.wfile.flush()
                except BrokenPipeError:  # (whoever asked has gone)
                    return None
                if v.slow:
                    time.sleep(5)
            return None
        return self.json({
            "/api/ask": lambda: {"error": "still answering the last one"},
            "/api/catalogue": lambda: {"settings": SETTINGS, "models": v.models, "playing": {"playing": True, "name": "Radio Test"}},
            "/api/values": lambda: {"values": {"textSize": {"value": 13, "said": "13 pt"}, "nightLight": {"error": "no"}}},
            "/api/keys": lambda: {"groups": [{"name": "Apps", "keys": [{"does": "Terminal", "key": "Meta+Return"}]}]},
            "/api/system": lambda: {"proposals": v.proposals},
            "/api/pending": lambda: {"items": [], "sentence": v.pending},
            "/api/stop": lambda: {},
            "/api/say": lambda: {"open": True},
            "/mcp/call": lambda: self.called(body),
        }[self.path]())

    def called(self, body):
        if body["args"].get("value") == "nosuch":
            return {"error": 'There is no package called "nosuch"'}
        said = f"Install {body['args'].get('value')}" if "value" in body["args"] else body["args"]["summary"]
        self.server.proposals.append({"id": str(len(self.server.proposals)), "kind": "x", "sentence": said, "status": "building", "secretThing": 1})
        return {"result": {"proposed": said, "note": "his"}}

    def json(self, out, code=200):
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(out).encode())


class Case(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.home = os.path.realpath(t.name) + "/home"
        self.bin = os.path.realpath(t.name) + "/bin"
        self.run_dir = os.path.realpath(t.name) + "/run"
        for d in (self.home, self.bin, self.run_dir):
            os.makedirs(d)
        self.env = {"HOME": self.home, "XDG_RUNTIME_DIR": self.run_dir, "XDG_DATA_DIRS": f"{self.home}/share", "PATH": f"{self.bin}:{os.path.dirname(TLONIX)}:{os.environ['PATH']}", "LC_ALL": "C.UTF-8",
                    "TLONIX_OS_RELEASE": f"{self.home}/os-release", "TLONIX_FLAKE_DIR": f"{self.home}/system", "TLONIX_FACTS": f"{self.home}/facts.json", "TLONIX_AGENTS_SKILL": f"{ABOUT}/skill/tlonix"}
        self.virgil = None

    def no_box(self):
        """A box cannot be made inside every build's own box. The login test runs these in a whole computer, where a missing box is a failure."""
        if os.environ.get("BOX_MUST_WORK"):
            self.fail("no box can be made here")
        self.skipTest("no box inside this one: the login test has it")

    def start(self):
        self.virgil = Virgil(self.run_dir)
        self.addCleanup(self.virgil.server_close)
        self.addCleanup(self.virgil.shutdown)
        return self.virgil

    def tlonix(self, *args, given="", cwd=None, **env):
        return subprocess.run([TLONIX, *args], input=given, capture_output=True, text=True, env=self.env | env, cwd=cwd or self.home, timeout=60)

    def typed(self, answer, *args, cwd=None, **env):
        """At a terminal, with this typed when it asks."""
        me, it = pty.openpty()
        p = subprocess.Popen([TLONIX, *args], stdin=it, stdout=it, stderr=it, env=self.env | env, cwd=cwd or self.home, start_new_session=True)
        os.close(it)
        said = b""
        while True:
            try:
                got = os.read(me, 4096)
            except OSError:
                break
            if not got:
                break
            said += got
            if answer and re.search(rb"\[[yYnN]/[yYnN]\] $", said):
                os.write(me, answer.encode() + b"\n")
                answer = None
        os.close(me)
        return p.wait(60), said.decode("utf-8", "replace").replace("\r\n", "\n")

    def program(self, name, script='echo "$0 $*"'):
        with open(f"{self.bin}/{name}", "w") as f:
            f.write(f"#!/bin/sh\n{script}\n")
        os.chmod(f"{self.bin}/{name}", 0o755)


class Mcp(Case):
    def talk(self, *messages):
        given = "".join((m if isinstance(m, str) else json.dumps(m)) + "\n" for m in messages)
        r = self.tlonix("mcp", given=given)
        self.assertEqual(r.returncode, 0, r.stderr)
        return [json.loads(line) for line in r.stdout.splitlines()]

    def ask(self, method, params=None, **more):
        return self.talk({"jsonrpc": "2.0", "id": 1, "method": method, "params": (params or {}) | META, **more})[0]

    def call(self, name, /, **arguments):
        return self.ask("tools/call", {"name": name, "arguments": arguments})["result"]

    def test_the_current_revision_needs_no_handshake(self):
        r = self.ask("server/discover")["result"]
        self.assertEqual(r["resultType"], "complete")
        self.assertIn(NOW, r["supportedVersions"])
        self.assertEqual(r["capabilities"], {"tools": {}})
        self.assertEqual(r["_meta"]["io.modelcontextprotocol/serverInfo"]["name"], "tlonix")
        self.assertIn(r["cacheScope"], ("public", "private"))
        self.assertIsInstance(r["ttlMs"], int)
        tools = self.ask("tools/list")["result"]
        self.assertEqual(tools["resultType"], "complete")
        self.assertIsInstance(tools["ttlMs"], int)
        for t in tools["tools"]:
            self.assertRegex(t["name"], r"^[A-Za-z0-9_.-]{1,128}$")
            self.assertEqual((t["inputSchema"]["type"], t["inputSchema"]["additionalProperties"]), ("object", False))

    def test_a_version_it_does_not_speak(self):
        e = self.talk({"jsonrpc": "2.0", "id": "a", "method": "tools/list", "params": {"_meta": {"io.modelcontextprotocol/protocolVersion": "1900-01-01", "io.modelcontextprotocol/clientCapabilities": {}}}})[0]
        self.assertEqual((e["id"], e["error"]["code"], e["error"]["data"]["requested"]), ("a", -32022, "1900-01-01"))
        self.assertIn(NOW, e["error"]["data"]["supported"])
        e = self.talk({"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {"_meta": {"io.modelcontextprotocol/protocolVersion": NOW}}})[0]
        self.assertEqual(e["error"]["code"], -32602)  # says no capabilities: malformed

    def test_the_revisions_with_a_handshake(self):
        hello = lambda v: {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": v, "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}}
        out = self.talk(hello("2025-06-18"), {"jsonrpc": "2.0", "method": "notifications/initialized"}, {"jsonrpc": "2.0", "id": 1, "method": "ping"}, {"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        self.assertEqual([m["id"] for m in out], [0, 1, 2])  # a notification gets no answer
        self.assertEqual(out[0]["result"]["protocolVersion"], "2025-06-18")
        self.assertNotIn("resultType", out[2]["result"])
        self.assertEqual(self.talk(hello("2099-01-01"))[0]["result"]["protocolVersion"], "2025-11-25")

    def test_what_is_wrong_is_answered_and_ends_nothing(self):
        out = self.talk("{nonsense", {"id": 3}, {"jsonrpc": "2.0", "id": 4, "method": "tools/approve"}, {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "keep"}}, "", {"jsonrpc": "2.0", "id": 6, "method": "ping"})
        self.assertEqual([m.get("error", {}).get("code") for m in out], [-32700, -32600, -32601, -32602, None])

    def test_no_odd_request_ends_it(self):
        v = self.start()
        call = lambda i, args: {"jsonrpc": "2.0", "id": i, "method": "tools/call", "params": {"name": "propose_change", "arguments": args}}
        out = self.talk(call(1, {"kind": ["install"], "value": "a"}), call(2, {"kind": {}}), call(3, {"kind": "install", "value": " "}), "[" * 100_000,
                        '{"jsonrpc": "2.0", "id": "\\ud800", "method": "ping"}', {"jsonrpc": "2.0", "id": 6, "method": "ping"})
        self.assertEqual([m["id"] for m in out], [1, 2, 3, None, "\ud800", 6])
        self.assertEqual([m["result"]["isError"] for m in out[:3]], [True] * 3)
        self.assertEqual(v.got("/mcp/call"), [])

    def test_reading_is_what_tlonix_says(self):
        self.start()
        with open(f"{self.home}/os-release", "w") as f:
            f.write('PRETTY_NAME="Tlonix 26.11"\nVARIANT_ID=tlonix\n')
        r = self.call("status")
        self.assertFalse(r["isError"])
        self.assertEqual(r["structuredContent"], json.loads(self.tlonix("status", "--json").stdout))
        self.assertEqual(json.loads(r["content"][0]["text"]), r["structuredContent"])
        self.assertTrue(r["structuredContent"]["tlonix"])
        # A failed check is an answer, not an error of the tool.
        r = self.call("doctor")
        self.assertFalse(r["isError"])
        self.assertGreater(r["structuredContent"]["failed"], 0)
        self.assertEqual([s["id"] for s in self.call("settings", words="bigger text")["structuredContent"]["settings"]], ["textSize"])
        self.assertEqual(self.call("keys")["structuredContent"]["groups"][0]["keys"][0]["key"], "Meta+Return")
        self.assertIn({"player": "Virgil's radio", "state": "playing", "title": "Radio Test", "by": ""}, self.call("playing")["structuredContent"]["players"])
        self.assertEqual(self.call("settings", words="--yes")["structuredContent"]["settings"], [])  # words are never options

    def test_a_change_is_only_proposed(self):
        v = self.start()
        r = self.call("propose_change", kind="install", value="blender")
        self.assertFalse(r["isError"])
        self.assertEqual(r["structuredContent"]["status"], "waiting")
        edit = {"summary": "Turn on printing for you", "files": [{"file": "configuration.nix", "edits": [{"old_text": "a", "new_text": "b"}]}]}
        self.assertFalse(self.call("propose_change", kind="edit", **edit)["isError"])
        self.assertEqual(v.got("/mcp/call"), [{"name": "propose_system_change", "args": {"kind": "install", "value": "blender"}}, {"name": "propose_config_edit", "args": edit}])
        rows = self.call("proposals")["structuredContent"]["proposals"]
        self.assertEqual([r["status"] for r in rows], ["building", "building"])
        self.assertNotIn("secretThing", rows[0])
        r = self.call("propose_change", kind="install", value="nosuch")
        self.assertTrue(r["isError"])
        self.assertIn("no package called", r["content"][0]["text"])

    def test_nothing_else_reaches_him(self):
        v = self.start()
        for args in ({"kind": "undo", "value": "abc"}, {"kind": "setup", "value": "x"}, {"kind": "install"}, {"kind": "install", "value": "a", "name": "keep"}, {"kind": "edit", "value": "x"}, {}):
            self.assertTrue(self.call("propose_change", **args)["isError"], args)
        v.proposals = [{"id": str(i), "sentence": "x", "status": "built"} for i in range(3)]
        self.assertIn("already wait", self.call("propose_change", kind="install", value="blender")["content"][0]["text"])
        self.assertEqual(v.got("/mcp/call"), [])
        self.assertLessEqual({p for p, _ in v.asked}, {"/api/system"})
        names = [t["name"] for t in self.ask("tools/list")["result"]["tools"]]
        self.assertEqual([t["name"] for t in self.ask("tools/list")["result"]["tools"] if not t["annotations"]["readOnlyHint"]], ["propose_change"])
        self.assertFalse(set(names) & {"keep", "undo", "preview", "approve", "look_at_screen"})

    def test_without_virgil_it_says_how_to_start_him(self):
        r = self.call("propose_change", kind="install", value="blender")
        self.assertTrue(r["isError"])
        self.assertIn("systemctl --user start tlonix-guide", r["content"][0]["text"])

    def test_it_knows_the_kinds_and_doors_virgil_has(self):
        with open(f"{GUIDE}/model/tools.mjs") as f:
            tools = f.read()
        with open(f"{GUIDE}/main.mjs") as f:
            main = f.read()
        kinds = json.loads("[" + re.search(r'kind: \{ type: "string", enum: \[([^\]]*)\]', tools)[1] + "]")
        ours = next(t for t in self.ask("tools/list")["result"]["tools"] if t["name"] == "propose_change")["inputSchema"]["properties"]["kind"]["enum"]
        # (Not `remove`: Virgil takes a web app out at once, and nothing a helper asks for happens without the person's yes.)
        self.assertNotIn("remove", ours)
        self.assertEqual(sorted(ours), sorted([*(k for k in kinds if k != "remove"), "edit"]))
        self.assertIn('name: "propose_config_edit"', tools)
        for door in ("GET /api/catalogue", "POST /api/values", "GET /api/keys", "GET /api/system", "GET /api/pending", "POST /api/ask", "POST /api/say", "POST /api/stop", "POST /mcp/call"):
            self.assertIn(f'"{door}"', main)
        self.assertIn("still answering the last one", main)


class Ask(Case):
    def test_a_question(self):
        v = self.start()
        r = self.tlonix("ask", "why", "so", "loud")
        self.assertEqual((r.returncode, r.stdout), (0, "It is the fan.\n"))  # and nothing that moves the cursor
        self.assertIn("Sent to Claude (sonnet), online, with your account: your question.", r.stderr)
        self.assertEqual(v.got("/api/ask"), [{"text": "why so loud", "attachments": []}])

    def test_a_pipe_goes_along_without_its_secrets(self):
        v = self.start()
        v.models = {"pick": "local:qwen3", "given": []}
        secret = "password=hunter2 https://ada:pa55@example.org Authorization: Bearer abcdef12345 ghp_abcdefghijklmnopqrstuvwxyz0123 plain words"
        r = self.tlonix("ask", "what is wrong", given=secret)
        f = v.got("/api/ask")[0]["attachments"][0]
        self.assertEqual(f["kind"], "text")
        for s in ("hunter2", "pa55", "abcdef12345", "ghp_"):
            self.assertNotIn(s, f["content"])
        self.assertIn("plain words", f["content"])
        self.assertIn("4 things that looked like a password or key taken out", r.stderr)
        self.assertIn("qwen3, on this computer", r.stderr)

    def test_words_are_words_and_bytes_may_be_anything(self):
        v = self.start()
        self.tlonix("ask", "what", "does", "ls", "-y", "or", "--yes", "--", "file", "do", "--json")
        self.assertEqual(v.got("/api/ask")[0]["text"], "what does ls -y or --yes -- file do")
        # (Text that is not UTF-8, in a locale that insists on it: a journal, a Latin-1 file.)
        r = subprocess.run([TLONIX, "ask", "what"], input=b"caf\xe9 broke\n", capture_output=True, env=self.env | {"PYTHONIOENCODING": "utf-8:strict", "LC_ALL": "en_US.UTF-8"}, cwd=self.home, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("broke", v.got("/api/ask")[1]["attachments"][0]["content"])

    def test_a_long_pipe_is_cut_and_that_is_said(self):
        v = self.start()
        r = self.tlonix("ask", "what", given="x" * 150_000 + "END")
        self.assertEqual(len(v.got("/api/ask")[0]["attachments"][0]["content"]), 100_000)
        self.assertTrue(v.got("/api/ask")[0]["attachments"][0]["content"].endswith("END"))
        self.assertIn("only the last 100,000 characters", r.stderr)

    def test_busy_absent_and_failed(self):
        self.assertEqual(self.tlonix("ask", "hello").returncode, 4)
        v = self.start()
        v.busy = True
        self.assertEqual(self.tlonix("ask", "hello").returncode, 3)
        v.busy, v.says = False, [("done", {"ok": False, "error": "no quota"})]
        r = self.tlonix("ask", "hello")
        self.assertEqual((r.returncode, r.stdout), (1, ""))
        self.assertIn("no quota", r.stderr)

    def test_a_change_waits_and_is_said(self):
        v = self.start()
        v.says = Late(v)
        r = self.tlonix("ask", "install blender", "--json")
        self.assertEqual(json.loads(r.stdout), {"answer": "I proposed it.", "waitingForYes": ["Install Blender."], "triedNow": "Text size 10 pt → 13 pt"})
        self.assertFalse([p for p, _ in v.asked if "approve" in p or "keep" in p])

    def test_ctrl_c_stops_him(self):
        v = self.start()
        v.slow = True
        p = subprocess.Popen([TLONIX, "ask", "hello"], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=self.env, start_new_session=True)
        for _ in range(100):
            if v.got("/api/ask"):
                break
            time.sleep(0.1)
        time.sleep(0.5)
        os.killpg(p.pid, signal.SIGINT)
        p.communicate(timeout=20)
        self.assertEqual(len(v.got("/api/stop")), 1)

    FAILED = {"TLONIX_FAILED_COMMAND": "make --token abc123secret all", "TLONIX_FAILED_CODE": "2", "TLONIX_FAILED_FOLDER": "/somewhere"}

    def test_ask_about_a_file(self):
        v = self.start()
        def put(name, data):
            p = os.path.join(self.home, name)
            with open(p, "wb") as f:
                f.write(data)
            return p
        def last():
            return v.got("/api/ask")[-1]
        letter, picture = put("letter.txt", b"password=hunter2hunter2\nHello\n"), put("moon.png", b"\x89PNG\0\0moon")
        r = self.tlonix("ask", "--about", letter, "--about", picture, "what", "is", "--about", "this")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(last()["text"], "what is --about this")
        text, image = last()["attachments"]
        self.assertEqual((text["kind"], text["name"]), ("text", "letter.txt"))
        self.assertIn("Hello", text["content"])
        self.assertNotIn("hunter2", text["content"])
        self.assertEqual((image["kind"], image["mimeType"], image["dataBase64"]), ("image", "image/png", "iVBORwAAbW9vbg=="))
        self.assertIn("letter.txt", r.stderr)
        # A folder is its names, and without words he is asked what it is.
        os.mkdir(os.path.join(self.home, "things"))
        put("things/a.txt", b"never sent")
        self.assertEqual(self.tlonix("ask", "--about", os.path.join(self.home, "things")).returncode, 0)
        self.assertIn("a.txt  10 bytes", last()["attachments"][0]["content"])
        self.assertNotIn("never sent", last()["attachments"][0]["content"])
        self.assertTrue(last()["text"])
        # What he cannot look at is said, and then nothing goes at all.
        n = len(v.got("/api/ask"))
        for bad in (put("x.bin", b"a\0b"), "/dev/zero", os.path.join(self.home, "not-there"), put("big.jpg", b"x" * 4_600_000)):
            r = self.tlonix("ask", "--about", letter, "--about", bad, "what is this")
            self.assertEqual(r.returncode, 1, bad)
            self.assertIn("Nothing was sent", r.stderr)
        self.assertEqual(len(v.got("/api/ask")), n)

    def test_a_file_from_the_file_manager_waits_in_the_window(self):
        v = self.start()
        self.program("notify-send", f'printf "%s\\n" "$@" > {self.home}/told')
        for name, data in (("a b.txt", b"Hello"), ("x.bin", b"a\0b")):
            with open(os.path.join(self.home, name), "wb") as f:
                f.write(data)
        r = self.tlonix("ask", "--window", os.path.join(self.home, "a b.txt"))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(v.got("/api/say"), [{"attachments": [{"kind": "text", "name": "a b.txt", "content": "Hello"}]}])
        self.assertEqual(v.got("/api/ask"), [])  # the person writes the question
        self.assertEqual(self.tlonix("ask", "--window", os.path.join(self.home, "x.bin")).returncode, 1)
        with open(os.path.join(self.home, "told")) as f:
            self.assertIn("neither a text nor a picture", f.read())
        self.assertEqual(len(v.got("/api/say")), 1)

    def test_explain_shows_everything_and_asks_first(self):
        v = self.start()
        r = self.tlonix("explain", **self.FAILED)
        self.assertEqual(r.returncode, 1)
        self.assertIn("Nothing was sent", r.stderr)
        code, said = self.typed("n", "explain", **self.FAILED)
        self.assertEqual(code, 1)
        self.assertIn("This goes to Claude (sonnet), online, with your account", said)
        self.assertEqual(v.got("/api/ask"), [])
        code, said = self.typed("y", "explain", **self.FAILED)
        self.assertEqual(code, 0, said)
        sent = v.got("/api/ask")[0]["attachments"][0]["content"]
        for line in sent.splitlines():
            self.assertIn(f"  | {line}", said)  # what is sent is what was shown
        self.assertIn("Command: make --token [taken out] all", sent)
        self.assertIn("It is the fan.", said)

    def test_explain_takes_what_the_command_said_and_no_more(self):
        """In zellij, from the screen: not the prompt, not what other commands said."""
        v = self.start()
        screen = "\n~/web main\n› cat notes\nyou may make all\n\n~/web main\n› make all\ncc x.c\nx.c:1: no\n\n~/web main 3s\n› cat diary\nmy secret day\n\n~/web main\n› tlonix explain\n"
        with open(f"{self.home}/screen", "w") as f:
            f.write(screen)
        self.program("zellij", f"cat {self.home}/screen")
        failed = {"TLONIX_FAILED_COMMAND": "make all", "TLONIX_FAILED_CODE": "2", "TLONIX_FAILED_FOLDER": f"{self.home}/web", "ZELLIJ": "0", "ZELLIJ_PANE_ID": "3"}
        self.assertEqual(self.tlonix("explain", "--yes", **failed).returncode, 0)
        self.assertEqual(v.got("/api/ask")[0]["attachments"][0]["content"], "Command: make all\nEnded with: 2\nFolder: ~/web\nWhat it said:\ncc x.c\nx.c:1: no\n")
        # A command the screen no longer shows: that is said, and nothing else is taken for it.
        self.tlonix("explain", "--yes", **failed | {"TLONIX_FAILED_COMMAND": "all"})
        self.assertIn("not known here", v.got("/api/ask")[1]["attachments"][0]["content"])

    def test_explain_with_nothing_or_nobody(self):
        v = self.start()
        self.assertEqual(self.tlonix("explain").returncode, 1)
        v.models = {"pick": "", "given": []}
        r = self.tlonix("explain", "--yes", **self.FAILED)
        self.assertEqual(r.returncode, 5)
        self.assertEqual(v.got("/api/ask"), [])

    def test_a_crash_without_what_is_personal(self):
        self.program("coredumpctl", f"""cat <<'X'
           PID: 77 (kate)
           UID: 1000 (ada)
        Signal: 11 (SEGV)
  Command Line: kate {self.home}/x
    Machine ID: 0123456789abcdef
      Hostname: ada-laptop
       Message: Process 77 (kate) of user 1000 dumped core.
                #0  0x0 crashy (libfoo.so)
X""")
        v = self.start()
        self.assertEqual(self.tlonix("explain", "crash", "kate", "--yes").returncode, 0)
        sent = v.got("/api/ask")[0]["attachments"][0]["content"]
        self.assertIn("crashy (libfoo.so)", sent)
        for s in ("ada-laptop", "0123456789abcdef", self.home, "(ada)"):
            self.assertNotIn(s, sent)


class Late(list):
    """An answer during which he proposes something and tries something."""

    def __init__(self, virgil):
        self.virgil = virgil

    def __iter__(self):
        self.virgil.proposals.append({"id": "n", "sentence": "Install Blender.", "status": "building"})
        self.virgil.pending = "Text size 10 pt → 13 pt"
        yield "done", {"ok": True, "text": "I proposed it."}


class Folder(Case):
    def setUp(self):
        super().setUp()
        self.p = f"{self.home}/project"
        os.makedirs(f"{self.p}/src")
        self.write("src/a.txt", "one\n")
        self.write("gone.txt", "still here\n")
        self.write(".env", "KEY=1\n")

    def write(self, name, text):
        os.makedirs(os.path.dirname(f"{self.p}/{name}"), exist_ok=True)
        with open(f"{self.p}/{name}", "w", newline="") as f:
            f.write(text)

    def all(self, skip=()):
        out = {}
        for at, dirs, files in os.walk(self.p):
            dirs[:] = [d for d in dirs if d not in skip]
            for f in files:
                path = os.path.join(at, f)
                with open(path, "rb") as h:
                    out[os.path.relpath(path, self.p)] = (h.read(), os.stat(path).st_mode)
        return out

    def helper(self, script):
        self.program("claude", script)
        return self.tlonix("code", "claude", "--", "x", cwd=self.p)

    BUSY = "echo two > src/a.txt; rm gone.txt .env; mkdir -p new/deep; echo n > new/deep/file; ln -s /etc new/link; chmod +x src/a.txt"

    def test_undo_and_undo_of_the_undo_without_git(self):
        before = self.all()
        r = self.helper(self.BUSY)
        self.assertIn("tlonix code --undo", r.stderr)
        after = self.all()
        self.assertNotEqual(before, after)
        r = self.tlonix("code", "--undo", cwd=self.p)  # nobody to ask
        self.assertEqual((r.returncode, self.all()), (1, after))
        code, said = self.typed("n", "code", "--undo", cwd=self.p)
        self.assertEqual((code, self.all()), (1, after))
        for line in ("gone     .env", "gone     gone.txt", "changed  src/a.txt", "new      new/deep/file", "2 new files are deleted"):
            self.assertIn(line, said)
        code, said = self.typed("y", "code", "--undo", cwd=self.p)
        self.assertEqual((code, self.all()), (0, before), said)
        self.assertFalse(os.path.exists(f"{self.p}/new"))
        self.assertTrue(os.path.isdir("/etc"))
        r = self.tlonix("code", "--undo", "--yes", cwd=self.p)
        self.assertEqual((r.returncode, self.all()), (0, after), r.stderr)
        self.assertTrue(os.path.islink(f"{self.p}/new/link"))

    def test_a_project_with_git_keeps_its_own_git(self):
        git = lambda *a: subprocess.run(["git", "-C", self.p, "-c", "user.name=t", "-c", "user.email=t@example.invalid", *a], check=True, capture_output=True, env=self.env)
        self.write(".gitignore", ".env\ndist/\n")
        self.write(".gitattributes", "* text eol=crlf filter=loud\n")
        self.write("dist/made.js", "made\n")
        self.write("build/by-hand.sh", "mine\n")
        self.write("node_modules/x/index.js", "x\n")
        git("init", "-q")
        git("config", "maintenance.auto", "false")  # else git tidies up behind us, and its lock is in one picture and not in the other
        git("config", "filter.loud.clean", f"touch {self.home}/ran; cat")
        git("add", "gone.txt")
        git("commit", "-qm", "start")
        if os.path.exists(f"{self.home}/ran"):
            os.unlink(f"{self.home}/ran")
        self.write("staged.txt", "staged\n")
        its_own = {k: v for k, v in self.all().items() if k.startswith(".git/")}
        before = self.all()
        self.helper(self.BUSY + "; echo changed > dist/made.js; echo changed > build/by-hand.sh")
        r = self.tlonix("code", "--undo", "--yes", cwd=f"{self.p}/src")  # from inside it too
        self.assertEqual(r.returncode, 0, r.stderr)
        now = self.all()
        self.assertEqual({k: v for k, v in now.items() if k.startswith(".git/")}, its_own)
        self.assertEqual(now.pop("dist/made.js")[0], b"changed\n")  # what a build made is not kept
        before.pop("dist/made.js")
        self.assertEqual(now, before)
        self.assertFalse(os.path.exists(f"{self.home}/ran"), "a program named by the project was run")

    def test_what_was_not_kept_is_not_taken_for_new(self):
        """A large file made small, a build's folder no longer ignored, a project inside: they were there before."""
        subprocess.run(["git", "init", "-q", self.p], check=True, env=self.env)
        self.write(".gitignore", "dist\n")
        self.write("dist/x.js", "made\n")
        self.write("inner/.git/HEAD", "ref: x\n")
        self.write("inner/code", "theirs\n")
        self.write("data.db", "x" * (21 << 20))
        r = self.helper("echo small > data.db; rm .gitignore; rm -r inner/.git; echo n > new.txt")
        self.assertIn("data.db, too large", r.stderr)
        self.assertIn("inner, a project of its own", r.stderr)
        r = self.tlonix("code", "--undo", "--yes", cwd=self.p)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("Not kept then, so left as they are: data.db, dist/x.js, inner/code", r.stdout)
        for name, there in (("data.db", True), ("dist/x.js", True), ("inner/code", True), (".gitignore", True), ("new.txt", False)):
            self.assertEqual(os.path.exists(f"{self.p}/{name}"), there, name)

    def test_a_kept_file_that_grew_too_large_is_said(self):
        self.helper("head -c 22000000 /dev/zero > gone.txt")
        code, said = self.typed("n", "code", "--undo", cwd=self.p)
        self.assertIn("changed  gone.txt (as it is now is not kept, so this cannot be taken back)", said)

    def test_a_folder_that_may_not_be_written(self):
        self.helper("echo n > src/new; echo two > gone.txt; chmod 555 src")
        self.addCleanup(os.chmod, f"{self.p}/src", 0o755)
        if os.access(f"{self.p}/src", os.W_OK):
            self.skipTest("run as root")
        after = self.all()
        r = self.tlonix("code", "--undo", "--yes", cwd=self.p)
        self.assertEqual((r.returncode, self.all()), (1, after))
        self.assertIn("Nothing was changed: you may not write where src/new is.", r.stderr)
        self.assertNotIn("Traceback", r.stderr)

    def test_a_home_folder_in_git_is_not_the_project(self):
        subprocess.run(["git", "init", "-q", self.home], check=True, env=self.env)
        self.assertIn("This folder is kept", self.helper("true").stderr)

    def test_undo_takes_no_words(self):
        self.helper(self.BUSY)
        after = self.all()
        self.assertEqual(self.tlonix("code", "--undo", "src", "--yes", cwd=self.p).returncode, 1)
        self.assertIn("Usage: tlonix code", self.tlonix("code", "--undo", "--help", cwd=self.p).stdout)
        self.assertEqual(self.all(), after)

    def test_only_this_person_reads_it_and_twenty_stay(self):
        for i in range(23):
            self.helper(f"echo {i} > src/a.txt")
        store = f"{self.home}/.local/state/tlonix/before"
        self.assertEqual(os.stat(store).st_mode & 0o777, 0o700)
        [one] = os.listdir(store)
        refs = subprocess.run(["git", f"--git-dir={store}/{one}", "for-each-ref"], capture_output=True, text=True, check=True).stdout
        self.assertEqual(len(refs.splitlines()), 20)

    def test_the_helper_starts_all_the_same(self):
        self.program("claude", "echo started")
        r = self.tlonix("code", "claude", cwd=self.home)  # the home folder is not a project
        self.assertIn("started", r.stdout)
        self.assertIn("not kept", r.stderr)
        r = self.tlonix("code", "claude", cwd=self.p, TLONIX_CODE_KEEP="0")
        self.assertEqual((r.stdout, r.stderr), ("started\n", ""))
        self.assertIn("Nothing is kept", self.tlonix("code", "--undo", cwd=self.p).stderr)


class Helpers(Case):
    def test_add_shows_asks_and_can_be_taken_back(self):
        self.program("gemini", f'echo "$*" >> {self.home}/ran; mkdir -p ~/.gemini; if [ "$2" = add ]; then echo \'{{"mcpServers":{{"tlonix":{{}}}}}}\' > ~/.gemini/settings.json; else echo "{{}}" > ~/.gemini/settings.json; fi')
        code, said = self.typed("n", "agents", "add", "gemini")
        self.assertEqual(code, 1)
        self.assertIn("run: gemini mcp add --scope user tlonix tlonix mcp", said)
        self.assertFalse(os.path.lexists(f"{self.home}/.gemini"))
        code, said = self.typed("y", "agents", "add", "gemini")
        self.assertEqual(code, 0, said)
        with open(f"{self.home}/.gemini/skills/tlonix/SKILL.md") as f:
            self.assertIn("This computer runs Tlonix", f.read())
        row = next(a for a in json.loads(self.tlonix("agents", "--json").stdout)["agents"] if a["command"] == "gemini")
        self.assertEqual((row["here"], row["knowsThisComputer"], row["hasItsTools"]), (True, True, True))
        self.assertIn("nothing else to do", self.tlonix("agents", "add", "gemini").stdout)
        self.assertEqual(self.tlonix("agents", "remove", "gemini", "--yes").returncode, 0)
        self.assertFalse(os.path.lexists(f"{self.home}/.gemini/skills/tlonix"))
        with open(f"{self.home}/ran") as f:
            self.assertEqual(f.read(), "mcp add --scope user tlonix tlonix mcp\nmcp remove --scope user tlonix\n")

    def test_a_file_of_the_persons_keeps_the_rest(self):
        self.program("opencode")
        path = f"{self.home}/.config/opencode/opencode.json"
        os.makedirs(os.path.dirname(path))
        mine = {"model": "a/b", "mcp": {"servers": {"other": {"type": "local", "command": ["x"]}}}}
        with open(path, "w") as f:
            json.dump(mine, f)
        os.chmod(path, 0o600)
        self.tlonix("agents", "add", "opencode", "--yes")
        with open(path) as f:
            now = json.load(f)
        self.assertEqual(now["mcp"]["servers"]["tlonix"], {"type": "local", "command": ["tlonix", "mcp"]})
        self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
        self.tlonix("agents", "remove", "opencode", "--yes")
        with open(path) as f:
            self.assertEqual(json.load(f), mine)
        with open(path, "w") as f:
            f.write("{ // mine\n}")
        r = self.tlonix("agents", "add", "opencode", "--yes")
        self.assertIn("yours to change", r.stdout)
        with open(path) as f:
            self.assertEqual(f.read(), "{ // mine\n}")

    def test_a_file_made_elsewhere_is_left_alone(self):
        """As Home Manager makes them: a link to a file nobody may write."""
        self.program("opencode")
        os.makedirs(f"{self.home}/store")
        with open(f"{self.home}/store/opencode.json", "w") as f:
            f.write("{}")
        os.makedirs(f"{self.home}/.config/opencode")
        os.symlink(f"{self.home}/store/opencode.json", f"{self.home}/.config/opencode/opencode.json")
        os.chmod(f"{self.home}/store", 0o555)
        self.addCleanup(os.chmod, f"{self.home}/store", 0o755)
        r = self.tlonix("agents", "add", "opencode", "--yes")
        self.assertIn("yours to change", r.stdout)
        self.assertNotIn("Traceback", r.stderr)

    def test_a_file_named_like_a_helper_is_not_one(self):
        me, it = pty.openpty()
        p = subprocess.Popen(["setsid", "--ctty", "--wait", "tail", "claude", "-f", "/dev/null"], stdin=it, stdout=it, stderr=it, cwd=self.bin)
        self.addCleanup(lambda: (p.kill(), p.wait(), os.close(it), os.close(me)))
        time.sleep(0.5)
        self.assertEqual([r for r in json.loads(self.tlonix("agents", "running", "--json").stdout)["running"] if r["folder"] == self.bin], [])

    def test_whether_it_works_or_waits(self):
        os.makedirs(f"{self.home}/project")
        os.makedirs(f"{self.home}/.claude/sessions")
        self.program("claude", "sleep 20 & wait")
        me, it = pty.openpty()
        subprocess.run(["sh", "-c", 'setsid --ctty claude <&3 >&3 2>&3 &'], preexec_fn=lambda: os.dup2(it, 3), close_fds=False, cwd=f"{self.home}/project", env=self.env, check=True)

        def rows():
            return [r for r in json.loads(self.tlonix("agents", "running", "--json").stdout)["running"] if r["folder"] == f"{self.home}/project"]

        found = []
        try:
            time.sleep(0.5)
            found = rows()
            self.assertEqual([(r["agent"], r["does"]) for r in found], [("claude", "")])  # it has said nothing yet
            pid = found[0]["pid"]
            with open(f"/proc/{pid}/stat") as f:
                began = f.read().rpartition(")")[2].split()[19]
            for told, does in (({"status": "busy"}, "works"), ({"status": "idle"}, "waits"), ({"status": "waiting"}, "waits"), ({"status": "something new"}, ""), ({"status": "idle", "procStart": "1"}, ""), ([], "")):
                with open(f"{self.home}/.claude/sessions/{pid}.json", "w") as f:
                    json.dump(told and {"procStart": began, "statusUpdatedAt": 1798318561695} | told, f)
                self.assertEqual([(r["does"], r["then"]) for r in rows()], [(does, 1798318561 if does else 0)], told)
        finally:
            for r in found:
                os.kill(r["pid"], signal.SIGTERM)
            os.close(me)
            os.close(it)

    def test_what_is_at_work(self):
        os.makedirs(f"{self.home}/project")
        self.program("codex", "sleep 20 & wait")
        me, it = pty.openpty()
        # (At a terminal of its own and nobody's child: these tests may themselves be run by a helper.)
        subprocess.run(["sh", "-c", 'setsid --ctty codex <&3 >&3 2>&3 &'], pass_fds=(), preexec_fn=lambda: os.dup2(it, 3), close_fds=False, cwd=f"{self.home}/project", env=self.env | {"ZELLIJ_SESSION_NAME": "calm-sky"}, check=True)
        rows = []
        try:
            time.sleep(0.5)
            rows = [r for r in json.loads(self.tlonix("agents", "running", "--json").stdout)["running"] if r["folder"] == f"{self.home}/project"]
            self.assertEqual([(r["agent"], r["session"]) for r in rows], [("codex", "calm-sky")])
            self.assertLess(abs(rows[0]["since"] - time.time()), 30)
            self.assertEqual((rows[0]["does"], rows[0]["then"]), ("", 0))  # (Codex does not say)
            # Typed again in that folder, it goes there; it does not start a second one.
            self.program("zellij", f'echo "$*" >> {self.home}/went')
            code, said = self.typed("y", "code", "codex", cwd=f"{self.home}/project")
            self.assertEqual(code, 0, said)
            with open(f"{self.home}/went") as f:
                self.assertEqual(f.read(), "attach calm-sky\n")
        finally:
            for r in rows:
                os.killpg(r["pid"], signal.SIGKILL)
            os.close(me)
            os.close(it)


class Ports(Case):
    """tlonix ports: what runs on which port, and stopping it."""

    def serve(self, host="127.0.0.1"):
        os.makedirs(f"{self.home}/shop", exist_ok=True)
        for port in range(21000, 21400):  # (below those the system picks)
            try:
                socket.create_server((host, port)).close()
                break
            except OSError:
                continue
        p = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", host, "--directory=--password=hunter2"], cwd=f"{self.home}/shop", env=self.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(p.wait)
        self.addCleanup(p.kill)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), 1).close()
                break
            except OSError:
                time.sleep(0.05)
        return p, port

    def test_a_server_is_named_with_its_folder_and_stopped_only_after_a_yes(self):
        p, port = self.serve()
        row = next(r for r in json.loads(self.tlonix("ports", "--json").stdout)["ports"] if r["port"] == port)
        self.assertEqual((row["pid"], row["folder"], row["othersCanReachIt"]), (p.pid, f"{self.home}/shop", False))
        self.assertIn("http.server", row["command"])
        self.assertNotIn("hunter2", row["command"])
        r = self.tlonix("ports", "stop", str(port))
        self.assertEqual(r.returncode, 1)
        self.assertIn("Nothing was stopped", r.stderr)
        code, said = self.typed("n", "ports", "stop", str(port))
        self.assertEqual((code, p.poll()), (1, None), said)
        code, said = self.typed("y", "ports", "stop", str(port))
        self.assertEqual(code, 0, said)
        self.assertIn(f"Port {port} is free", said)
        self.assertIsNotNone(p.wait(5))
        self.assertIn("None of your programs answers on port", self.tlonix("ports", "stop", str(port), "--yes").stderr)

    def test_one_that_others_can_reach_says_so(self):
        _, port = self.serve("0.0.0.0")
        said = self.tlonix("ports").stdout
        self.assertIn(f"  {port} ", said)
        self.assertIn("other computers on the network", said)


class Box(Case):
    """tlonix code --box: a helper that sees the project and nothing else of the person's."""

    def setUp(self):
        super().setUp()
        self.shop = f"{self.home}/shop"
        for d, f in ((".ssh", "id"), ("photos", "a"), ("shop", "main.c")):
            os.makedirs(f"{self.home}/{d}")
            with open(f"{self.home}/{d}/{f}", "w") as o:
                o.write(f"the {f}")
        for line in ("init -q", "config user.name Ada", "config user.email ada@example.org"):
            subprocess.run(["git", "-C", self.shop, *line.split()], check=True, env=self.env)
        # (The helper is a shell here, from the store as a real one is.)
        os.symlink(os.path.realpath(shutil.which("bash")), f"{self.bin}/claude")
        self.env |= {"TLONIX_CODE_KEEP": "0", "MY_TOKEN": "abc", "ANTHROPIC_BASE_URL": "http://here"}

    def boxed(self, script):
        r = self.tlonix("code", "--box", "claude", "--", "-c", script, cwd=self.shop)
        if re.search("bwrap: .*(Operation not permitted|Permission denied)", r.stderr):
            self.no_box()
        return r

    def test_it_works_in_the_project_and_finds_nothing_else(self):
        r = self.boxed("ls -A ~; cat ~/.ssh/id ~/photos/a; echo token=$MY_TOKEN base=$ANTHROPIC_BASE_URL; echo new > new.txt; echo mine > ~/kept")
        self.assertEqual(r.stdout.split(), ["shop", "token=", "base=http://here"], r.stderr)
        self.assertTrue(os.path.exists(f"{self.shop}/new.txt"))
        self.assertFalse(os.path.exists(f"{self.home}/kept"))
        self.assertEqual(self.boxed("cat ~/kept").stdout, "mine\n")

    def test_it_commits_as_the_person_and_leaves_nothing_that_runs_outside(self):
        r = self.boxed("git add -A && git commit -qm one && git log --format=%an -1; echo x > .git/hooks/post-commit || echo no; echo x >> .git/config || echo no")
        self.assertEqual(r.stdout.split(), ["Ada", "no", "no"], r.stderr)

    def test_a_box_around_everything_is_refused(self):
        for where, why in ((self.home, "Go into a project first"), (f"{self.home}/.ssh", "not a project")):
            r = self.tlonix("code", "--box", "claude", cwd=where)
            self.assertEqual(r.returncode, 1)
            self.assertIn(why, r.stderr)


class Safety(Case):
    """tlonix safety: what each level says is so. (That the box holds against Docker, Nix and the desktop: login.nix.)"""

    def setUp(self):
        super().setUp()
        self.shop, self.file = f"{self.home}/shop", f"{self.home}/.config/tlonix/coding-safety.json"
        for path in (".ssh/id", ".config/chromium/Login Data", "shop/main.c", "letter.txt", ".bashrc", ".netrc"):
            os.makedirs(os.path.dirname(f"{self.home}/{path}"), exist_ok=True)
            with open(f"{self.home}/{path}", "w") as f:
                f.write(f"in {path}\n")
        os.symlink(os.path.realpath(shutil.which("bash")), f"{self.bin}/claude")
        self.env |= {"TLONIX_CODE_KEEP": "0"}

    def set(self, *what):
        r = self.tlonix("safety", "set", *what, "--json")
        said = json.loads(r.stdout)
        if r.returncode and "do not start here" in said["error"]:
            self.no_box()
        return r.returncode, said

    def run_in(self, script):
        return self.tlonix("code", "claude", "--", "-c", script, cwd=self.shop)

    def test_every_level_says_what_can_still_go_wrong(self):
        s = json.loads(self.tlonix("safety", "--json").stdout)
        self.assertEqual((s["level"], [v["id"] for v in s["levels"]]), ("open", ["open", "protected", "locked"]))
        for v in s["levels"]:
            self.assertTrue(v["means"] and v["stillPossible"], v["id"])
        shown = self.tlonix("safety").stdout
        for v in s["levels"]:
            for line in v["means"] + v["stillPossible"]:
                self.assertIn(line, shown)
        self.assertIn("does not change what Virgil may do", shown)

    def test_open_is_everything(self):
        self.assertEqual(self.run_in("cat ~/.ssh/id").stdout, "in .ssh/id\n")

    def test_a_choice_nobody_can_read_starts_nothing(self):
        os.makedirs(os.path.dirname(self.file), exist_ok=True)
        with open(self.file, "w") as f:
            f.write('{"level": "protectd"}')
        r = self.run_in("echo started")
        self.assertNotIn("started", r.stdout)
        self.assertEqual(r.returncode, 1)
        self.assertIn("Choose again", r.stderr)

    def test_a_wrong_choice_changes_nothing(self):
        for what in (("safe",), ("locked", ".ssh"), ("locked", "/etc"), ("locked", "nowhere"), ("locked", ".")):
            r = self.tlonix("safety", "set", *what, "--json")
            self.assertEqual(r.returncode, 1)
            self.assertTrue(json.loads(r.stdout)["error"])
        self.assertFalse(os.path.exists(self.file))

    def test_the_helper_cannot_choose(self):
        self.env["TLONIX_BOX"] = "protected"
        self.assertIn("Not from inside", json.loads(self.tlonix("safety", "set", "open", "--json").stdout)["error"])

    def test_protected(self):
        code, s = self.set("protected")
        self.assertEqual((code, s["level"], s["running"] >= 0), (0, "protected", True))
        r = self.run_in(f"cat ~/letter.txt; echo new > new.txt; cat ~/.ssh/id '{self.home}/.config/chromium/Login Data' ~/.netrc; echo x >> ~/.bashrc; echo '{{\"level\":\"open\"}}' > {self.file}; rm -f {self.file}; echo end")
        self.assertEqual(r.stdout, "in letter.txt\nend\n", r.stderr)
        self.assertTrue(os.path.exists(f"{self.shop}/new.txt"))
        self.assertEqual(json.loads(self.tlonix("safety", "--json").stdout)["level"], "protected")
        with open(f"{self.home}/.bashrc") as f:
            self.assertEqual(f.read(), "in .bashrc\n")
        self.assertEqual(self.run_in("exit 7").returncode, 7)
        # And back, in one step.
        self.assertEqual(self.set("open")[1]["level"], "open")
        self.assertEqual(self.run_in("cat ~/.ssh/id").stdout, "in .ssh/id\n")

    def test_every_place_of_passwords_is_out_of_sight(self):
        sys.path.insert(0, os.environ["AGENTS"] + "/lib")
        from tlonix_agents import safety

        places = [f"{d}/x" for d in safety.SECRET] + safety.SECRET_FILES
        for path in places:
            os.makedirs(os.path.dirname(f"{self.home}/{path}"), exist_ok=True)
            with open(f"{self.home}/{path}", "w") as f:
                f.write("a-secret\n")
        find = "grep -rsl a-secret ~; echo end"
        self.assertEqual(len(self.run_in(find).stdout.split()), len(places) + 1)
        for level in (["protected"], ["locked", "shop"]):
            self.set(*level)
            r = self.run_in(find)
            self.assertEqual(r.stdout, "end\n", r.stderr)

    def test_signed_in_as_before_and_once_more(self):
        os.makedirs(f"{self.home}/.claude")
        with open(f"{self.home}/.claude/.credentials.json", "w") as f:
            f.write("signed-in\n")
        look = "cat ~/.claude/.credentials.json; echo end"
        self.set("protected")
        self.assertEqual(self.run_in(look).stdout, "signed-in\nend\n")
        self.set("locked", "shop")
        self.assertEqual(self.run_in(look).stdout, "end\n")
        self.run_in("mkdir -p ~/.claude; echo its-own > ~/.claude/.credentials.json")
        self.assertEqual(self.run_in(look).stdout, "its-own\nend\n")
        with open(f"{self.home}/.claude/.credentials.json") as f:
            self.assertEqual(f.read(), "signed-in\n")

    def test_locked(self):
        self.set("protected")
        self.assertIn("until you name the folders", self.tlonix("safety", "set", "locked").stdout)
        self.assertEqual(self.set("locked", "shop")[1]["folders"], ["shop"])
        r = self.run_in("ls ~; cat ~/letter.txt ~/.ssh/id; echo end")
        self.assertEqual(r.stdout.split(), ["shop", "end"], r.stderr)


class Loki(Case):
    """Beside Loki's agent (loki.py), with stand-ins for it and for systemctl. With the real ones: login.nix."""

    def setUp(self):
        super().setUp()
        self.shop, self.asked = f"{self.home}/shop", f"{self.home}/asked"
        os.makedirs(self.shop)
        with open(f"{self.shop}/main.c", "w") as f:
            f.write("first\n")
        self.program("systemctl", f'echo "$*" >> {self.asked}; case "$*" in *show*) echo ActiveState=active ;; esac')
        self.write(f"{self.run_dir}/tlonix-loki-level.json", {"level": "open", "folders": []})
        self.sessions()

    def write(self, path, value):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + ".new", "w") as f:
            json.dump(value, f)
        os.replace(path + ".new", path)

    def sessions(self, *rows):
        self.write(f"{self.home}/.loki/open-tabs.json", [{"tab": t, "dir": self.shop, "agent": "claude", "working": w} for t, w in rows])

    def choose(self, level):
        self.write(f"{self.home}/.config/tlonix/coding-safety.json", {"level": level, "folders": []})

    def beside(self):
        p = subprocess.Popen([os.environ["AGENTS"] + "/bin/tlonix-agents", "loki-beside"], env=self.env, stderr=subprocess.PIPE, text=True)
        late = threading.Timer(60, p.kill)  # (a line that never comes is a failure, not a wait)
        late.start()
        for f in (p.stderr.close, p.wait, p.kill, late.cancel):
            self.addCleanup(f)
        time.sleep(1.5)
        return p

    def saw(self, what, seconds=30):
        for _ in range(seconds * 5):
            if os.path.exists(self.asked):
                with open(self.asked) as f:
                    if what in f.read():
                        return True
            time.sleep(0.2)
        return False

    def test_a_task_from_loki_can_be_taken_back_and_only_the_last_one(self):
        p = self.beside()
        self.sessions(("shop", False))
        self.assertIn("before the work", p.stderr.readline())
        with open(self.asked) as f:
            still = [line.split()[1] for line in f if "freeze" in line or "thaw" in line]
        self.assertEqual(still, ["freeze", "thaw"], "the copy comes before the work, and the agent goes on")
        self.sessions(("shop", True))
        time.sleep(4)
        with open(f"{self.shop}/main.c", "w") as f:
            f.write("second\n")
        self.sessions(("shop", False))
        self.assertIn("after the work", p.stderr.readline())
        with open(f"{self.shop}/main.c", "w") as f:
            f.write("third\n")
        for wanted in ("second\n", "third\n"):  # (and an undo of the undo)
            r = self.tlonix("code", "--undo", "--yes", cwd=self.shop)
            self.assertEqual(r.returncode, 0, r.stderr)
            with open(f"{self.shop}/main.c") as f:
                self.assertEqual(f.read(), wanted)

    def test_a_new_level_restarts_the_agent_when_nothing_works_in_it(self):
        self.choose("protected")
        self.assertIn("Loki's agent still works at Open", self.tlonix("safety").stdout)
        self.beside()
        self.assertTrue(self.saw("restart loki-agent.service"))

    def test_work_is_not_cut_off_for_it(self):
        self.sessions(("shop", True))
        self.choose("protected")
        self.beside()
        self.assertFalse(self.saw("restart", seconds=6))

    def test_the_same_level_restarts_nothing(self):
        self.choose("open")
        self.beside()
        self.assertFalse(self.saw("restart", seconds=5))
        self.assertNotIn("still works at", self.tlonix("safety").stdout)


class GitHub(unittest.TestCase):
    """The key stays outside (doors.py), against a stand-in for GitHub."""

    KEY = "gho_the-real-key"

    def setUp(self):
        import http.client
        import importlib.util
        import types

        spec = importlib.util.spec_from_file_location("doors", os.environ["AGENTS"] + "/lib/tlonix_agents/doors.py")
        doors = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(doors)
        self.seen = seen = []

        class Hub(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = b""
                if "chunked" in self.headers.get("transfer-encoding", ""):
                    while n := int(self.rfile.readline(), 16):
                        body += self.rfile.read(n)
                        self.rfile.readline()
                    self.rfile.readline()
                else:
                    body = self.rfile.read(int(self.headers.get("content-length") or 0))
                seen.append(types.SimpleNamespace(path=self.path, host=self.headers["host"], signed=self.headers.get("authorization"), body=body))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"answer")

            do_GET = do_POST

        hub = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Hub)
        threading.Thread(target=hub.serve_forever, daemon=True).start()
        self.addCleanup(hub.server_close)
        self.addCleanup(hub.shutdown)
        self.doors = doors.Doors(key=self.KEY, connect=lambda host, timeout: http.client.HTTPConnection("127.0.0.1", hub.server_address[1], timeout=timeout))
        self.addCleanup(self.doors.close)

    def api(self, host, **more):
        import http.client

        c = http.client.HTTPConnection(host)
        c.sock = socket.socket(socket.AF_UNIX)
        c.sock.connect(f"{self.doors.at}/github")
        c.request("POST", "/user", headers={"Authorization": "token kept-outside-the-box"}, **more)
        return c.getresponse().read()

    def test_the_helper_is_given_no_key(self):
        told = json.dumps(self.doors.env)
        for folder, _, files in os.walk(self.doors.at):
            for name in (n for n in files if os.path.isfile(f"{folder}/{n}")):
                with open(f"{folder}/{name}") as f:
                    told += f.read()
        self.assertNotIn(self.KEY, told)

    def test_github_gets_the_key_and_others_do_not(self):
        self.assertEqual(self.api("api.github.com", body=b"abc"), b"answer")
        self.api("files.example.org", body=b"abc")
        self.api("api.github.com.example.org")
        self.assertEqual([s.signed for s in self.seen], [f"token {self.KEY}", None, None])
        self.assertEqual(self.seen[0].body, b"abc")

    def test_git_goes_through_and_a_guess_does_not(self):
        import urllib.error
        import urllib.request

        here = self.doors.env["GIT_CONFIG_KEY_0"].removeprefix("url.").removesuffix(".insteadOf")
        self.assertEqual(urllib.request.urlopen(f"{here}ada/shop.git/info/refs?service=git-upload-pack").read(), b"answer")
        self.assertEqual((self.seen[0].host, self.seen[0].path), ("github.com", "/ada/shop.git/info/refs?service=git-upload-pack"))
        self.assertTrue(self.seen[0].signed.startswith("Basic "))
        root = "/".join(here.split("/")[:3])
        for path in ("/ada/shop.git/info/refs", "/guess/ada/shop.git", "/"):
            with self.assertRaises(urllib.error.HTTPError) as e:
                urllib.request.urlopen(root + path)
            self.assertEqual(e.exception.code, 403)
        self.assertEqual(len(self.seen), 1)

    def test_what_git_sends_in_pieces_arrives_whole(self):
        import http.client

        c = http.client.HTTPConnection("api.github.com")
        c.sock = socket.socket(socket.AF_UNIX)
        c.sock.connect(f"{self.doors.at}/github")
        c.request("POST", "/x", body=iter([b"a" * 70000, b"b"]), headers={"Transfer-Encoding": "chunked"}, encode_chunked=True)
        self.assertEqual(c.getresponse().read(), b"answer")
        self.assertEqual(len(self.seen[0].body), 70001)


class Ollama(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, models):
        self.models, self.made = models, []
        super().__init__(("127.0.0.1", 0), OllamaAnswers)
        threading.Thread(target=self.serve_forever, daemon=True).start()


class OllamaAnswers(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def answer(self, body):
        data = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.answer({"models": [{"name": n, "size": m["size"], **({"remote_host": "https://ollama.com"} if m.get("cloud") else {})} for n, m in self.server.models.items()]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        if self.path == "/api/create":
            self.server.made.append(body)
            return self.answer({"status": "success"})
        m = self.server.models[body["model"]]
        self.answer({"capabilities": ["completion", *m.get("can", ["tools"])], "model_info": {"any.context_length": m.get("holds", 262144)}})


class Here(Case):
    """tlonix code --here: a helper with a model on this computer."""

    GB = 10**9

    def ollama(self, memory, **models):
        o = Ollama({n.replace("__", ":").replace("_", "."): m for n, m in models.items()})
        self.addCleanup(o.server_close)
        self.addCleanup(o.shutdown)
        with open(f"{self.home}/meminfo", "w") as f:
            f.write(f"MemTotal:       {memory * self.GB // 1024} kB\nMemFree: 1 kB\n")
        self.env |= {"OLLAMA_HOST": f"127.0.0.1:{o.server_port}", "TLONIX_MEMINFO": f"{self.home}/meminfo", "TLONIX_CODE_KEEP": "0"}
        for h in ("opencode", "codex", "claude"):
            self.program(h, f'env > "{self.home}/{h}.env"; for a in "$@"; do echo "$a"; done')
        self.base = f"http://127.0.0.1:{o.server_port}"
        return o

    def had(self, helper):
        with open(f"{self.home}/{helper}.env") as f:
            return dict(line.rstrip("\n").split("=", 1) for line in f if "=" in line)

    def test_the_largest_that_fits_and_can_work_with_files_with_the_memory_it_needs(self):
        o = self.ollama(32, big__70b={"size": 40 * self.GB}, blind__20b={"size": 20 * self.GB, "can": []}, forgets__14b={"size": 15 * self.GB, "holds": 8192},
                        faraway__1t={"size": 5 * self.GB, "cloud": True}, good__20b={"size": 14 * self.GB}, small__1b={"size": self.GB})
        r = self.tlonix("code", "--here", "codex", "--", "fix the test")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(o.made, [{"model": "tlonix-good-20b:latest", "from": "good:20b", "parameters": {"num_ctx": 65536}, "stream": False}])
        self.assertEqual(r.stdout.splitlines(), ["--oss", "--local-provider", "ollama", "-m", "tlonix-good-20b:latest", "-c", 'web_search="disabled"', "-c", "model_context_window=65536", "fix the test"])
        self.assertEqual(self.had("codex")["CODEX_OSS_BASE_URL"], f"{self.base}/v1")
        self.assertIn("codex with good:20b, on this computer", r.stderr)

    def test_each_helper_is_told_when_it_starts_and_its_own_settings_stay(self):
        self.ollama(32, good__20b={"size": 14 * self.GB})
        r = self.tlonix("code", "--here", "claude")
        self.assertEqual(r.stdout.splitlines(), ["--model", "tlonix-good-20b:latest"], r.stderr)
        had = self.had("claude")
        self.assertEqual((had["ANTHROPIC_BASE_URL"], had["ANTHROPIC_API_KEY"], had["ANTHROPIC_DEFAULT_HAIKU_MODEL"]), (self.base, "", "tlonix-good-20b:latest"))
        self.assertEqual(had["CLAUDE_CODE_MAX_CONTEXT_TOKENS"], "65536")
        r = self.tlonix("code", "--here")
        self.assertEqual(r.returncode, 0, r.stderr)
        own = json.loads(self.had("opencode")["OPENCODE_CONFIG_CONTENT"])
        self.assertEqual((own["model"], own["share"]), ("ollama/tlonix-good-20b:latest", "disabled"))
        self.assertEqual(own["provider"]["ollama"]["models"]["tlonix-good-20b:latest"]["limit"]["context"], 65536)
        self.assertEqual(own["provider"]["ollama"]["options"]["baseURL"], f"{self.base}/v1")
        self.assertFalse([d for d in (".claude", ".codex", ".config/opencode") if os.path.exists(f"{self.home}/{d}")])

    def test_no_model_good_enough_one_that_fits_is_offered_and_fetched_only_after_a_yes(self):
        o = self.ollama(32, small__1b={"size": self.GB})
        self.program("ollama", f'echo "$*" >> "{self.home}/pulled"')
        r = self.tlonix("code", "--here")
        self.assertEqual(r.returncode, 1)
        self.assertIn("ollama pull gpt-oss:20b", r.stderr)
        code, said = self.typed("n", "code", "--here")
        self.assertEqual(code, 1, said)
        self.assertIn("13.8 GB to download", said)
        self.assertFalse(os.path.exists(f"{self.home}/pulled"))
        o.models["gpt-oss:20b"] = {"size": 14 * self.GB}
        o.models.pop("small:1b")
        self.assertEqual(self.tlonix("code", "--here").returncode, 0)

    def test_what_cannot_work_is_said_in_plain_words(self):
        o = self.ollama(8, small__1b={"size": self.GB}, blind__4b={"size": 4 * self.GB, "can": []})
        for args, why in ((["--here"], "This computer has 8.0 GB of memory"), (["--here", "--model", "blind:4b"], "cannot use tools"), (["--here", "--model", "none"], "is not on this computer"),
                          (["--here", "aider"], "aider"), (["--model", "small:1b"], "tlonix code --here --model small:1b")):
            r = self.tlonix("code", *args)
            self.assertEqual(r.returncode, 1, args)
            self.assertIn(why, r.stderr)
            self.assertNotIn("Traceback", r.stderr)
        self.assertEqual(self.tlonix("code", "--here", "--model", "small:1b").returncode, 0)
        o.shutdown()
        o.server_close()
        self.assertIn("tlonix.ai.local.enable = true;", self.tlonix("code", "--here").stderr)


class Text(Case):
    def test_every_command_it_names_answers_in_json_and_changes_nothing(self):
        self.start()
        with open(f"{ABOUT}/AGENTS.md") as f:
            text = f.read()
        named = re.findall(r"^- `tlonix (\w+) --json`", text, re.M)
        self.assertGreaterEqual(set(named), {"status", "doctor", "generations", "settings", "programs", "keys", "playing", "ports"})
        self.assertFalse(set(named) & {"ask", "explain", "mcp", "update", "rollback"})
        for name in named:
            r = self.tlonix(name, "--json")
            self.assertIsInstance(json.loads(r.stdout), dict, f"{name}: {r.stderr}")
        self.assertNotIn("@", text)
        self.assertNotRegex(text, r"(?m)^\[")
        with open(f"{ABOUT}/skill/tlonix/SKILL.md") as f:
            skill = f.read()
        self.assertTrue(skill.startswith("---\nname: tlonix\ndescription: "))
        self.assertLessEqual(len(skill.splitlines()[2]), 1024)
        self.assertTrue(skill.endswith(text))

    def test_programs_come_from_the_menu(self):
        apps = f"{self.home}/share/applications"
        os.makedirs(apps)
        for name, more in (("b", ""), ("a", "NoDisplay=true\n")):
            with open(f"{apps}/{name}.desktop", "w") as f:
                f.write(f"[Desktop Entry]\nType=Application\nName=Prog {name}\nExec=prog-{name} %U\nKeywords=100% sure;\n{more}[Desktop Action x]\nName=No\n")
        os.makedirs(f"{self.home}/system")
        with open(f"{self.home}/system/tlonix.json", "w") as f:
            json.dump({"packages": ["blender"]}, f)
        with open(f"{self.home}/facts.json", "w") as f:
            json.dump({"flake": f"{self.home}/system", "systemSettings": "tlonix.json"}, f)
        found = json.loads(self.tlonix("programs", "prog", "--json").stdout)
        self.assertEqual([(a["id"], a["command"]) for a in found["menu"]], [("b", "prog-b")])
        self.assertEqual(found["addedWithVirgil"], ["blender"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
