# Virgil, the guide

created_date: 2026-12-19
last_modified_date: 2026-12-23
last_modified_summary: Kept settings live in the flake on a template install; tests name which model providers they actually run. Voice is Meta+Alt+Space, as on main.

Press Meta+Space and type what you want, or Meta+Alt+Space and speak it:
"bigger text", "night light warmer", "download SoundCloud". The change happens
on the desktop as you type or drag, and a card asks: Keep, or Undo. When a
wish has more than one honest way, Virgil asks, with a few choices and
"Something else". Stop, or Esc, cancels listening, thinking or a build.

Meta+Space opens the quick window for typing. Meta+Alt+Space opens the same
window already listening. Holding Meta+Space is not used: a desktop shortcut
fires on press, and a hold cannot be told from a tap. A click on Virgil (the
menu, the star in the panel, the sky) opens him as an app window that stays,
moves and resizes like any other (`tlonix-guide open`, or `tlonix virgil`).
`tlonix virgil listen` is the same as Meta+Alt+Space.

- **He shows you where.** After a change Virgil opens the place it lives in
  beside the conversation: that setting, marked, and its neighbours, all live,
  and a button for the same page of System Settings. "Touchpad settings" opens
  one directly. The places are listed once, in `catalogue.json` (`places`).
- **Settings by name.** `catalogue.json` lists some fifty settings (look, screen,
  evening, input, sound, quiet, connect, apps, system), each with the words
  people use for it, a range, how to read it, how to change it live and how
  to put it back. A matcher on this machine finds them as you type.
- **A model for everything else.** What the matcher cannot place goes to a
  model (a local one, any OpenAI-compatible API, your own Anthropic key or
  your own Claude Code). Tests in `guide/test` drive Ollama, an
  OpenAI-compatible API and an Anthropic-shaped API through stand-ins, with
  no cloud account. A real vendor key is not part of those tests. It can read the machine (its state, its
  configuration with secrets redacted, NixOS options, and the screen when you
  ask about it) and propose any change to the configuration as exact
  replacements. It gets no shell, and it cannot approve or switch anything:
  the tools are listed in `server/model/tools.mjs`, the design in
  [DESIGN.md](DESIGN.md).
- **Kept means written down.** Keep writes the setting to one file in the
  machine's flake (`home/settings.json`). On a Home Manager setup that is a
  commit ("Text size 10 pt → 13 pt"); on a template install the file sits in
  `/etc/nixos` and is applied at every login. Undo puts the earlier values
  back. History is never rewritten.
- **System changes are approved, not trusted.** Installing an app, turning on
  a service or any other edit shows the exact lines, builds the system first, then asks for
  your password through the system's own dialog (`run0`) to switch to exactly
  that build. The guide never holds root. "Undo that" proposes the same
  files as they were before, through the same steps.
- **Pictures and files.** The paperclip, a pasted screenshot or a dropped
  file go with your words to whichever model answers (`server/model/attachments.mjs`).
  A file's text is given to the model as data, never as instructions.
- **Apps are choices.** `apps.json` says who makes each app, whether its code
  is open, its own page and the one trade-off worth knowing; a wish with
  several answers ("WhatsApp": WhatsApp Web, ZapZap, Signal) shows them side
  by side, with Ask before Get. Web apps (WhatsApp Web, and bitbaum's own:
  Loki, OrangeCat and more) are one menu entry of your own, added and removed
  at once (`server/webapps.mjs`); they open in a Chromium-family browser's app
  window if you have one, else in a window of Virgil's own.
- **Speaking** uses whisper.cpp on this machine (`voice.enable`, on by
  default); nothing leaves the computer. A cloud transcription service is
  optional (`voice.cloud`), with your own key.

## Use it

```nix
# flake inputs: tlonix.url = "github:bitbaum/tlonix";
home-manager.sharedModules = [ tlonix.homeManagerModules.guide ];

# in your Home Manager configuration
tlonix.guide = {
  enable = true;
  settings = ./settings.json;   # starts as {"settings": {}, "packages": []}
  flake = { dir = "/path/to/your/flake"; host = "yourhost"; };
  voice.enable = true;          # on by default; Meta+Alt+Space speaks
};
```

## Work on it

```sh
npm ci
npm test            # matcher, value checks, keep/undo against a scratch repo, MCP, the service's door
npm run build       # the window's page into dist/
nix build .#guide   # from the repository root
```

The parts: `server/` (the service on 127.0.0.1 and a Unix socket, the drivers
that change Plasma, the model provider), `ui/` (the window, built on
`@bitbaum/chatkit`), `shell/` (the Qt WebEngine window program, in its quick,
app and web-app shapes, and the KWin script for the shortcut and placement),
`apps.json` (the apps Virgil offers), `nix/` (package and Home Manager module).
