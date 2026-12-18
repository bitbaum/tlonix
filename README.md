# Tlonix

Tlonix is a Linux distribution built on NixOS. It is early: the ideas are
further along than the code.

This repository holds its website, served at
[tlonix.orangecat.ch](https://tlonix.orangecat.ch).

## What is here

- `site/` — the website: plain HTML, CSS and JavaScript, no build step.
- `server.mjs` — a small Node server with no dependencies that serves `site/`,
  plus `GET /api/health` and `GET /api/weather?lat=..&lon=..` (the current sky
  over a rounded 0.1° cell from [Open-Meteo](https://open-meteo.com/), fetched
  by the server so the browser contacts no third party).
- `scripts/check-assets.mjs` — fails if a page points at a file that is not there.

## Run it

```sh
npm start            # http://127.0.0.1:3000
npm run verify       # asset check and server tests
```

## Change the site

Replace the files in `site/`, run `npm run verify` (every local link must
resolve), and open a pull request. A merged change is deployed automatically.
