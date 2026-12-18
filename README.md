# Tlonix

Tlonix is a Linux distribution built on NixOS. It is early: the ideas are
further along than the code.

This repository holds its website, served at
[tlonix.orangecat.ch](https://tlonix.orangecat.ch), and the distribution
itself as far as it exists: version 0.1, a NixOS module and the sky wallpaper
([`docs/install.md`](docs/install.md) to install it, [`distro/`](distro/README.md)
for how it is built and checked).

## What is here

- `site/` is the website: plain HTML, CSS and JavaScript with no build step.
  It is served exactly as it is, at the same addresses as always (`/`,
  `/technology.html` and `/technology`).
- Around it is a small [Next.js](https://nextjs.org) app that adds what static
  files cannot do:
  - **Early-access sign-up.** `POST /api/signup` stores an email address in
    Postgres and mails a confirmation link; every mail carries a link that
    deletes the address.
  - **The guide.** `POST /api/ask` answers a visitor's question from the
    site's own pages, with links to the page and section each claim comes
    from. `/ask/embed` is its chat, and `/ask/loader.js` opens that chat in a
    panel on any page of the site.
  - `GET /api/weather?lat=..&lon=..`, the current sky over a rounded 0.1° cell
    from [Open-Meteo](https://open-meteo.com/), fetched by the server so the
    browser contacts no third party.
  - `GET /api/health`, which says which commit is serving and what is
    switched on.
- `docs/privacy.md` is the privacy text: what is stored, why, and how to
  delete it.
- `distro/`, with `flake.nix` and `flake.lock` beside this file, is Tlonix
  0.1 as a Nix flake: the module, the sky, a template and their tests. It
  shares nothing with the website's code: the website's checks skip it, and
  it has its own workflow (`.github/workflows/distro.yml`) that runs only
  when it changes. `docs/install.md` is its page for people, and the guide
  can quote it like any other file in `docs/`.

## Run it

```sh
pnpm install
pnpm dev             # http://localhost:3000
pnpm run verify      # everything CI checks: format, links, lint, types, tests, build, smoke
```

With no environment at all the website is served as it is, sign-up answers
"unavailable" and the guide hands over the matching pages instead of an
answer. `.env.example` lists what switches each part on.

## Change the site

Replace the files in `site/` and open a pull request. Nothing else needs to
move: the build copies `site/` into `public/` (`scripts/stage.mjs`) and reads
its text into the guide's index (`scripts/build-index.mjs`), so the guide
knows a page from the moment it is merged. `pnpm run check:assets` fails if a
page points at a file that is not there.

Four folder names belong to the app and may not exist in `site/`: `api/`,
`ask/`, `signup/` and `_next/`.

### Switching on sign-up and the guide in the pages

Both are behind one flag each in `site/js/common.js` (`FLAGS`). The sign-up
form posts to `/api/signup`. For the guide, a page loads the panel once:

```html
<script src="ask/loader.js" defer></script>
```

and then `window.tlonixAskPanel("What is a rollback?")` opens it with a
question, `window.tlonixAskPanel()` just opens it, and
`window.tlonixAskPanel.close()` closes it. The panel takes its colours from
the page it sits in.

## How the guide answers

At build time the text of `site/*.html` and `docs/*.md` is cut into passages
that each know their page and anchor. A question is matched against them by
keyword ranking in memory; the best few go to a language model with the rule
to answer only from them, to cite them, to keep "works today" apart from
"planned", and to say "I don't know" when they do not cover the question.
Anything written in `site/` or `docs/` can therefore be quoted by the guide.

Model calls go through the free providers only. There is a daily ceiling on
answers for everybody together and one per visitor; past it, and whenever no
model answers, the guide says it is resting and links the pages the question
matched. Questions and answers are not stored, and the log records only that
a question was answered.

## What is stored

One table, `signups`: email address, an optional line about the machine, a
random token, when it was created and when it was confirmed. No IP address
and no browser details. Unsubscribing deletes the row.

## Deploying

Deploys are run by the fleet's forge, not from this repository
(`.github/workflows/deploy.yml` says how). The deploy applies new files in
`drizzle/` to the database, then builds the app. `GET /api/health` returns the
commit that is serving.
