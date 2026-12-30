# Tlonix

created_date: 2026-12-18
last_modified_date: 2026-12-23
last_modified_summary: Points at docs/PRD.md, the plan of what is done and what is left.

Tlonix is a Linux distribution built on NixOS. It is early: the ideas are
further along than the code.

This repository holds its website, served at
[tlonix.com](https://tlonix.com), and the distribution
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
  - **The portal** (switched off until the owner turns it on): accounts with
    no password, a profile at `/me` and "My library", works saved from the
    Library. See [The portal](#the-portal).
- `docs/privacy.md` is the privacy text: what is stored, why, and how to
  delete it.
- `docs/PRD.md` is the plan: what is done, what is left, and how heavy each
  item is.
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

These names belong to the app and may not exist in `site/`: `api/`, `ask/`,
`signup/`, `_next/`, `account/`, `me` and `sign-in` (with or without `.html`).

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

## The portal

Accounts and profiles, on [`@bitbaum/accountkit`](https://github.com/bitbaum/kits/tree/main/packages/accountkit)
(the fleet's one account system) with passwords switched off. Nobody needs a
password: a person signs in with a passkey, with a link sent by email (the
first link makes the account), or with OrangeCat where that is switched on.

| Address                  | What it is                                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `/sign-in`               | accountkit's sign-in, passkey first (`?next=/a/page` comes back there)                                                                 |
| `/me`                    | the settings: account (name, picture, leaving), `/me/computers`, `/me/saved`, `/me/security` (passkeys, two-step codes, other devices) |
| `/link`                  | where a person types the code a Tlonix computer shows                                                                                  |
| `/manage`                | the back office, for the people who run Tlonix; 404 for everybody else (below)                                                         |
| `/account/menu`          | the header's account control, made to be framed by the site                                                                            |
| `/account/loader.js`     | the one script the site includes: it mounts that control and the Library's save stars                                                  |
| `/api/account/summary`   | who is signed in, for the header (`{signedIn, user?, links}`)                                                                          |
| `/api/account/profile`   | `POST {name, avatarInitial, languages}`                                                                                                |
| `/api/library/saved`     | `GET` the saved works, `POST {workId, saved}`                                                                                          |
| `/api/account/computers` | `GET` the linked computers, `POST` to link, rename or remove one                                                                       |
| `/api/computers/*`       | for a linked computer, with its key: `report`, `setup`, `self`; and `link`, to get one                                                 |
| `/api/auth/*`            | accountkit's own routes                                                                                                                |

**It is off until the owner switches it on, and it fails closed.**
`TLONIX_PORTAL=on` in the box environment is the switch. Even then it opens
only with `BETTER_AUTH_SECRET` (32+ characters), the database and mail (for
the first sign-in link) all present. Until it is open, every address above
answers 404, `/account/loader.js` does nothing, and `/api/health` stays 200
and says `"portal": "off"` or `"unconfigured"` (`lib/portal.ts`). OrangeCat
has its own switch, `TLONIX_ORANGECAT=on`, and needs Tlonix's own OrangeCat
client (`ORANGECAT_OAUTH_CLIENT_ID` and `_SECRET`; callback
`https://tlonix.com/api/auth/oauth2/callback/orangecat`). Another
app's client in the shared environment is never used.

### The back office

`/manage` is `@bitbaum/adminkit`'s five screens: what needs doing, what people
said they would run Tlonix on, who runs it, what works, and the counts. It
shows no address of anybody who signed up (`lib/manage/data.ts`,
`docs/privacy.md`). Who gets in is the role on the account. The first admin is
the owner named by `OWNER_EMAILS` (a confirmed address) or `OWNER_ACTOR_IDS`
in the box environment, once, on their first visit to `/manage`; everybody
after that is invited from its People screen by a link that works once.

### What the site emits

The site is another repository's work; these are the hooks it uses. Nothing
appears until the portal is on, so the site can ship them first.

1. Once per page, in `<head>`:

   ```html
   <script src="/account/loader.js" defer></script>
   ```

   It asks `/api/account/summary`. On a 404 (portal off) it stops there.

2. The header slot. The control goes into the first element marked
   `data-account-slot`; without one, into the header row (`.top .wrap`),
   before the menu button. It is 44px high and as wide as "Sign in" or the
   avatar, and it opens its menu over the page:

   ```html
   <span data-account-slot></span>
   ```

3. The Library's save stars. Every element with `data-work-id` gets a star
   for a signed-in person (nobody else sees one). The id is the entry's own
   short id, lower-case letters, digits and dashes (`a01`). It is the same
   value as the entry's anchor, so "My library" can link back to
   `/library.html#a01`. The star goes into the element's `[data-work-title]`
   child if it has one, else its first `h2` to `h4`, else the element itself:

   ```html
   <article class="lib-entry" id="a01" data-work-id="a01">
     <h4 data-work-title>
       <span class="lib-id">A01</span> <cite>Tlön, Uqbar, Orbis Tertius</cite>
     </h4>
     …
   </article>
   ```

   The list of works that may be saved, and their titles on `/me/saved`, is read
   from `site/library.html` at build time (`scripts/stage.mjs`): an
   `article.lib-entry`'s `data-work-id`, else its `id`. A star and the
   control take the page's colours (`--accent`, `--ink-*`) and can be
   restyled from the site's stylesheet (`.tlx-save`, `.tlx-account`), because
   the loader's own rules have zero specificity. Soft navigation is covered:
   entries that arrive with a new `<main>` get their star.

### What the portal stores

Only what a person gives, and all of it is deleted with the account (every
table hangs off `users.id` with `ON DELETE CASCADE`): the account itself
(an email address, the display name, sign-in methods, passkeys' public keys,
sessions with no IP address and no user agent), `profiles` (the avatar
letter, the languages), `library_saved` (work id, when), `computers` (a name,
what the computer last said, a hash of its key) and `computer_links` (a code
being answered, as a hash, for ten minutes). There are no
analytics and no tracking. A signed-out visitor is sent no cookie, except
one sealing their own model key if they give one; a signed-in one carries one
session cookie.

`machine_backups` holds a person's setups, the five newest. The computer
encrypts each one with a phrase that never leaves it (`tlonix setup save`), and
the server keeps ciphertext it cannot read, with its size and date.

### Linked computers

`tlonix account link` shows a code; its owner types it on `/link`, signed in,
and the computer collects a key of its own. Only hashes of the code and the key
are stored. The key can say how the computer is, and keep and fetch encrypted
setups; it opens nothing else. A code has 32^8 forms, lasts ten minutes, and one
person may try ten in that time. What a report may hold is in `lib/computers.ts`
and is refused whole if anything else is in it; the computer's half is
`distro/pkgs/agents/tlonix_agents/account.py`, and a test keeps the two the same.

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

`signups`: email address, an optional line about the machine, a random token,
when it was created and when it was confirmed. No IP address and no browser
details. Unsubscribing deletes the row. With the portal on, the account
tables too ([The portal](#what-the-portal-stores)), each deleted with its account.

## Deploying

Deploys are run by the fleet's forge, not from this repository
(`.github/workflows/deploy.yml` says how). The deploy applies new files in
`drizzle/` to the database, then builds the app. `GET /api/health` returns the
commit that is serving.
