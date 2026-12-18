# Tlonix

Tlonix is a Linux distribution built on NixOS. It is early: the ideas are
further along than the code.

This repository holds its website, served at
[tlonix.orangecat.ch](https://tlonix.orangecat.ch).

## What is here

- `site/` — the website: plain HTML, CSS and JavaScript, no build step.
- `server.mjs` — a small Node server with no dependencies that serves `site/`.
- `scripts/check-assets.mjs` — fails if a page points at a file that is not there.

## Run it

```sh
npm start            # http://127.0.0.1:3000
npm run verify       # asset check and server tests
```

## Change the site

Edit or replace the files in `site/`, run `npm run verify`, and open a pull
request. A merged change is deployed automatically.
