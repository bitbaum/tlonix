# Virgil, the guide

Press Meta+Space and say or touch what you want: "bigger text", "night light
warmer", "make it feel like a dark forest". The change happens on the desktop
as you type or drag, and a card asks: Keep, or Undo.

- **Settings by name.** `catalogue.json` lists 32 settings (look, screen,
  evening, input, sound, quiet, connect, apps, system), each with the words
  people use for it, a range, how to read it, how to change it live and how
  to put it back. A matcher on this machine finds them as you type.
- **A model for the rest.** What the matcher cannot place goes to a model
  (Claude Code, signed in with your own account). It gets no shell and no
  files, only six tools over the catalogue (`server/model/tools.mjs`), and
  every value it picks is checked against the catalogue before anything runs.
- **Kept means written down.** Keep writes the setting to one file in your
  flake (`home/settings.json`) and commits it ("Text size 10 pt → 13 pt").
  Home Manager applies the file on every activation. Undo is a new commit;
  history is never rewritten.
- **System changes are approved, not trusted.** Installing an app or changing
  the time zone shows the exact lines, builds the system first, then asks for
  your password through the system's own dialog (`run0`) to switch to exactly
  that build. The guide never holds root.
- **Speaking** uses whisper.cpp on this machine (`voice.enable`); nothing
  leaves the computer.

## Use it

```nix
# flake inputs: tlonix.url = "github:bitbaum/tlonix";
home-manager.sharedModules = [ tlonix.homeManagerModules.guide ];

# in your Home Manager configuration
tlonix.guide = {
  enable = true;
  settings = ./settings.json;   # starts as {"settings": {}, "packages": []}
  flake = { dir = "/path/to/your/flake"; host = "yourhost"; };
  voice.enable = true;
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
`@bitbaum/chatkit`), `shell/` (the frameless Qt WebEngine window and the KWin
script for the shortcut and placement), `nix/` (package and Home Manager
module).
