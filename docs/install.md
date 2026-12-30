# Install Tlonix

created_date: 2026-12-18
last_modified_date: 2026-12-30
last_modified_summary: Fourteen Worlds, matching the registry. The becomes test still builds a time-zone change from the copies already in the machine.

There are two ways to get Tlonix, and this page gives both, with the exact
commands, how to check each thing it claims, and how to undo it.

- **The image** (a preview). Download one file, write it to a USB stick and
  start a computer from it. You are on the Tlonix desktop, and nothing on the
  computer has been touched. If you like it, one icon installs it.
- **On a computer that already runs NixOS** (0.1). Three commands turn it
  into Tlonix. See "All of Tlonix, on NixOS" below.

The sky by itself also works on any Linux with a Plasma 6 desktop. See "Only
the sky, on any Plasma 6 desktop".

## The image: download, write, start, try, install

### Where it stands

The image is a preview, and this is what has and has not been done with it:

- It is started and installed in virtual machines, by two tests that run
  again when the image changes (`live` and `install`, see the end of this
  page).
- Real hardware it has been tried on: none yet. If you try it, you are the
  first, and what you find is worth an
  [issue](https://github.com/bitbaum/tlonix/issues).
- The installer's job (writing the description of your machine and
  installing it on an encrypted disk, with no network) is run by the test.
  Its window is not clicked through to the end by any test: the pages were
  looked at in pictures of the screen, and the test stops before the button
  that installs.

- One way of installing has been tried: "Erase disk", which gives Tlonix the
  whole disk. Beside Windows or another system, in place of one partition, or
  by hand are the installer's own choices, and nobody has tried them with
  Tlonix.

Install it on a computer whose disk you can afford to lose, or try it without
installing.

### What you need

- A computer with a 64-bit Intel or AMD processor that starts with UEFI. That
  is nearly every one made since about 2012. Installing on an older computer
  that starts with BIOS is untried: the stick starts there and says so.
- Secure Boot switched off in the computer's firmware settings. If Windows is
  on this computer, read "Secure Boot" below before you change it.
- A USB stick of 8 GB or more. Everything on it is erased.
- To install: a disk with 20 GiB or more, and 3 GiB of memory. The installer
  checks both. The test machines have 6 GiB of memory while installing and 4
  after.
- No network is needed to try it or to install it. Everything an installed
  machine is built from is on the stick.

### 1. Download

The image is one file of about 4.5 GiB (4.8 GB):
[tlonix-0.3.0-preview-x86_64.iso](https://pub-8a40384eee3f4cf596e08b8fb93d57c9.r2.dev/v0.3.0-preview/tlonix-0.3.0-preview-x86_64.iso), with its checksum
[tlonix-0.3.0-preview-x86_64.iso.sha256](https://pub-8a40384eee3f4cf596e08b8fb93d57c9.r2.dev/v0.3.0-preview/tlonix-0.3.0-preview-x86_64.iso.sha256). Download both into
one folder.

### 2. Check it

In a terminal, in that folder:

```sh
sha256sum -c tlonix-0.3.0-preview-x86_64.iso.sha256
```

It says `tlonix-0.3.0-preview-x86_64.iso: OK`: the image is, byte for byte,
the one that was built. If it says `FAILED`, download the image again.
(On a Mac: `shasum -a 256 -c …`. On Windows, `Get-FileHash` prints the hash
to compare with the one in the `.sha256` file.)

The same image is also attached to the release named `v0.3.0-preview` on
[the releases page](https://github.com/bitbaum/tlonix/releases). GitHub takes
no file of 2 GiB or more, so there it comes in parts: download every file of
the release into one empty folder, then

```sh
sha256sum -c tlonix-0.3.0-preview-x86_64.iso.parts.sha256
cat tlonix-0.3.0-preview-x86_64.iso.part-* > tlonix-0.3.0-preview-x86_64.iso
sha256sum -c tlonix-0.3.0-preview-x86_64.iso.sha256
```

The checksum tells you the download is intact. It comes from the same place
as the image, so it does not prove who made it. The image is not signed yet.

### 3. Write it to the stick

Plug the stick in and find its name:

```sh
lsblk -o NAME,SIZE,MODEL,TRAN
```

The stick is the line that says `usb` and has the stick's size, for example
`sdb`. Be sure: the next command erases whatever you name. With `sdX`
replaced by that name:

```sh
sudo dd if=tlonix-0.3.0-preview-x86_64.iso of=/dev/sdX bs=4M conv=fsync status=progress
```

On Windows or macOS, any program that writes an image to a USB stick as it
is does the same. We have tried none of them.

### 4. Start the computer from the stick

Leave the stick in and restart. Most computers start from their own disk
unless told otherwise: press the key the computer shows while starting (often
F12, F9, Esc or F2) and choose the stick. A menu appears, and the first line
starts Tlonix.

**If it does not start:**

- _The stick is not in the list._ Switch the computer off, plug the stick into
  another USB port and try again. If it is still missing, write it once more.
- _It says "Security Violation", or Windows starts instead._ Secure Boot is
  still on. See "Secure Boot" below, before you change it.
- _The menu comes, then the screen stays black._ Start again and choose the
  line that says "plain graphics": the processor draws the picture, slowly,
  without the graphics card's own driver. It is for trying and installing.
- _It starts, but Wi-Fi, sound or the touchpad is missing, on a computer from
  this year._ Choose the line that says "newest Linux". What you install from
  there keeps the newest Linux. The first line uses the one NixOS looks after
  for longer.
- _An installed Tlonix stops and asks for a passphrase._ That is the one you
  chose for the disk, not your password.

If your menu does not have those two lines, your image is older than they are.

### 5. Try it

You arrive on the Tlonix desktop with nobody asking for a password: the sky,
the colours, Virgil with his welcome. All of it runs from the stick and from
memory. The computer's disk is left alone, nothing on it is mounted, and when
you shut down and pull the stick out, the computer is as it was.

Two things differ from an installed Tlonix:

- The stick does not know where you are: its clock shows universal time and
  its sky is Greenwich's. The installer asks for your time zone, and the
  installed machine's sky follows it.
- What you change is gone when you shut down.

**What works on this computer?** Open a terminal and type `tlonix doctor`. Under
"This computer" it says what it found (Wi-Fi, sound, graphics, camera,
fingerprint reader, sleep and more) and what it could not find.
`tlonix doctor --report` writes the same into a text file in your home folder,
without serial numbers, addresses or names, and sends nothing. Read it, and if
you like, put it into an [issue](https://github.com/bitbaum/tlonix/issues): it
helps the next person with the same computer. (On the stick, copy the file
somewhere else before you shut down.)

### 6. Install it

Open "Install Tlonix", the one icon on the desktop. It asks five things, one page each, and
changes nothing before the last:

1. **Language.**
2. **Where you are**, as a time zone. Tlonix takes the place of its sky from
   it.
3. **Keyboard.**
4. **You**: your name, a name for the computer, and one password. The name
   you log in with and the computer's name are suggested from your name.
   There is no separate administrator account: you use your own password
   for changes to the system. If you tick "log in automatically", that
   happens only on an encrypted disk, whose passphrase was asked just before.
5. **The disk.** A page first says what has been tried. If it sees a disk
   locked with BitLocker, it says so: Tlonix cannot be put beside a Windows on
   it, and to keep that you stop there. Then choose "Erase disk" to give
   Tlonix the whole disk; everything on it is deleted.
   "Encrypt system" is already ticked. Choose a passphrase and type it
   twice.

Then a summary shows what will happen, and "Install" does it. It builds your
machine from what is on the stick, so it needs no network.

**About the passphrase.** With the disk encrypted, whoever takes the computer
or the disk cannot read it. The computer asks for the passphrase every time
it starts, before anything else. Nobody can recover it: without it,
everything on the disk is lost. You can untick "Encrypt system". We do not
suggest it.

When it has finished, restart and pull the stick out. The computer asks for
the passphrase, and then you are on your own Tlonix desktop.

### What is on the computer afterwards

NixOS, with Tlonix switched on, described by four files in `/etc/nixos`:

- `flake.nix` says: this machine is NixOS, with Tlonix. It is the same file
  the three commands under "All of Tlonix, on NixOS" write.
- `configuration.nix` holds your answers: the computer's name, your time
  zone, language, keyboard and user.
- `hardware-configuration.nix` describes the disk, and how it is unlocked.
- `flake.lock` names the exact version of NixOS and of Tlonix the image was
  built from.

From there it is a Tlonix like any other, and the rest of this page applies:
"Check it", "Network calls", "Undo".

### Secure Boot

Secure Boot is a setting of the computer's firmware that only starts systems
signed with a key it knows. The image and the installed system are not
signed, so it has to be off, both to start the stick and afterwards.

**If Windows is on this computer**, do one of these two things before you
switch Secure Boot off: find your BitLocker recovery key (Windows usually
keeps it in the Microsoft account of whoever set the computer up), or switch
device encryption off in Windows and wait until it has finished. Otherwise
Windows may ask for that key and not start without it. Switch Secure Boot on
again before you start Windows.

Signing the installed system with your own keys (the NixOS project for that is
called lanzaboote) is planned and is not in this preview.

### Build the image yourself

With [Nix](https://nixos.org/download/) and a copy of
[the repository](https://github.com/bitbaum/tlonix), in its folder:

```sh
nix build .#iso
```

The image is then `result/iso/tlonix-0.3.0-preview-x86_64.iso`. Building it
downloads the whole desktop, about 11 GiB, and took 18 GiB of disk and about
twenty minutes on the machine GitHub lends us to build it.

## What 0.1 is

0.1 is what you add to a NixOS you already have. Three things you can use
today:

- **Tlonix on top of NixOS.** If your computer runs NixOS, three lines turn
  it into Tlonix: the KDE Plasma 6 desktop, the sky as its wallpaper, and
  colours that are light by day and dark by night, switched by the sun.
- **Virgil, the guide.** On Tlonix, Meta+Space opens a small window where
  you say or touch what you want ("bigger text", "warmer in the evening"),
  and the computer changes while you watch. See "Virgil" below.
- **The sky by itself.** The wallpaper works on any Linux with a Plasma 6
  desktop. It draws the Sun, the Moon, the stars and the weather over the
  place you are in, and under them a World: a place that does not exist,
  lit by your sky. There are fourteen, and each day has its own.

## What 0.1 is not

- It is not the image. 0.1 is added to a NixOS that is already installed;
  the image above, which installs Tlonix on an empty computer, is a preview
  of the version after it.
- Virgil changes the settings he knows (59 of them, from text size to the
  World, the battery and a second screen) and installs apps, and nothing
  else. He does nothing you did not
  ask for, and nothing to the system without your password.
- Beyond what Plasma brings it adds a video player, a calculator and a clock.
- The licence is MIT: the file `LICENSE` in the repository.

## Before you start

- A computer running NixOS (for all of Tlonix), or any Linux with Plasma 6
  and [Nix](https://nixos.org/download/) (for the sky only).
- A 64-bit Intel or AMD processor, or a 64-bit ARM one.
- Working graphics acceleration. The sky is drawn by the graphics card. On a
  machine without one it is drawn by the processor, and our test machine
  then spent between 1.6 and 2.8 processor cores on it at 1280x800, which is
  too much for daily use. We have not yet measured it with a graphics card.
- About 8 GiB of free disk. The Tlonix test system is 7.6 GiB, nearly all of
  it Plasma, against 1.0 GiB for the plain NixOS it was switched from.
- 4 GiB of memory is enough for the desktop: the test machine has that much.

Tlonix is tested on NixOS 26.11. The commands below put your machine on
NixOS 26.11. If it runs an older NixOS, that is an upgrade of the whole
system, and NixOS's release notes apply.

## All of Tlonix, on NixOS

Open a terminal and type:

```sh
cd /etc/nixos
sudo nix --extra-experimental-features 'nix-command flakes' flake init -t github:bitbaum/tlonix
sudo nixos-rebuild switch --flake /etc/nixos#tlonix
```

The first command changes to the folder where NixOS keeps the description of
your machine. The second writes one new file there, `flake.nix`. It says:
build this machine from the `configuration.nix` that is already here, and
add Tlonix. Every line in it is explained in the file itself. The third
builds that machine and switches to it. It downloads the desktop, so it
takes as long as your connection needs for a few gigabytes.

Then log out and log in again, or restart. You arrive on the Tlonix desktop.

If your machine already uses a flake, you do not need the template. Add the
input `tlonix.url = "github:bitbaum/tlonix/stable";`, add
`tlonix.nixosModules.tlonix` to your modules, and set `tlonix.enable = true;`.

### What you can set

All of these are optional, and each has a commented line in `flake.nix`.

- `tlonix.sky.location = { latitude = 38.7; longitude = -9.1; };` says where
  the sky is. Without it, the place is the city your time zone is named
  after. A place is used rounded to 0.1 degree, a cell about eleven
  kilometres wide, however exactly you write it.
- `tlonix.sky.weather.enable = false;` switches the weather off.
- `tlonix.updates.enable = false;` stops the machine keeping itself current
  (every hour it updates NixOS and Tlonix and builds the result, used from
  the next start or when you say "Use it now"; see "Network calls").
- `tlonix.look.enable = false;` keeps your own desktop and takes only the
  base settings.
- `tlonix.ai.local.enable = true;` runs a language model on your own
  machine (Ollama with `tlonix.ai.local.model`), for Virgil's wishes in your
  own words. It is off by default. Switching it on downloads the model,
  about a gigabyte, once.
- `tlonix.loki.enable = true;` is there from the start on a new computer, and
  asleep: nothing of it runs and nothing is sent until you put the computer on
  your [Loki](https://loki.orangecat.ch) account. For that, tell Virgil
  "connect this computer to my Loki" and say yes in Loki. Remove the line and
  Loki's part, up to 200 MB, goes. Work you send to this computer then runs
  here, as you, while you are logged in. `tlonix-loki sign-out` takes it off.
- `tlonix.guide.enable = false;` removes Virgil.
- `tlonix.guide.voice.enable = true;` puts a speech model (148 MB) into the
  system itself, for a machine that must hear without ever downloading
  later. Otherwise the first press of the microphone in Virgil's window
  shows what there is to choose from. That model listens in the system's
  language: English uses an English-only one, any other language a
  multilingual one of the same size. `tlonix.guide.voice.language = "de";` (or `"fr"`, or `"auto"` to
  hear which language it is) chooses another.

## Virgil

Press **Meta+Space** (the Windows key and the space bar) on the Tlonix
desktop. A small window opens. Hold **Meta+Alt+Space** and
talk; let go, and he does what you said. Or tap it for a conversation: he
answers on the screen and listens again, until you say "that is all", press the
keys once more, or nobody speaks for half a minute. No window opens for that: your words stand on the screen, white
while they are only heard, gold once it is done. With a speech model on this
computer that happens while you are still speaking. While you hold the keys, Esc throws the words away
and takes back what they did. What
needs a choice, a page or your yes opens his window; questions need a model. **Meta+K** shows every key; the list is in
[`distro/keys/KEYS.md`](../distro/keys/KEYS.md). Type or say what you want ("darker, and a timer for twenty minutes"): it is
done and kept at once, and he answers with what is now so. "Undo" takes back
the newest thing, then the one before. Or touch one of the settings the
window shows: the change happens at once, **Keep** writes it down, and so
does closing the window; **Undo** puts it back exactly as it was. **Changes**
lists what was kept, each with its own Undo. The first time,
he says hello with three things to try; one tap and that card is gone for
good.

Virgil also looks at the computer itself and says what would suit it: a
lighter desktop for an old one, a speech model that fits, a limit on
charging. You tick what you want and press "Do it". Type "set up" to see it
again. What he finds out stays on the computer.

Settings of the desktop are yours alone: kept in
`/etc/nixos/home/settings.json`, inside the machine's flake, and applied
every time you log in. A rebuild of the same files puts them back. Keep and
Undo write that file; neither needs a password. A change to the whole
system, like an app, is built first and switched only after the system asks
for your password. It is written to `/etc/nixos/tlonix.json`, which the
template's `flake.nix` reads, so it is part of your configuration like
anything else and stays after a rebuild.

What Virgil has been tried with, in this repository's tests: settings and
moods by name, with no model; a local model through Ollama's protocol, with
a stand-in in the tests and, on a four-core laptop from 2021, a real small
model; an Anthropic-shaped API and an OpenAI-compatible API, each with a
stand-in. A real Anthropic, OpenAI, Groq, Gemini or DeepSeek key has not
been tried in those tests.

He finds the settings by their everyday names on his own, and about forty
moods: "autumn", "cosy evening", "focus", "movie night", "rainy day", "night
owl", "my eyes are tired" and more, each a few settings at once (the accent,
the World, the night light, the brightness). Said, a mood is kept and told in
one line; touched in the list, it shows as one card, "Autumn: moon gold
accent, The garden of forking paths, warm evening light", with Keep, Undo,
"a bit less" and "a bit more". Moods also answer in German,
French, Spanish and Portuguese ("herbst", "noche de cine"), and so do the
settings ("Schrift größer", "mode sombre"). Settings and moods need no
model and change within a fraction of a second. **Settings**, in the
side bar of his window, has every setting of this computer in eight areas
and searches them, with KDE's own pages beside them.

Besides the look, the sound and the connections, he knows:

- **Language and region.** The system language (a system change: built,
  then your password, then the next login) and, for you alone, the formats
  of dates and times, numbers, units and paper size, which apps take up at
  your next login. Formats come in the languages the system has: its own,
  and English.
- **Power and battery.** How full the battery is and how worn, read only;
  the power mode (power saver, balanced, performance), at once; and where
  the laptop allows it, a charge limit such as 80%, which keeps the battery
  healthy for longer (a system change).
- **Displays.** The resolution and refresh rate, the brightness of an
  external screen, and where a second screen sits: to the left, to the
  right, above, mirrored, or one screen only. Because a wrong one can leave
  the screen black, a display change asks **Keep this display setup?** and
  goes back by itself after 15 seconds unless you say yes. Closing the
  window does not keep it.

A setting the computer does not have, like a battery on a desktop or a
second screen that is not plugged in, is not offered.

For wishes neither catches ("make it look like a submarine") he needs a
language model, and he takes the first of these that is there:

1. **A model on this computer**, if `tlonix.ai.local.enable = true;`.
   Nothing you say to him leaves the computer. Without one, he offers a
   **Turn on** button, which proposes exactly that line through the same
   build and password as an app.
   On a four-core laptop from 2021, under its everyday load, the local
   model made a change in 6 to 11 seconds, and for about half of such
   wishes found nothing to change; reading his instructions once, when he
   starts, takes most of a minute. Settings and moods do not wait for it.
2. **Your own API key**, if you put one in your keyring
   (`secret-tool store --label "Virgil" service tlonix-guide provider anthropic`)
   and name a model (`tlonix.guide.provider.model`). Then what you say to
   him, and what he reads to answer, go to that provider's servers: settings,
   how the computer is doing with the last error lines of its log, its
   configuration without secrets, and a picture of the screen when you ask
   about what is on it.
3. **Your own Claude Code**, if you set `tlonix.guide.provider.command`.
   The same goes to Anthropic, under your own account.

With 2 or 3 he can also look things up on the web and write a report into
your Documents, in the folder Virgil. His search words go to the company of
the model (with your own Anthropic key a search costs a cent), or to Wikipedia
and the GDELT news archive; your computer opens the pages itself, signed in
nowhere.

A question about the law in Switzerland, Liechtenstein or Luxembourg he looks
up in [Solon](https://solon.orangecat.ch), without an account. The words he
searches for go there.

Pages that must be used, not only read, he opens in a browser on a desktop of
his own. You see it in his window and can stop it; your mouse and your
programs stay yours, and he is signed in nowhere there. Pictures of that
desktop go to the model that answers you. This needs Firefox installed.

If you have an OrangeCat account, you can sign Virgil in (Settings, Virgil and
models). He then knows your calendar and to-dos, gives work to your bots, and
sees your projects and websites in Loki. What he reads there goes on to the
model that answers you. Anything that reaches others waits for your yes. You
can sign out there, or remove this computer in OrangeCat's settings.

### Your mail

Settings, "Virgil and models", "Your mail" connects your mailbox. Gmail,
iCloud and Fastmail make a password just for Virgil; for most others you type
the two servers your mail company names. Outlook and Hotmail do not work yet.
Then ask: "anything new?", "what did Anna write?", "answer that I am coming".
He shows you every mail before it goes and sends nothing without your yes. He
deletes, moves and marks nothing.

### Your calendar

Settings, "Virgil and models", "Your calendar" takes the private link of a
calendar. In Google Calendar it is under Settings, your calendar, "Secret
address in iCal format". Then ask: "what is on tomorrow?", "am I free on
Friday?", "put the dentist in on Tuesday at two". For a new appointment he
opens Google Calendar with everything filled in, and you press Save there.

There is no paid default and no account: with none of these, he still
changes everything he knows by name, and nothing leaves the computer.

To turn him off for good: `tlonix.guide.enable = false;` in `flake.nix`, and
`sudo nixos-rebuild switch --flake /etc/nixos#tlonix`.

## Only the sky, on any Plasma 6 desktop

```sh
nix run github:bitbaum/tlonix#install-sky
```

This installs the wallpaper for you alone, into
`~/.local/share/plasma/wallpapers/com.tlonix.sky`. It needs no root and
changes nothing else. Then choose it: right-click the desktop, "Desktop and
Wallpaper", and set "Wallpaper type" to "Tlonix Sky". Or let the same
program choose it on every desktop:

```sh
nix run github:bitbaum/tlonix#install-sky -- select
```

To take it away again:

```sh
nix run github:bitbaum/tlonix#install-sky -- remove
```

If Nix answers that `nix-command` or `flakes` is disabled, put
`--extra-experimental-features 'nix-command flakes'` after the word `nix`.

In the wallpaper's settings you can keep one World instead of each day's
own, or have the sky alone; give a place by hand; and switch the weather
off.

## Check it

Nothing here is true because this page says so. Each claim has a command,
and our tests type the same commands on a machine that was just installed.

It is Tlonix:

```sh
grep VARIANT /etc/os-release
```

The answer names Tlonix. It is still NixOS underneath, and says that where
programs ask: `grep ^ID= /etc/os-release` answers `ID=nixos`.

The sky is installed, and it is your wallpaper:

```sh
kpackagetool6 --type Plasma/Wallpaper --list --global | grep com.tlonix.sky
grep wallpaperplugin ~/.config/plasma-org.kde.plasma.desktop-appletsrc
```

The sky is really drawing:

```sh
journalctl --user -b | grep "Tlonix Sky"
```

It answers "the shader is running".

The colours follow the sun:

```sh
tlonix-look --dry-run
systemctl --user list-timers tlonix-look.timer
```

The first prints the hour, how high the Sun is over your place, and which
colours that means, and changes nothing. The second shows the timer that
looks every ten minutes.

Earlier versions of your system are kept:

```sh
sudo nixos-rebuild list-generations
```

## Network calls

Tlonix's own code makes these, and each has a switch.

**The weather.** The sky asks `api.open-meteo.com` for the weather every 15
minutes while it is shown. It sends the place rounded to 0.1 degree and
nothing else. As with any connection, that server sees the address the
request comes from. Switch it off with `tlonix.sky.weather.enable = false;`,
or, for the sky and the clock at once, with "Weather from the internet" on
Virgil's Privacy page. The clock in the bar asks the same server the same way,
only when you open it; "Turn off" is beside it, and news is read there only
from papers and feeds you add yourself. The Sun, the
Moon and the stars are computed on your machine and need no network.

**Updates.** Every hour the machine asks GitHub for the newest NixOS and
Tlonix and, if either moved, downloads what changed from `cache.nixos.org`
(the parts of Virgil from `registry.npmjs.org`, NVIDIA's driver from
`download.nvidia.com` and Claude Code from Anthropic, if you installed those)
and builds the new version in the background. Nothing changes while you work: Virgil tells you
once that an update is ready and what is in it, with "Use it now" and "At
next restart". Tlonix comes from its `stable` channel, which only moves after
Tlonix's own checks passed. It waits while the laptop is on battery or the
connection is metered. A failed build changes nothing and is tried again
after a day, and the version before is always in the boot menu. If a new
version does not start three times, the one before runs again by itself (with
systemd-boot). When updates stop going on, a notice says so once, and
`tlonix status` says why. Switch them off with
`tlonix.updates.enable = false;`; `journalctl -u tlonix-update` shows what
it did.

**Loki, if you switched it on and signed in.** Loki's agent asks
`loki.orangecat.ch` for work every few seconds and reports the computer's
name and size, its graphics cards, its programs and AI tools, the AI sessions
open on it and the state of its projects. Switch it off with
`tlonix-loki sign-out`.

This is a statement about Tlonix's own code: the module, the wallpaper, the
clock, the program that switches the colours, and the installer. It is not a statement
about every program on a NixOS machine. NixOS sets the clock over the
network, Nix downloads packages when you tell it to build, and the programs
you install make their own connections.

Two things that a plain NixOS with Plasma switches on are left off by
Tlonix, because they use the network without being asked each time: the
location service (`services.geoclue2`) and the firmware updater
(`services.fwupd`), which fetches a list of firmware once a day. If you want
updates for the computer's own firmware, add `tlonix.firmware.enable = true;`
to your configuration. Nothing is fetched by itself then either:
`fwupdmgr refresh` asks `cdn.fwupd.org` for the list, `fwupdmgr get-updates`
shows what there is for this computer, and `fwupdmgr update` installs it after
your yes. Keep the charger plugged in for that.

To check it:

```sh
nix build github:bitbaum/tlonix#checks.x86_64-linux.ledger
cat result
systemctl list-unit-files | grep -E "geoclue|fwupd"
```

The first two list every address written in Tlonix's own code and every
place that opens a connection: the sky's weather, the clock's weather, the news
feeds you add to the clock, and Virgil's, which are this
computer (`127.0.0.1`), the provider's only with your own key, and
OrangeCat's and Loki's only when you signed in. The web pages he looks up
when you ask are in no list, because they depend on the question. The
third prints nothing.

## Who is allowed what

Tlonix creates no person's account, adds nobody to any group and gives nobody
new rights. (One service, `rtkit`, runs under an account of its own: it lets
the sound go first, so that it does not stutter when the computer is busy.) In
particular it does not make your account trusted by Nix, and it
does not switch Docker on. Either of those would make an ordinary account
equal to root: a trusted user can have Nix run anything as root, and a
member of the `docker` group can give a container the whole disk. A desktop
does not need that, so the choice stays yours.

```sh
nix config show trusted-users
```

answers `root`.

## How accurate the sky is

The Sun and the Moon are computed on your machine from the clock and your
place. We compare the result with an ephemeris (PyEphem) at 1,000 random
moments and places, on every change. The Sun is within 0.02 degree of it and
the Moon within 0.03 degree. For scale, each of them is about half a degree
wide.

It is a drawing and not a planetarium. The Sun and the Moon are at their
real height and on their real side of the sky, on a scale that fits a
screen. The bending of light near the horizon is not modelled, so the real
Sun rises a few minutes before the drawn one. The stars are 66 bright ones
with their constellation figures, placed for your place and the hour; the
faint ones around them are a pattern. There are no planets. The World under
the sky is imagined: only its light and its weather are yours.

If your time zone names no city, such as UTC, Tlonix has no place for you.
It then guesses nothing: the wallpaper says that it has no place and asks
you for one in its settings, and the colours stay as they are.

## Undo

Go back to the system you had before:

```sh
sudo nixos-rebuild switch --rollback --no-reexec
```

That switches to the system from before the last rebuild. The boot menu of
NixOS lists the earlier systems as well.

Your wallpaper and colours are settings in your home folder, and a rollback
does not change those. If the sky is removed while your desktop still names
it, the desktop is black behind its panel until you choose another
wallpaper. To avoid that, type this before you remove Tlonix:

```sh
tlonix-look --leave
```

It gives your desktop back to Plasma's own wallpaper, colours and panel
style, and tells Tlonix to stay out of it. `tlonix-look --join` is the
opposite. If Tlonix is already gone, right-click the desktop, open "Desktop
and Wallpaper" and choose a wallpaper.

To remove Tlonix for good, take the Tlonix lines out of
`/etc/nixos/flake.nix`, or set `tlonix.enable = false;`, and rebuild.

You can also keep Tlonix and change one part. Each piece is a default.
Choose another wallpaper, another colour scheme or another panel style in
System Settings, and Tlonix leaves your choice alone.

## Known limits

- Tested on NixOS 26.11 with Plasma 6.8 only.
- The sky by itself is tested with a running Plasma on NixOS only. On
  Ubuntu only its installation is tested, and other distributions not at
  all. If the desktop stays black after you choose it,
  `journalctl --user -b | grep "Tlonix Sky"` says whether the shader loaded.
- On 64-bit ARM everything builds and the small checks run. The tests that
  boot a whole machine run on Intel and AMD only.
- The cost of the sky on a graphics card has not been measured yet.
- Nix downloads the whole Tlonix repository to use any part of it. That is
  about 100 MB, nearly all of it the website that lives in the same
  repository.
- Our test machines have no network, so the weather request itself is not
  exercised by a test. Its address and its switch are checked by reading
  the code.
- The image has been started and installed in virtual machines only, under
  UEFI, with Secure Boot off. No real computer yet, no BIOS, no Windows or
  macOS program for writing the stick.
- The installer's window is not clicked through by a test. Its job is run
  with answers given to it directly, on a disk laid out by hand the way the
  installer lays it out: one partition for starting, the rest encrypted.
  "Install alongside", "Replace a partition" and "Manual partitioning" are
  the installer's own and untried here.
- On a machine installed from the image, no test has yet rebuilt the system
  afterwards (`nixos-rebuild`): that asks GitHub for Tlonix's source, and the
  test machines have no network.
- The image is not signed. Its checksum shows the download is intact, not
  who made it.

## Where each command on this page was run

- The three commands that turn a NixOS into Tlonix, and the rollback: by the
  test called `becomes`, which starts a plain NixOS in a virtual machine and
  types them. The machine has no network, so the template and the packages
  are read from copies inside it instead of from GitHub. The same test then
  has Virgil build a time-zone change from those copies, and switch only
  after the password. The copies have no signatures, so that machine turns
  the signature check off; a real machine gets signed paths from the cache.
- The commands under "Check it", the trusted-users and unit-files checks,
  `tlonix-look --leave` and `tlonix-look --join`: by the test called
  `desktop`, as an ordinary user on a Tlonix machine.
- `nix run` with `install-sky`, with and without `remove`: on Ubuntu, in
  the workflow `.github/workflows/distro.yml`, where no Plasma is running.
  The same program with `select` and `remove` against a running Plasma: by
  the `desktop` test, which has it on the machine under its own name,
  `tlonix-install-sky`, because that machine has no network for `nix run`.
- The two `nix build` checks: in the same workflow, on Intel/AMD and on ARM.
- `nix build .#iso`, the two `sha256sum -c` commands and the `cat` that joins
  the parts, `lsblk` and `dd`: in the workflow `.github/workflows/image.yml`,
  on the image as it would be released. There the stick is a file standing
  in for one, and what `dd` wrote is read back and compared.
- Starting from the stick and trying it: by the test called `live`, which
  starts the image as a USB stick in a virtual machine with UEFI firmware,
  waits for the desktop, the sky and Virgil, and opens the installer from
  its icon.
- Installing: by the test called `install`, on a virtual machine with an
  empty disk and no network card. It runs the installer's job, starts the
  machine from its disk, types the passphrase, and waits for the desktop of
  the person it was installed for.

All of them run again on every change to Tlonix. The reference for every
option, everything the module changes and how the tests work is
`distro/README.md` in the repository.
