# Virgil, the guide

Press Meta+Space and say or touch what you want: "bigger text", "night light
warmer", "make it feel like a dark forest". The change happens on the desktop
as you type or drag, and a card asks: Keep, or Undo.

Meta+Space opens the quick window, which goes away when you look elsewhere;
drag Virgil's mark to move it. A click on Virgil (the menu, the star in the
panel, the sky) opens him as an app window that stays, moves and resizes like
any other (`tlonix-guide open`, or `tlonix virgil`): the conversation in one
column, and a side bar with the pages and the earlier chats (`ui/rail.tsx`). `tlonix virgil listen`
is the same as Meta+Alt+Space.

- **He shows you where.** After a change Virgil opens the place it lives in
  under the conversation: that setting, marked, and its neighbours, all live,
  and a button for the same page of System Settings. "Touchpad settings" opens
  one directly. The places are listed once, in `catalogue.json` (`places`).
- **Settings by name.** `catalogue.json` lists 59 settings (look, screen,
  evening, input, sound, quiet, connect, apps, system), each with the words
  people use for it, a range, how to read it, how to change it live and how
  to put it back. A matcher on this machine finds them as you type.
- **A model for everything else.** What the matcher cannot place goes to a
  model (a local one, any OpenAI-compatible API, your own Anthropic key or
  your own Claude Code). It can read the machine (its state, its
  configuration with secrets redacted, NixOS options, and the screen when you
  ask about it) and propose any change to the configuration as exact
  replacements. It gets no shell, and it cannot approve or switch anything:
  the tools are listed in `server/model/tools.mjs`, the design in
  [DESIGN.md](DESIGN.md).
- **Said is done.** Plain words ("text size 14 and a timer for twenty
  minutes") are read by code, not by a model (`server/reader.mjs`), done, read
  back from the computer and kept. The line that answers is written by code
  from what was read back (`server/takes.mjs`). "Undo" takes back the newest
  thing of any kind (`server/acts.mjs`); what has no way back says so. What is
  not plain goes to the model.
- **Kept means written down.** Keep writes the setting to one file in your
  flake (`home/settings.json`) and commits it ("Text size 10 pt → 13 pt").
  Home Manager applies the file on every activation. Undo is a new commit;
  history is never rewritten.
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
- **He looks at the computer** once and says what would suit it: the lighter
  desktop, a speech model, a small AI model, a charge limit. Fixed rules
  (`server/setup.mjs`), no model and no network; one card, one yes, one
  password. "set up" opens it again.
- **Keys**: Meta+K shows them all as they are on this computer now. The list is
  Tlonix's own, `distro/keys/scheme.json` (`tlonix.keys`); there they are
  Plasma's shortcuts and work without Virgil, elsewhere he registers them. The
  speaking key is always his: only he hears when it is let go. Held, a pause
  is only a pause; tapped, two quiet seconds after speaking end the take.
- **Settings** is a page of the window (its side bar, or "settings", typed or
  said): eight areas with live controls, a search that also finds the pages of
  KDE's System Settings, and Virgil's line on every page. An answer asked for
  there comes above the line, the page stays; the values the page shows go with the question, the
  names of networks and devices do not (`server/where.mjs`).
- **Files** go with a question: pictures, text files and PDFs. A PDF is read in
  the window (`ui/files.ts`, `@bitbaum/chatkit/pdf`): its words, or pictures of
  its pages when it holds none. The file itself goes nowhere.
- **Models** is a page of the window (its side bar, the model's name at the top
  of the app window, or "models", typed or said): what thinks and what hears, on this
  computer, with a plan they already pay for, or online with their own key. Each
  says what it costs, where the words go and which is in use. By default Virgil
  tries Claude Code and Codex on their signed-in subscriptions, then chosen
  Anthropic and OpenAI models on keys you added, free OpenRouter variants,
  and local models. You can enable an xAI key or the separate ChatGPT plan
  connection in the order list. Use **Switch engines automatically** to
  control switching, and move or turn engines on and off on the Models page.
  An enabled engine pinned by the computer comes first. Choosing a model
  explicitly tries that model first, including if its engine is off for
  automatic use. A downloaded model picked under **On this computer** keeps
  the question on the machine. Online fallback sends the question and its
  conversation context to the next engine.

  Claude Code uses `claude auth status` and Codex uses `codex login status`
  to check for a subscription sign-in. Codex must be on the service PATH or
  configured through `tlonix.guide.provider.codex`. It runs an ephemeral
  read-only session with shell tools and Virgil’s tools disabled. It can
  answer in words from the conversation and attached text. Screenshots and
  desktop actions are unavailable through Codex. The separate **Continue
  with ChatGPT** sign-in uses Virgil’s usual tools.

  When a limit stops a turn, Virgil continues the same question. If a
  previous engine already tried to make changes, later engines can explain
  or read state so the earlier actions are not repeated. The reply shows
  which engine answered, its billing source and its reported model. If the
  engine gives a reset, Virgil skips it until then. Known reset times are
  saved with their engine IDs in `engine-resets.json`. A date by itself is
  read as midnight on that date. A time without a zone uses the computer’s
  clock. A reset without a time leaves the exact wait unknown.

  **Continue with OpenRouter** in the browser adds a key for free online
  models. The free engine asks only free variants, with a zero-price filter.
  Paid OpenRouter models and other keyed vendors can still be picked
  directly. Virgil has no hosted key in the automatic pool.
  `server/think.mjs` fetches Ollama and a model from `models.json` without a
  password and runs them as the person, on `127.0.0.1`; only models measured
  with `scripts/measure-model.mjs` are in that list. `server/compare.mjs` asks
  for OpenRouter's public price list when you open the comparison or refresh
  the free models. At its end stands what the models have used, by month
  (`server/spent.mjs`, kept in `spent.json` beside the conversations): counted
  from what each company sends back (`server/model/used.mjs`), in money where
  the company names it or its price is in `@bitbaum/ai-kit`, else in tokens
  only. On a plan nothing is billed for one answer, and it says so; the
  same stands under each World. A key is entered in the app window, which stays while the browser is
  in front.
- **Speaking** is the person's choice, made at the first press of the
  microphone: a model on this machine (`speech.json`, each with its size and
  whether it fits), or online with their own key. Nothing is fetched before.
  Meta+Alt+Space is held for one wish, or tapped for a conversation on the
  line (`server/line.mjs`, `server/talk.mjs`).
  `server/speech.mjs` keeps the model warm; `server/ears.py` runs it on a pipe.
- **The web and reports**: "look into heat pumps for an old house and write me
  a report". Search and page reading are `@bitbaum/ai-kit/web`; which addresses
  may be opened is decided in `server/web.mjs`: only those the person said, a
  search returned, or (as long as he saw nothing of this computer) a page links
  to. In an answer that read the web he sees no screen and no configuration, and
  writes no configuration change. `server/report.mjs` makes one page without
  scripts in Documents/Virgil, whose sources are pages he really read. The
  small model on this computer gets none of these tools.
- **His own desktop**: "find a free table for two on Friday". For pages that
  must be used, not only read. `server/desk.mjs` starts a second, unseen KWin
  with a fresh Firefox in a bubblewrap box: nothing of the person's is in it,
  and nobody is signed in. `shell/hands.c` is its mouse and keyboard,
  `shell/desk.py` runs it and takes the pictures. The box has no network; a
  socket leads to `server/door.mjs`, which looks names up itself and lets only
  the public web through, never this computer or the home network. The words of
  a search are typed at once. Anything more is shown letter for letter, with
  the site he opened, and waits for the yes in the window. That a click may
  book or buy is something the code cannot see: there he is told to stop and
  say what is ready. The window shows what he sees, with a Stop. Needs Firefox
  and a graphics device; without them he says so.
- **The conversation** works as people know it from the large chats, with any
  model behind it. It is a tree (`server/chats.mjs`): a question in other words
  or an answer tried again stands beside the first. A question written while he
  answers waits in its own chat; what is plain ("brighter") is done at once.
  Models online are given the whole conversation (`PAST` in
  `server/model/limits.mjs`), a small one here only its end. Formulas are drawn
  with KaTeX; code, editing and versions are `@bitbaum/chatkit`'s.
- **Music by name**: "play Aphex Twin for me", also misspelled or misheard. In
  this order: files in the person's music folder (`server/ownmusic.mjs`), the
  music service among their apps, opened at the artist
  (`server/musicplaces.mjs`), a station that plays only that artist, and last a
  station with the same kind of music, which he says. Who the artists are is
  known on this computer: `artists.json`, about 22,000 names from Wikidata
  (CC0), made by `scripts/artists.mjs`. "On Spotify" names the place.
  "What's playing?" is answered without a model. The desktop is told what plays
  (`server/mpris.mjs`), so the bar, the media keys and a headset's button work.
- **A program without installing it**: "let me try Blender"
  (`server/trying.mjs`, by the desktop's `tlonix try`). It runs in a unit of
  its own. What the command wants a yes for (over 200 MB, closed, to be built)
  stands on the card, and only the person's yes passes `--yes`. When it is
  closed the card offers to keep it, which is an ordinary install. Shut for the
  model once it has read the web.
- **Pinned chats** stand on top of the list (`Chats.pin`, kept in the chat's file).
- **Another AI, once**: "Ask another AI" under an answer (chatkit) sends the same
  question to another model of the choices (`Chosen.lend`). The answer stands
  beside the first as a version, the pick stays as it was, and each kept answer
  names the model that wrote it.
- **What he knows about you**: "Remember that I'm vegetarian" is kept at once,
  word for word, without a model. A model may keep something too, but only by
  pointing at words the person really said (`server/memory.mjs`, `quoted`), and
  never in an answer that read the web. Each time the answer begins with
  "Remembered: …" and has an Undo. The page (Settings, Virgil and models, or
  "what do you know about me?") shows every line, with Forget, "Only on this
  computer" (then only a model fetched to this computer is told) and a switch.
  At most 2,000 letters, in `~/.local/share/tlonix-guide/memory.json`; no
  passwords, no long numbers. Once a line was told to a model, links on web
  pages he reads are no longer opened in that conversation (`server/web.mjs`).
- **A World from a few words or pictures**: "make me a lighthouse on a frozen
  sea", "a World from these", with up to four pictures at a time. A place, or as
  abstract as you like. The pictures are what the model looks at while it
  writes; they are not pasted in, and stay with the World on this computer
  (`from/`), for changing it another day.
  `server/model/world.md` tells the model how it is done; `server/maker.mjs`
  checks the shader against the Worlds' own rules (`distro/worlds/tools`),
  compiles it, and draws it at dusk, noon, night and in snow with the
  wallpaper's own sky (`shell/draw.qml`). That happens in software, in a
  bubblewrap box without network, files or graphics card, for two minutes at most,
  and is timed beside our heaviest World: what costs more is refused. The
  person sees every draft, and the desktop changes only with the preview, which
  Undo takes back. After the first draft the model sends only what changes, and
  every draft is kept ("the second one was better", or a press on it), in
  `~/.local/share/tlonix-guide/worlds`. Before the first draft come three
  sketches of truly different ideas, to take or to mix; "just make it" skips
  them. After each draft fresh eyes look (`server/model/eyes.md`): the same
  model in a session that knows only the wish, the pictures and the drawing. It
  names faults, and says which of two drafts is better: that one counts. One
  answer draws four drafts at most, and is told to stop after three: in a
  trial with six ($1.61) the last three changed little. Measured on 2026-12-26
  with Claude Opus 5.6 from two paintings: five and a half minutes, 25,000
  tokens written, $1.27 at list price, of it 7 cents for the fresh eyes. A
  World of one evening stands in that hour for good: its sun, moon and stars, and the weather there was, asked of
  Open-Meteo by day and place (0.1 degree) unless the person told it or the
  weather from the internet is switched off.
- **Mail** (`server/mail.mjs`, `server/mail.py`): the person's own mailbox over
  IMAP and SMTP, with a password made for it, kept in the keyring. Opened
  read-only; a mail goes out only after a yes to its whole text.
- **Calendars** (`server/calendar.mjs`): read through the private link each
  calendar company gives, kept in the keyring; a new appointment opens filled in
  on Google's own page.
- **OrangeCat and Loki**: one sign-in in the person's browser
  (`server/account.mjs`: OAuth with PKCE, the answer comes to 127.0.0.1, the
  refresh token stays in the keyring). What can be done there the products say
  themselves (MCP), so nothing is listed twice. `server/products.mjs` decides
  only when to ask: reading happens at once; their own to-dos and calendar too,
  with the undo the product names; everything else is shown word for word and
  waits for a yes. A tool that does not say it only reads counts as one that
  does not. Once a conversation has read what others wrote (a web page, an entry
  in the account), their own things are asked for too, and an answer that read
  the web does not read the account. The service itself asks the closing
  question, so a spoken "yes" right after it can mean nothing else; what
  deletes, publishes or decides needs the button. On the disk stays only the
  name of a change and its way back, and nothing after signing out.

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
`@bitbaum/chatkit`), `shell/` (the Qt WebEngine window program, in its quick,
app and web-app shapes, and the KWin script for the shortcut and placement),
`apps.json` (the apps Virgil offers), `nix/` (package and Home Manager module).
