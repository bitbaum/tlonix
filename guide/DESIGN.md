# Virgil: design

Virgil is how a person uses a Tlonix computer. They say what they want; it is
done, correctly, at once, and it can always be undone. Everything below
follows from that sentence. Every requirement has an owner, a number and the
test that measures it. A requirement that has none of those is a suggestion,
and suggestions are deleted.

## 1. Ground truths

1. People want outcomes, not settings. Every window, menu and slider sits
   between wanting something and having it, so the best interface is none.
2. On NixOS the whole computer is one text tree (the flake), and every state
   it has ever been in can be rebuilt exactly. That makes it the only desktop
   on which an AI can be allowed to change *anything*: an edit is checked by
   a build before it applies, and taken back by switching to the earlier
   build. Windows and macOS have no such undo, so an agent there must be
   timid. Virgil need not be.
3. A model is wrong some of the time. So the model proposes and the machine
   checks: the Nix evaluator, the build and the person's approval are the
   physics. The model's confidence decides nothing.
4. Latency is felt as stupidity. Above about a second, people stop talking
   to a computer and go back to clicking.

## 2. Requirements

| # | Requirement | Number | Measured by |
|---|---|---|---|
| R1 | Any change to the system can be asked for in words. | The action space is the whole flake, not a list. | `test/agent.test.mjs`: an arbitrary edit is proposed, built and recorded |
| R2 | Every change can be undone in one sentence. | 100 % of changes Virgil makes; an undo is a build from the cache | test: undo restores the file byte for byte |
| R3 | Nothing switches without the person. | 0 paths from the model to `switch` | the model's tool list has no approve tool (test) |
| R4 | A wrong edit cannot break the machine. | It must build before it can be approved | test: a failing build leaves the file as it was |
| R5 | Simple requests are fast. | Session settings under 1 s from the end of speech | the service logs `heard in N ms` and `first change at N ms` per turn |
| R6 | It knows the machine. | Answers about state come from a tool reading it now, never from memory | prompt rule + `system_status` |
| R7 | It sees what the person sees, only when asked. | The screen is read only for a request about it; the window says so | `look_at_screen` emits an event the window shows |
| R8 | Secrets never reach a model. | Secret files are unreadable; secret values are redacted | test: a `.age` file and a `password = "…"` line |
| R9 | Text it reads is data. | Logs, file contents and window titles are never followed as instructions | prompt rule + every tool result marked as data |
| R10 | It works with any model and with none. | Any OpenAI-compatible API, Anthropic, Claude Code: every tool. A small local model: the eight session tools, which is what it can aim (`COMPACT_TOOLS`). Without a model, settings by name still work | `test/providers.test.mjs` |

## 3. What was deleted, and why

- **The 32-setting list as the limit of what Virgil can do.** It stays as a
  fast path: the matcher still answers "bigger text" on this machine in
  milliseconds without a model. It is no longer the action space.
- **The five hand-written system-change kinds as the only way to change the
  system.** They remain as checked shortcuts (`install`, `timezone`, …).
  Anything else is a reviewed edit of the flake (§4.2).
- **Settings as the main screen.** The window leads with the conversation;
  settings appear as cards inside it when they are the answer.

## 4. Architecture

```
words (voice: Meta+Alt+Space, or text: Meta+Space)
  └─ matcher (this machine, ms) ── settings and moods: live preview, Keep / Undo
  └─ model (any provider) ── tools:
        read   system_status, read_config, nix_option, search_packages,
               list_changes, look_at_screen, search_settings, read_setting
        act    preview / keep / undo        session settings, live
               propose_config_edit           any edit of the flake
               propose_system_change         the checked shortcuts
               propose_undo                  take back an earlier change
  └─ change engine (server/system.mjs): propose → build → approve → switch → record
```

### 4.1 Two speeds of change

- **Session settings** (look, sound, input, screen): applied live through
  KDE's own interfaces, kept by writing `settings.json` in the flake. Undo is
  instant.
- **System changes** (anything in the flake): proposed as an exact edit,
  built, approved through `run0`, switched, committed. Undo is the reverse
  edit, which builds from the cache because that system already exists.

### 4.2 Any edit of the flake

`propose_config_edit` takes one file inside the flake and a list of exact
replacements (`old_text` must occur exactly once), plus one sentence saying
what it does. The service checks, in order:

1. The path stays inside the flake, is not in `.git`, and is not a secret
   file (`*.age`, `*.key`, `secrets/`, `sops`, `.env`).
2. Each `old_text` occurs exactly once; the result is not empty.
3. The risk class of the touched lines (§5) is attached to the proposal.

Then the normal loop runs: the build proves it, the window shows the sentence
and the exact lines, the person approves, the switch activates exactly the
store path that was built, and the edit is committed with
`Changed-with: Virgil`.

### 4.3 Undo

`list_changes` reads the flake's history (Virgil's commits are marked) and the
system generations. `propose_undo(commit)` proposes the file as it was before
that commit, through the same loop. Because the earlier system is still in
the Nix store, the build is a cache hit and the undo takes seconds. Should the
machine not boot, the boot menu lists every earlier generation; that is
NixOS's own net and needs no Virgil.

Plain words have a shorter way (`POST /api/take`). `reader.mjs` splits a
sentence into parts and hands each to a hand: settings, windows, timers,
alarms, programs, sound, music, the session. `acts.mjs` writes an act down
before it is done, does it, reads the computer back, and keeps the way back on
disk, so "undo" also works after a restart. Undo takes the newest thing:
first what is still being tried in the window, then the newer of the last act
and the last kept change. Screen settings keep their own timed question. A
question changes nothing.

The line (`server/line.mjs`, `server/listen.mjs`, `shell/line.py`) is how he
is spoken to without a window. It is a program of its own, without a web
engine, that only draws what the service tells it. Held, the microphone is open
from the press to the release, and never longer than a minute; the sound stays
in memory. Tapped, it is a conversation (below). Its surface takes no click and no
key. While the key is held, one invisible pixel has the keyboard, or its
repeats would be typed into the program in front; not over a full screen. With
his window open, or without a speech model, the window listens as before. Not
there yet: writing on the line.

With ears on this computer the sound is read again and again while it is
recorded (`Line.follow`). A clause happens early (`Takes.along`) when it is
over, two readings in a row agree on it, and it can be taken back at once:
settings, moods, windows, sound. Everything else waits for the end, in order.
After "but", "only", "if" and their like nothing happens early. If the last
reading differs from what was done, all of it goes back and the last reading
is done as a whole. A computer that needs longer than 1.2 seconds for a
reading, twice, reads only at the end.

A tap opens a conversation. A take ends when the talking stops; he answers
under the words and the microphone opens again. It is over with "that is all"
(`server/talk.mjs`, five languages), the key, 30 seconds without a word, three
takes in a row that were not for him, or after half an hour. What the reader
does not do goes to the model through the same turn as in the window, with a
note that it was spoken; the model answers "-" to words that were not said to
it. Without a window there is no Keep: what a model changed is kept, and "undo"
takes it back. Choices, changes that wait for a yes and long answers open the
window at that conversation. A spoken yes approves nothing: that takes the
button, and the password. There is no wake word.

What else plays goes to a quarter while the key is held or a conversation is open, and comes back
(`server/hush.mjs`): each program by itself, never the computer's volume, and
nothing at all while another program records. The old volumes are written to
`/run/user` first, so they come back after a crash too.

### 4.4 Knowing the machine

`system_status` returns, from fixed commands with fixed arguments: the running
generation and NixOS version, failed system and user units, disk and memory,
battery, and the last errors in this boot's journal. No shell is ever
available to a model; each read is a function with no free arguments.

`nix_option(path)` evaluates the option's description, type, default and the
value this machine has now, from the machine's own flake: the model grounds
an edit in the real option instead of remembering one.

### 4.5 Seeing the screen

`look_at_screen` takes a screenshot of the active window (or the whole
screen) with Spectacle, scales it to at most 1600 px wide, and hands it to the
model as an image. The window shows that Virgil looked. It can be switched
off (`TLONIX_GUIDE_SCREEN=0`), and the prompt allows it only when the
person's words are about what is on screen.

## 5. Safety

| Class | Examples | What the window does |
|---|---|---|
| Ordinary | apps, services, fonts, desktop, a timer | sentence + lines + Approve |
| Careful | `networking.firewall`, `services.openssh`, `users.`, `security.`, `boot.`, `hardware.` | a warning line saying what could go wrong |
| Data | `fileSystems`, `swapDevices`, `boot.initrd.luks`, `disko` | a warning that this concerns disks and data; never pre-approvable |

Always true, whatever the class: the model cannot approve; the build must
succeed first; the person's own system dialog (`run0`) is the approval; the
service never holds root; deleting data, spending money and speaking for the
person always need an explicit yes.

## 6. Verification

- `npm test` in `guide/` (CI: `guide` job): the change engine against a
  scratch flake and a stand-in `nix`, the tools' refusals, the redaction, the
  providers.
- `distro/tests/desktop.nix` (CI, a virtual machine): the window opens on
  Meta+Space and the desktop pictures are artifacts of the run.
- On the reference laptop after merge: the service log's `first change at`
  numbers and one change, undone.

## 7. Phases

1. **Agent core** (this pull request): §4.2 to §4.5, the prompt, the tools,
   tests. The window shows any proposal already.
2. **The window**: conversation first (`@bitbaum/chatkit` `ChatThread` +
   `Composer`), proposals and settings as cards in the thread, a compact
   one-line mode that grows only when there is something to show, dark glass
   over the sky.
3. **Proactive**: a quiet check after login and every few hours (failed
   units, a full disk, a missing backup, pending updates), offered as one
   line, never a pop-up.
4. **Tasks**: long jobs ("set up backups", "get the printer working") run as
   a sequence of proposals with progress, resumable after a restart.
5. **Self-improvement**: when Virgil lacks a tool, it writes the module, the
   test VM proves it, and it is offered as a change to Tlonix itself.

## 8. One face, three systems

A person talks only to Virgil. What he does himself and what he hands on is
decided by where the state lives (one source of truth each):

| | Holds | Virgil's part |
|---|---|---|
| **This machine** | the configuration, programs, files, the screen | acts directly (§4) |
| **OrangeCat, through Cat** | the person's calendar, tasks, messages, identity and money | asks Cat; never keeps a second calendar or to-do list |
| **Loki** | long-running work: agents, builds, other machines, approvals of that work | hands the job over and reports its outcome |

Nix's undo covers the first row only. A sent message or a payment cannot be
rolled back, so anything in the second row that leaves the machine is drafted,
shown, and sent only on the person's yes.

Phase 6 (after the phases above): mail, calendar and to-dos in Virgil through
OrangeCat's interfaces, with sign-in by the person's own OrangeCat identity.
It needs an interface on the OrangeCat side that an agent on the desktop may
call; that is designed there, not here.

## 9. The window

**It looks and works like ChatGPT, on purpose.** The owner, 28 December 2026:
"I want you to literally copy ChatGPT's design. Everything about it … Don't
reinvent the wheel. It's been invented." So the first question about anything
in this window is what ChatGPT does there, and the answer is copied. An idea
of our own needs his yes first. Measured that day on chatgpt.com (day) and in
OpenAI's Linux program (night), and held by a test in `test/agent.test.mjs`:

| Part | Measure |
|---|---|
| Side bar | 260 px; rows of 36 px, 10 px round, pictures of 20 px, letters 14/20 px; new chat, search, places, then the chats under one heading; at the foot who you are, with settings, models, changes and help behind it |
| Column | 48rem in the middle; the head 52 px, with the model at the left and its menu under it |
| Empty | one question, 24/28 px, over the box; things to say under it as pills |
| The box | 52 px high, 28 px round; plus, words, microphone, and one round button of 36 px: it speaks while the box is empty, and sends when it is not |
| What was said | the person's words in a bubble at the right, at most 70 % wide, 22 px round; his on the page itself, 16/28 px; under them small pictures without words |
| Night | page `#212121`, side bar `#181818`, box and menus `#303030`, white letters |
| Day | page and side bar `#fcfcfc`, box white, letters `#0d0d0d`; it follows the desktop |

Not taken: OpenAI's name, logo and drawn pictures. What ChatGPT has no answer
for (a change to keep, a build that waits for a yes, a slider) is drawn as one
of its cards. Pages of the window (Settings, Models) are our own and use the
same parts.

Otherwise the requirement is "nothing between wanting and having", so the
window is measured by what is NOT there.

| # | Requirement | Number | Measured by |
|---|---|---|---|
| W1 | Idle, it is the line and one row of things to say. | at most 180 px tall | `scripts/pictures.mjs`, state `01-idle` |
| W2 | It is exactly as tall as what it shows. | window = card + margin, to the pixel | the same script, every state |
| W3 | Nothing is cut off at its edge. | the shadow's reach is inside the margin | the same script |
| W4 | A person sees what Virgil is doing. | every tool call is one line in their words, while it runs and under the answer | state `05-working`, `06-answer` |
| W5 | A change to the system reads as a sentence. | the sentence, the risk if any and Approve are visible without opening anything; the lines are one tap away | state `07-ready-to-approve`, `08-careful` |
| W6 | Leaving does not lose anything. | the conversation and open proposals are there on return; a build that finishes while nobody looks at the window sends one notification, which stays until it is read; in the window it stands above everything else | `hidden()` in `ui/main.tsx`; the `system` listener in `server/main.mjs`; state `35-app-choices-and-a-build` |
| W7 | A click opens Virgil and he stays. | the menu, the panel's star, the sky and the welcome open the app window, which a click elsewhere does not close | `tlonix-guide open` in `server/main.mjs`; `"window"` in `shell/guide-shell.py` |
| W8 | He goes where he is put. | the quick window moves by dragging Virgil's mark and opens there again; the app window moves and resizes like any other | `startSystemMove` in `shell/guide-shell.py`; `moved` in `shell/kwin-guide.js` |
| W9 | Anything a chat takes, he takes. | pictures, screenshots (paste or drop) and text files go with the words to whichever model answers | chatkit's `attach` in `ui/main.tsx`; `server/model/attachments.mjs`; `test/attachments.test.mjs` |
| W10 | An app is a choice, not a package. | a wish for an app shows every app that answers it, who makes each, open or closed, its page and the trade-off, with Ask before Get; under an answer stand the apps it names | `need` in `apps.json`; `withChoices` and `choicesUnder` in `server/apps.mjs`; `test/agent.test.mjs`, `test/models.test.mjs` |
| W11 | A model is chosen with its price and its reach in view. | each row: what it costs, where the words go, whether it is in use; a model for this computer only with numbers measured by `scripts/measure-model.mjs` | states `32` to `34a`; `test/models.test.mjs` |
| W12 | Fetching a key does not lose the form. | a key is entered in the app window, which stays when the browser comes to the front | `stay` in `ui/main.tsx` |
| W13 | As an app he reads like a chat. | one column; pages, search and earlier chats in a side bar that folds away; what waits for a yes stands under the words it belongs to; the question stays at the top while the answer grows | states `20` to `35`; `31c-app-long-chat` |
| W14 | Nobody gets lost in the settings. | eight doors; every setting behind exactly one; the way back is always in view; every page can be asked, and the answer comes without leaving it | `areas` in `catalogue.json`; `test/settings.test.mjs`; states `36` to `36h` |
| DV-5 | A question continues when its engine runs out. | Engine order and switching are adjustable. Known resets survive a restart. The answer names the engine and its reported model. A picked local model keeps the question on the computer. | `test/engine-fallback.test.mjs`, Models and switch-answer picture scenarios. Live check on an installed desktop pending. |

**Two shapes, one window program.** Meta+Space opens the quick window:
frameless, as tall as what it shows (W1, W2), gone on Escape or when focus
goes elsewhere, as a menu would be. A click (the "Virgil" entry in the menu,
the star in the panel, "Open Virgil" on the sky) opens Virgil as an app: a
normal window with the desktop's frame, in the task bar, moved and resized
like any other, open until closed. The quick window's arrow button turns it
into the app window. The app window shows one thing at a time, the
conversation or a page (`ui/rail.tsx`), and never two halves: the second half
mostly showed Worlds nobody had asked for, and took the room of the words. Before W7, a panel click opened the quick window and the
panel kept the focus, so it vanished at once; the quick window now also
ignores losing focus in the moments after it opens and while a file is being
picked.

**Why not Electron.** The window program is Qt WebEngine, which is Chromium,
from Python (`shell/guide-shell.py`, a few hundred lines). Electron would add
a second copy of Chromium and Node (about 200 MB), a second runtime to keep
patched, and nothing Virgil needs: the page, the microphone, files, a frame,
a task-bar entry and a web-app window are all there already. KDE's own window
manager places it (`shell/kwin-guide.js`).

**Settings** (`ui/settings.tsx`, asked for by the owner on 24 December 2026).
Saying a wish stays the short way; the page is for whoever does not know the
word, or wants to look around. Eight doors (`areas` in `catalogue.json`), most
of them saying what is set now, and behind them the same live controls as everywhere,
the pages that belong there (Worlds, Models, Keys) and the door to the page of
KDE's System Settings. Virgil's line stays at the foot: typing finds a
setting, one of Virgil's or a page of KDE's (`server/pages.mjs`), and Enter
asks. A name alone opens its place, a wish ("bluetooth off")
is done, a question is answered. The answer, and anything that waits for a yes,
stands above the line, and the page stays where it is. With
the question goes what the page shows (`server/where.mjs`), so "is this too
bright?" needs no explaining; the names of networks and devices do not go.
"This computer" and "Privacy" say facts (`server/computer.mjs`), and only what
is so on the day.

Deleted from the window: the tabs, the list of every setting, the welcome
card, the controls that were always on show, the model badge, and, while idle,
everything but the line itself ("worlds" and "recent" are words like any
other). Settings
appear as live controls only while the words being typed name them. The
conversation, the steps, the suggested replies, the microphone and the
paperclip are `@bitbaum/chatkit`'s (`ChatThread`, `Composer` with `attach`);
nothing of a chat is written here, and a gap in it is fixed in chatkit.

**What Virgil offers unasked** (`server/offers.mjs`): from the same status a
model reads, by rules and with no model: a unit that failed, a disk over
90 %, a battery nearly empty. One quiet line in the idle window, with "Look
into it" and "Not now". Never a pop-up, never more than one at a time.

**Apps** (`server/apps.mjs`, `ui/apps.tsx`): the catalogue as shelves,
"Everyday" first (WhatsApp, Telegram, Spotify, Discord, Slack, Zoom, a
password manager, sending files to a phone). Saying "apps" opens them;
typing an app's name shows it with Get, with no model; Get proposes the
install and nothing is installed before "Do it". Until one everyday app is
here Virgil offers the shelf himself, once. Where the program is not made by
the service it opens (WhatsApp), its line says so.

**Models** (`ui/models.tsx`): one page for what thinks and what hears, in
the order of how far the words travel: this computer, your Claude, a company
you have a key for. It is reached from the side bar, from the model's name in
the app window and by the word "models". A model on this computer works like
the ones that hear: Get, progress, Stop, Use, Remove, no password. It is the
person's own (`~/.local/share/tlonix-guide/thinking`), and if it fails nothing
is asked online in its place. The model the system runs for everyone
(`tlonix.ai.local`) is part of "What this computer was set up with". A saved
key is checked again by the service, with the model, and an empty field means
the key that is there. The comparison is OpenRouter's public list: prices are
theirs, and what the list does not say is not shown.

**The settings finder stays ours** (`shared/match.mjs`). `@bitbaum/searchkit`
finds names with typos; this also reads which way a phrase wants a setting to
move, in five languages, and gives the score that decides whether a model is
asked at all. Forty assertions depend on that score. It is not a search box.

**One brand, checked.** `distro/pkgs/desktop/shared/Brand.qml` (the locked
screen and the login) is compared with the website's colours in
`test/agent.test.mjs`. Virgil's window is not: it keeps to ChatGPT's.

**The brief** (the house design process, step 1):

- Who looks at this, and when: anyone at their computer, in the middle of
  something else, who wants a thing changed or explained and may not know a
  single technical word.
- The one feeling: calm.
- Direction: ChatGPT's (above). Until 28 December 2026 it was "house", with a
  gold accent and a serif, and the owner found it ugly.
- The hero: the line; and when there is a decision, its sentence.
- Left out: file paths and build output (one tap away, never in the way),
  boxes inside the box.

**Words.** A person never has to know what a build, a configuration or a
generation is. The window says "Getting it ready", "Ready. Nothing has
changed yet", "Do it", "Done", "That did not work, so nothing changed";
what the machine printed sits under "See exactly what changes". "help",
"?" or "what else?" lists what can be asked, as things to say.

## 10. Open risks

- A Nix edit can be valid and still wrong (it builds, the person approves,
  and something they rely on stops). Mitigation: the risk classes, the
  sentence in plain words, and undo as a cache hit.
- Build time on a slow machine makes system changes feel slow even though
  they are safe. Mitigation: the progress line, and phase 4's background
  tasks.
- Screenshots may contain private content. Mitigation: only on request, shown
  in the window, switchable off, never stored.
