# Install Tlonix 0.1

Tlonix 0.1 is the first version somebody other than its author can install.
This page says what you get, the exact commands, how to check each thing it
claims, and how to undo it.

## What 0.1 is

Two things you can use today:

- **Tlonix on top of NixOS.** If your computer runs NixOS, three lines turn
  it into Tlonix: the KDE Plasma 6 desktop, the sky as its wallpaper, and
  colours that are light by day and dark by night, switched by the sun.
- **Virgil, the guide.** On Tlonix, Meta+Space opens a small window where
  you say or touch what you want ("bigger text", "warmer in the evening"),
  and the computer changes while you watch. See "Virgil" below.
- **The sky by itself.** The wallpaper works on any Linux with a Plasma 6
  desktop. It draws the Sun, the Moon, the stars and the weather over the
  place you are in, and under them a World: a place that does not exist,
  lit by your sky. There are eight, and each day has its own.

## What 0.1 is not

- There is no installer image yet. You cannot put Tlonix on a USB stick and
  install it on an empty computer. You install NixOS first, with NixOS's own
  installer, and then add Tlonix.
- Virgil changes the settings he knows (45 of them, from text size to the
  World, the battery and a second screen) and installs apps, and nothing
  else. He does nothing you did not
  ask for, and nothing to the system without your password.
- It brings no applications beyond what Plasma brings.
- The licence is being decided. Until it is, the repository carries none.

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
input `tlonix.url = "github:bitbaum/tlonix";`, add
`tlonix.nixosModules.tlonix` to your modules, and set `tlonix.enable = true;`.

### What you can set

All of these are optional, and each has a commented line in `flake.nix`.

- `tlonix.sky.location = { latitude = 38.7; longitude = -9.1; };` says where
  the sky is. Without it, the place is the city your time zone is named
  after. A place is used rounded to 0.1 degree, a cell about eleven
  kilometres wide, however exactly you write it.
- `tlonix.sky.weather.enable = false;` switches the weather off, and with it
  the only network call Tlonix makes.
- `tlonix.look.enable = false;` keeps your own desktop and takes only the
  base settings.
- `tlonix.ai.local.enable = true;` runs a language model on your own
  machine (Ollama with `tlonix.ai.local.model`), for Virgil's wishes in your
  own words. It is off by default. Switching it on downloads the model,
  about a gigabyte, once.
- `tlonix.guide.enable = false;` removes Virgil.
- `tlonix.guide.voice.enable = true;` lets you speak to Virgil. Speech is
  turned into text on your machine; building it downloads the speech model
  (148 MB) once. He listens in the system's language: English uses an
  English-only model, any other language a multilingual one of the same
  size. `tlonix.guide.voice.language = "de";` (or `"fr"`, or `"auto"` to
  hear which language it is) chooses another.

## Virgil

Press **Meta+Space** (the Windows key and the space bar) on the Tlonix
desktop. A small window opens. Type or say what you want, or touch one of
the settings it shows: the change happens at once, so you see it before you
decide. **Keep** writes it down, and so does closing the window; **Undo**
puts it back exactly as it was, and **Recently** lists what was kept, each
with its own Undo. The first time,
he says hello with three things to try; one tap and that card is gone for
good.

Settings of the desktop are yours alone: kept in
`~/.config/tlonix/settings.json` and applied every time you log in, for
whoever uses the computer. A change to the whole system, like an app, is
built first and switched only after the system asks for your password. It is
written to `/etc/nixos/tlonix.json`, which the template's `flake.nix` reads,
so it is part of your configuration like anything else and stays after a
rebuild.

He finds the settings by their everyday names on his own, and about forty
moods: "autumn", "cosy evening", "focus", "movie night", "rainy day", "night
owl", "my eyes are tired" and more, each a few settings at once (the accent,
the World, the night light, the brightness). A mood shows as one card,
"Autumn: moon gold accent, The garden of forking paths, warm evening light",
with Keep, Undo, "a bit less" and "a bit more". Moods also answer in German,
French, Spanish and Portuguese ("herbst", "noche de cine"), and so do the
settings ("Schrift größer", "mode sombre"). Settings and moods need no
model and change within a fraction of a second. **What can I say?**, at the
top of the window, lists every setting and mood this computer has, by
group, with words for each, and searches them.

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
   him, and the names and values of the settings he reads, go to that
   provider's servers.
3. **Your own Claude Code**, if you set `tlonix.guide.provider.command`.
   The same goes to Anthropic, under your own account.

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

The answer names Tlonix. It is still NixOS underneath, and says that too.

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

## The one network call

The sky asks `api.open-meteo.com` for the weather every 15 minutes while it
is shown. It sends the place rounded to 0.1 degree and nothing else. As with
any connection, that server sees the address the request comes from. This is
the only network call made by Tlonix's own code. Switch it off with
`tlonix.sky.weather.enable = false;`, or with "Show the real weather" in the
wallpaper's settings. The Sun, the Moon and the stars are computed on your
machine and need no network.

This is a statement about Tlonix's own code: the module, the wallpaper, the
program that switches the colours, and the installer. It is not a statement
about every program on a NixOS machine. NixOS sets the clock over the
network, Nix downloads packages when you tell it to build, and the programs
you install make their own connections.

Two things that a plain NixOS with Plasma switches on are left off by
Tlonix, because they use the network without being asked each time: the
location service (`services.geoclue2`) and the firmware updater
(`services.fwupd`), which fetches a list of firmware once a day. If you want
firmware updates from inside the system, add `services.fwupd.enable = true;`
to your configuration.

To check it:

```sh
nix build github:bitbaum/tlonix#checks.x86_64-linux.ledger
cat result
systemctl list-unit-files | grep -E "geoclue|fwupd"
```

The first two list every address written in Tlonix's own code and every
place that opens a connection: there is one, and Virgil's, which are this
computer (`127.0.0.1`) and, only with your own key, the provider's. The
third prints nothing.

## Who is allowed what

Tlonix creates no user, adds nobody to any group and gives nobody new
rights. In particular it does not make your account trusted by Nix, and it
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

## Where each command on this page was run

- The three commands that turn a NixOS into Tlonix, and the rollback: by the
  test called `becomes`, which starts a plain NixOS in a virtual machine and
  types them. The machine has no network, so the template and the packages
  are read from copies inside it instead of from GitHub.
- The commands under "Check it", the trusted-users and unit-files checks,
  `tlonix-look --leave` and `tlonix-look --join`: by the test called
  `desktop`, as an ordinary user on a Tlonix machine.
- `nix run` with `install-sky`, with and without `remove`: on Ubuntu, in
  the workflow `.github/workflows/distro.yml`, where no Plasma is running.
  The same program with `select` and `remove` against a running Plasma: by
  the `desktop` test, which has it on the machine under its own name,
  `tlonix-install-sky`, because that machine has no network for `nix run`.
- The two `nix build` checks: in the same workflow, on Intel/AMD and on ARM.

All of them run again on every change to Tlonix. The reference for every
option, everything the module changes and how the tests work is
`distro/README.md` in the repository.
