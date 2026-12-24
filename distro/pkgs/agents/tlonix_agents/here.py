"""A coding helper with a model on this computer: `tlonix code --here`.

The helper is the same program; only what it thinks with changes. Three of them
can be told so when they start (Claude Code, Codex, OpenCode), and nothing of
their own settings is written. Ollama runs the model.

Ollama gives a model 4,000 words of memory on most laptops, and a helper needs
some 64,000 (docs.ollama.com/context-length): with less it forgets its task and
seems stupid. So the model gets a second name with that much. It takes no room
on the disk: the same files under another name.
"""

import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

from . import virgil

MEMORY = 65536  # tokens: what all three ask for
LEAST = 32768  # a model that holds less is no use to them
ROOM = 1.3  # a model in use, with that memory, against its size on the disk: at least
OURS = "tlonix-"

# To get when there is none, by the computer's memory in GB. Sizes as the
# registry gives them, 2026-12-24; each can use tools.
SUGGEST = [(40, "qwen3.6:35b", 22.6), (24, "gpt-oss:20b", 13.8), (15, "qwen3.5:9b", 6.6)]


class No(virgil.Refused):
    pass


def address():
    """Where Ollama is, and whether that is this computer."""
    host = os.environ.get("OLLAMA_HOST") or "127.0.0.1:11434"
    url = urllib.parse.urlsplit(host if "://" in host else f"http://{host}")
    name = url.hostname or "127.0.0.1"
    name = "127.0.0.1" if name in ("0.0.0.0", "::") else name
    shown = f"[{name}]" if ":" in name else name
    port = url.port or (443 if url.scheme == "https" else 11434)
    return f"{url.scheme}://{shown}:{port}", name in ("localhost", "::1") or name.startswith("127.")


def call(path, body=None, wait=20):
    base, _ = address()
    ask = urllib.request.Request(base + path, None if body is None else json.dumps(body).encode(), {"content-type": "application/json"})
    # (No proxy: it is asked directly, or not at all.)
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(ask, timeout=wait) as r:
        return json.load(r)


def memory():
    """The computer's memory in bytes."""
    with open(os.environ.get("TLONIX_MEMINFO", "/proc/meminfo")) as f:
        return next(int(line.split()[1]) * 1024 for line in f if line.startswith("MemTotal:"))


def gb(n):
    return f"{n / 1e9:.1f} GB"


def installed():
    """The models that are here, the largest first; not those that only seem to be and answer from the cloud."""
    try:
        found = call("/api/tags").get("models") or []
    except (urllib.error.URLError, OSError, ValueError) as e:
        base, here = address()
        if not here:
            raise No(f"Ollama does not answer at {base} (OLLAMA_HOST).") from e
        raise No(
            "There is no model on this computer to work with: Ollama, which runs them, is not running.\n"
            "Switch it on in your configuration, then come back:\n"
            "  tlonix.ai.local.enable = true;"
        ) from e
    real = [m for m in found if not m.get("remote_host") and not m["name"].endswith("cloud") and not m["name"].startswith(OURS)]
    return sorted(real, key=lambda m: -m.get("size", 0))


def knows(name):
    """(can use tools, how much it can hold)."""
    about = call("/api/show", {"model": name})
    holds = next((v for k, v in (about.get("model_info") or {}).items() if k.endswith(".context_length")), 0)
    return "tools" in (about.get("capabilities") or []), holds


def suggestion(have):
    return next(((name, size) for least, name, size in SUGGEST if have >= least * 1e9), None)


def get(have):
    """No model here is good enough: offer one that fits. Its name, once it is here."""
    s = suggestion(have)
    if not s:
        raise No(
            f"This computer has {gb(have)} of memory. A model that can write code needs about 16 GB, so here a helper online does better: tlonix code\n"
            "A small model you have can still be tried: tlonix code --here --model NAME"
        )
    name, size = s
    print(f"No model here can write code yet. One that fits this computer: {name}, {size} GB to download from ollama.com.", file=sys.stderr)
    how = f"ollama pull {name}"
    if not sys.stdin.isatty():
        raise No(f"Get it, then come back: {how}")
    print("Get it now? [y/N] ", end="", file=sys.stderr, flush=True)
    if sys.stdin.readline().strip().lower() not in ("y", "yes"):
        raise No(f"Nothing was downloaded. Later: {how}")
    try:
        done = subprocess.run(["ollama", "pull", name], stdout=sys.stderr).returncode == 0
    except FileNotFoundError:
        raise No("The command ollama is not here.") from None
    if not done:
        raise No(f"It could not be downloaded. Again, and it goes on where it was: {how}")
    return name


def choose(wanted):
    """The model to work with, and how much it can hold."""
    here, have = installed(), memory()
    if wanted:
        full = wanted if ":" in wanted else f"{wanted}:latest"
        if full not in [m["name"] for m in here]:
            raise No(f"{wanted} is not on this computer. Get it: ollama pull {wanted}")
        tools, holds = knows(full)
        if not tools:
            raise No(f"{wanted} cannot use tools, so it could not read or change a file.")
        if holds < LEAST:
            raise No(f"{wanted} can hold too little at once for this: {holds} tokens of the {LEAST} it takes.")
        size = next(m.get("size", 0) for m in here if m["name"] == full)
        if size * ROOM > have:
            print(f"{wanted} is {gb(size)} and this computer has {gb(have)} of memory: it will be very slow, if it starts.", file=sys.stderr)
        return full, holds
    for m in here:  # the largest that fits; under 4 GB none of them writes code worth having
        if m.get("size", 0) >= 3e9 and m["size"] * ROOM <= have:
            tools, holds = knows(m["name"])
            if tools and holds >= LEAST:
                return m["name"], holds
    name = get(have)
    return name, knows(name)[1]


def widened(name, holds):
    """The same model under a name of ours that remembers enough."""
    ours = OURS + name.replace("/", "-").replace(":", "-") + ":latest"  # (whole: Codex would download a name it does not find)
    call("/api/create", {"model": ours, "from": name, "parameters": {"num_ctx": min(MEMORY, holds)}, "stream": False}, wait=120)
    return ours


def start_with(helper, model, holds):
    """What the helper is started with: (environment, arguments). Nothing of its own settings is touched.

    Each is told how much the model holds: not knowing the name, they would
    take it for much more, and the beginning of the work would be lost."""
    base, _ = address()
    if helper == "claude":
        env = {"ANTHROPIC_BASE_URL": base, "ANTHROPIC_AUTH_TOKEN": "ollama", "ANTHROPIC_API_KEY": "", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "CLAUDE_CODE_MAX_CONTEXT_TOKENS": str(holds)}
        # Its small errands go to another model by name, which is not here.
        env |= {f"ANTHROPIC_DEFAULT_{kind}_MODEL": model for kind in ("OPUS", "SONNET", "HAIKU")}
        return env, ["--model", model]
    if helper == "codex":
        return {"CODEX_OSS_BASE_URL": f"{base}/v1"}, ["--oss", "--local-provider", "ollama", "-m", model, "-c", 'web_search="disabled"', "-c", f"model_context_window={holds}"]
    own = {
        "provider": {"ollama": {"npm": "@ai-sdk/openai-compatible", "name": "This computer", "options": {"baseURL": f"{base}/v1"}, "models": {model: {"name": model, "limit": {"context": holds, "output": holds // 4}}}}},
        "model": f"ollama/{model}",
        "small_model": f"ollama/{model}",
        "share": "disabled",
    }
    return {"OPENCODE_CONFIG_CONTENT": json.dumps(own)}, []


CAN = ("opencode", "codex", "claude")


def main(helper, wanted=""):
    """For `tlonix code --here`: a line for each NAME=value, a line --, a line for each argument."""
    if helper not in CAN:
        raise No(f"{helper} cannot be told to use a model here. These can: {', '.join(CAN)}")
    try:
        name, holds = choose(wanted)
        model = widened(name, holds)
    except urllib.error.HTTPError as e:
        raise No(f"Ollama refused: {e.read(300).decode(errors='replace')}") from e
    except (urllib.error.URLError, OSError, ValueError, KeyError) as e:
        raise No(f"Ollama did not answer as expected: {e}") from e
    base, here = address()
    where = "on this computer: what you write goes to no model online" if here else f"at {base}"
    print(f"{helper} with {name}, {where}. The first answer takes longer, while the model is loaded.", file=sys.stderr)
    env, args = start_with(helper, model, min(MEMORY, holds))
    print("\n".join([*(f"{k}={v}" for k, v in env.items()), "--", *args]))
    return 0
