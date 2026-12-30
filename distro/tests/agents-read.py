#!/usr/bin/env python3
"""Do the coding agents really read what Tlonix puts in /etc for them?

    agents-read.py ABOUT CLAUDE CODEX [OPENCODE] [GEMINI]

ABOUT is what distro/pkgs/agents makes (AGENTS.md, skill/); the others are the
programs, or "-" to leave one out. Each is started for one question with an
empty home folder, an /etc that holds nothing but the file under test, no
network, and a made-up model on 127.0.0.1 that writes down what it is sent.
The program passes when our text is in it, and the same program without the
file must fail, or the test would prove nothing.

Run by hand when an agent changes: Claude Code is not free software, and
together they are most of a gigabyte. Needs bubblewrap.
"""

import http.server
import json
import os
import subprocess
import sys
import tempfile
import threading

PORT = 8765
SIGNED_IN = []  # the file that spares Gemini CLI its question how to sign in


def inside(argv, log):
    """In the sandbox: the made-up model, and then the program."""
    heard = []

    class Model(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            heard.append(self.rfile.read(int(self.headers.get("content-length") or 0)).decode("utf-8", "replace"))
            self.send_response(400)
            self.end_headers()
            self.wfile.write(b'{"type":"error","error":{"type":"invalid_request_error","message":"that is all I wanted to know"}}')

        def do_GET(self):
            self.send_response(404)
            self.end_headers()

        def log_message(self, *a):
            pass

    threading.Thread(target=http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Model).serve_forever, daemon=True).start()
    try:
        r = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=60)
        said = r.stdout + r.stderr
    except subprocess.TimeoutExpired:
        said = "(stopped after a minute)"
    json.dump({"heard": heard, "said": said[-2000:]}, open(log, "w"))


def run(argv, etc, env):
    with tempfile.TemporaryDirectory() as work:
        log = os.path.join(work, "log.json")
        os.makedirs(f"{work}/home/project")
        me = os.path.realpath(__file__)
        for path, src in etc.items():
            if path.startswith("/work/"):  # in the person's own folder it is a link, as `tlonix agents add` makes it
                os.makedirs(os.path.dirname(work + path[5:]), exist_ok=True)
                os.symlink(src, work + path[5:])
        binds = [x for path, src in etc.items() if not path.startswith("/work/") for x in ("--ro-bind", src, path)]
        command = ["bwrap", "--unshare-all", "--die-with-parent", "--ro-bind", "/nix", "/nix", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--tmpfs", "/etc", *binds,
                   "--bind", work, "/work", "--ro-bind", me, "/test.py", *(["--ro-bind", SIGNED_IN[0], "/signed-in.json"] if SIGNED_IN else []), "--chdir", "/work/home/project", "--clearenv",
                   "--setenv", "HOME", "/work/home", "--setenv", "PATH", os.path.dirname(os.path.realpath(sys.executable)) + ":" + os.environ.get("TOOLS", ""),
                   *[x for k, v in env.items() for x in ("--setenv", k, v)],
                   os.path.realpath(sys.executable), "/test.py", "--inside", "/work/log.json", *argv]
        r = subprocess.run(command, capture_output=True, text=True)
        try:
            return json.load(open(log))
        except OSError:
            return {"heard": [], "said": r.stderr}


def main():
    about, *programs = sys.argv[1:]
    about = os.path.realpath(about)
    programs += ["-"] * (4 - len(programs))
    url = f"http://127.0.0.1:{PORT}"
    config = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    config.write(json.dumps({"instructions": ["/etc/tlonix/AGENTS.md"]}))
    config.close()
    signed_in = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    signed_in.write(json.dumps({"security": {"auth": {"selectedType": "gemini-api-key"}}}))
    signed_in.close()
    SIGNED_IN.append(signed_in.name)
    always, skill = "This computer runs Tlonix", "How this computer works (Tlonix"
    provider = 'model_providers.none={name="none",base_url="%s/v1",wire_api="responses",request_max_retries=0,stream_max_retries=0}' % url
    tests = [
        ("Claude Code", programs[0], ["-p", "hello"], {"/etc/claude-code/CLAUDE.md": f"{about}/AGENTS.md"}, always, {"ANTHROPIC_BASE_URL": url, "ANTHROPIC_API_KEY": "none", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1"}),
        ("Codex", programs[1], ["exec", "--skip-git-repo-check", "-c", provider, "-c", "model_provider=none", "hello"], {"/etc/codex/skills/tlonix": f"{about}/skill/tlonix"}, skill, {}),
        ("opencode", programs[2], ["run", "--model", "none/none", "hello"], {"/etc/opencode/opencode.json": config.name, "/etc/tlonix/AGENTS.md": f"{about}/AGENTS.md"}, always, {"OPENCODE_CONFIG_CONTENT": json.dumps({"provider": {"none": {"npm": "@ai-sdk/openai-compatible", "name": "none", "options": {"baseURL": url + "/v1", "apiKey": "none"}, "models": {"none": {"name": "none"}}}}}), "OPENCODE_DISABLE_MODELS_FETCH": "1"}),
        ("Gemini CLI", programs[3], ["-p", "hello", "--skip-trust"], {"/work/home/.gemini/skills/tlonix": f"{about}/skill/tlonix"}, skill, {"GOOGLE_GEMINI_BASE_URL": url, "GEMINI_API_KEY": "none", "GEMINI_CLI_TRUST_WORKSPACE": "true", "GEMINI_CLI_SYSTEM_SETTINGS_PATH": "/signed-in.json"}),
    ]
    bad = 0
    for name, program, args, etc, want, env in tests:
        if program == "-":
            print(f"--    {name}: left out")
            continue
        with_it, without = run([program, *args], etc, env), run([program, *args], {}, env)
        read = any(want in h for h in with_it["heard"])
        asked = bool(without["heard"]) and not any(want in h for h in without["heard"])
        if read and asked:
            print(f"ok    {name} reads {next(iter(etc))}")
        else:
            bad += 1
            print(f"FAIL  {name}: {'did not read ' + next(iter(etc)) if with_it['heard'] else 'asked no model'}\n{with_it['said'][-1200:]}")
    os.unlink(config.name)
    os.unlink(signed_in.name)
    sys.exit(bool(bad))


if __name__ == "__main__":
    if sys.argv[1:2] == ["--inside"]:
        inside(sys.argv[3:], sys.argv[2])
    elif len(sys.argv) < 2:
        sys.exit(__doc__)
    else:
        main()
