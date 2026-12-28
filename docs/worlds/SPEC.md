# What a Tlonix World is

Written by Tlonix, 2026-12-26. This is the one specification of a World: why it
exists, what is in it, how it is made, changed and shared.

How to read it:

- **Today** means it works on `main` now. The link is the file or the page that
  proves it.
- **Roadmap** means it is not built. The link is its line on the
  [roadmap](https://tlonix.com/mission.html#roadmap).
- **Intent** says why, or what we want. It is not a claim about the software.

A mark covers its whole paragraph. When something on the roadmap is built, its
line here changes in the same pull request.
[`scripts/world-spec.test.ts`](../../scripts/world-spec.test.ts) fails when a
line has no mark, when a file named here is gone, or when a Roadmap line points
at something that is not planned.

## 1. Why Worlds exist

- **Intent.** "We develop the worlds in which we develop worlds."
- **Intent.** A World is the space you build in. Its scene and its music are
  there to give you flow. It is the home of Virgil, the guide. And it is proof
  that Tlonix is open: anyone can see how a World is made, copy it and change it.
- **Today.** A World is a scene under the real sky. The sun, the moon and the
  weather of your place light it, on the desktop and on the
  [Worlds page](https://tlonix.com/worlds.html). Both use the same light model
  ([`skystate.js`](../../distro/worlds/lib/skystate.js)).
- **Today.** A different World comes each day, by one rule that the site and the
  desktop share ([`index.js`](../../distro/worlds/index.js)).
- **Today.** Virgil is reached from the World: the right-click menu of the
  desktop has "Open Virgil"
  ([`main.qml`](../../distro/pkgs/sky/package/contents/ui/main.qml)). He changes
  the World when you ask ([`drivers.mjs`](../../guide/server/drivers.mjs)). He is
  not a figure inside the scene.
- **Today.** The source of every World we ship is public, under the
  [MIT licence](../../LICENSE), in [`site/worlds/`](../../site/worlds) and
  [`distro/worlds/`](../../distro/worlds).

## 2. A World is a package

### The files

- **Today.** A World is a folder: `manifest.json`, the scene `world.frag`, for
  some a second shader `bake.frag`, and preview pictures. A checker refuses any
  other file except a README and a LICENSE, and a package that is too large
  ([`build.mjs`](../../distro/worlds/tools/build.mjs)).
- **Today.** The scene is a program for the graphics card, not a picture. It
  gets the sky, the weather and the time as numbers, and it cannot open files or
  the network ([`assemble.js`](../../distro/worlds/lib/assemble.js)).
- **Today.** The registry lists every World whose status is `registered`, with a
  hash of its scene and manifest
  ([`registry.json`](../../site/worlds/registry.json)). It leaves out the author
  and the licence; those stand only in the manifest.

### The manifest

- **Today.** The format is `spec: 1`. It is written down in
  [`manifest.schema.json`](manifest.schema.json), and
  [`scripts/world-manifests.test.ts`](../../scripts/world-manifests.test.ts)
  checks every manifest in the repository against it.
- **Today.** Every manifest here has an id, a name, a description, the prompt,
  the author, the licence, words for the music, and a composition for wide and
  for tall screens
  ([an example](../../site/worlds/cyclical/manifest.json)).
- **Today.** A World has a `name`, a `tagline` and a `haiku`. The tagline is one
  sentence under the name, at most 60 characters. The haiku is three lines, shown
  only when somebody asks for it. A registered World has all three
  ([`build.mjs --check`](../../distro/worlds/tools/build.mjs) fails without them).
- **Today.** Now and then somebody passes by: a plane, a few birds, a fox, a cat.
  A World says who may come in `visitors`; the desktop and the website draw them
  with [the same lines](../../distro/worlds/lib/visitors.js), over the picture, so
  the World itself is not drawn again. Nobody comes in rain, snow or fog, or to a
  person who asked for less movement.
- **Today.** The schema also allows `parent`, `lineage` and `credits`. They are
  optional, so older manifests stay valid. The lit doorway names its painter
  ([`manifest.schema.json`](manifest.schema.json)).
- **Roadmap.** Programs read the parent and the credits, keep them in the
  registry and show them
  ([one package](https://tlonix.com/mission.html#rm-world-package)).

`parent` is the World this one was changed from. `lineage` is every World before
it, the oldest first, and ends with the parent. `credits` names everyone else
whose work is in it, such as a composer. For example:

```json
{
  "parent": {
    "id": "brutalist",
    "name": "Rain quarter",
    "author": "Tlonix",
    "licence": "MIT",
    "source": "https://github.com/bitbaum/tlonix/tree/main/site/worlds/brutalist"
  },
  "credits": [{ "name": "A composer", "for": "music", "licence": "CC BY 4.0" }]
}
```

### The music

- **Today.** The manifest has two or three words for the music, not the music
  itself. On the site, a table in the player gives each World its moods and
  genres, and "The cyclical night" a piece of its own
  ([`music.js`](../../site/js/music.js)).
- **Today.** That piece has its own licence, CC BY 4.0, while the scene is MIT
  ([`CREDITS.txt`](../../site/audio/CREDITS.txt)).
- **Roadmap.** A World brings its own music in the package, on the site and on
  the desktop ([one package](https://tlonix.com/mission.html#rm-world-package)).

### The behaviour

- **Today.** What moves is written in the scene. A scene can answer the hour, the
  sun, the moon, wind, rain, snow and fog. It is also told where the pointer is,
  but no World in the registry uses that
  ([`assemble.js`](../../distro/worlds/lib/assemble.js)).
- **Roadmap.** Behaviour beyond the scene is an optional part of the package
  ([one package](https://tlonix.com/mission.html#rm-world-package)).

## 3. Versions and going back

- **Today.** The Worlds we ship are versioned by git, like all of the
  repository. Their history is
  [public](https://github.com/bitbaum/tlonix/commits/main/site/worlds).
- **Today.** They are built into the wallpaper's Nix package
  ([`sky/default.nix`](../../distro/pkgs/sky/default.nix)). So an update that
  brings new Worlds is a new generation of the system, and `tlonix rollback`
  brings back the set from before
  ([`tlonix.sh`](../../distro/pkgs/cli/tlonix.sh)).
- **Today.** Which World you look at is not part of a generation. It is a setting
  in your home folder, and a system rollback does not change it
  ([`distro/README.md`](../../distro/README.md)). Virgil's Undo does
  ([`state.mjs`](../../guide/server/state.mjs)).
- **Today.** If your setup is a flake with Home Manager and git, the World you
  keep with Virgil is also a git commit there
  ([`state.mjs`](../../guide/server/state.mjs)).
- **Roadmap.** Switching a World is a Nix generation, with rollback
  ([in the system's description](https://tlonix.com/mission.html#rm-world-generation)).
- **Today.** A World you make at home keeps every draft in a numbered folder, and
  any of them can be chosen again. That is not git
  ([`maker.mjs`](../../guide/server/maker.mjs)).
- **Roadmap.** A World you share has its versions in git
  ([sharing](https://tlonix.com/mission.html#rm-world-share)).

## 4. Remix

- **Intent.** Remix is the main action. Anyone can add a World, change one, or
  keep a version of their own. Who made what stays in sight.
- **Today.** You can do it by hand. Fork the repository, copy a World's folder,
  change it, check it with
  [`build.mjs --check`](../../distro/worlds/tools/build.mjs), and open a pull
  request ([Contribute](https://tlonix.com/contribute.html)).
- **Today.** With Virgil you can keep changing a World he made on your computer.
  He cannot open one of ours to change it
  ([`maker.mjs`](../../guide/server/maker.mjs)).
- **Roadmap.** You change any World by saying what should be different
  ([by saying it](https://tlonix.com/mission.html#rm-world-change)).
- **Roadmap.** A remix records its parent by itself, and everyone it comes from
  is named wherever it is shown
  ([remix](https://tlonix.com/mission.html#rm-world-remix)).

## 5. Making a World with Virgil

- **Today.** You tell Virgil a few words or give him a few pictures. He shows
  sketches to choose from, draws the one you take, and improves it in drafts
  ([`world.md`](../../guide/server/model/world.md)). Pictures are what he looks
  at; they are not pasted into the scene.
- **Today.** Each draft is checked, compiled and drawn in a closed box with no
  network. One that costs clearly more to draw than our heaviest World is
  refused. The desktop changes only when the World is previewed, and Undo takes
  that back ([`maker.mjs`](../../guide/server/maker.mjs)).
- **Today.** He works with the AI you connect: a key for a provider that speaks
  the OpenAI format, your own Anthropic key, or your own Claude Code
  ([`provider.mjs`](../../guide/server/model/provider.mjs)). How good the World
  is depends on that model.
- **Today.** A model that runs on your computer through Ollama, as the ones
  Virgil can fetch do, cannot make a World: it is not given the tools for it
  ([`ollama.mjs`](../../guide/server/model/ollama.mjs),
  [`tools.mjs`](../../guide/server/model/tools.mjs)).
- **Roadmap.** A model on your own computer does it as well
  ([local models](https://tlonix.com/mission.html#rm-local-full)).
- **Today.** The World and its pictures are kept on your computer, and nothing
  in Virgil publishes them. With a model online, your words, your pictures and
  the drawings go to the provider you chose
  ([`maker.mjs`](../../guide/server/maker.mjs),
  [the manual](https://tlonix.com/manual.html)).
- **Roadmap.** You can publish it. That is a step of its own, which you ask for
  and confirm; without it a World stays private
  ([sharing](https://tlonix.com/mission.html#rm-world-share)).

## 6. The gallery

- **Today.** The [Worlds page](https://tlonix.com/worlds.html) shows the Worlds
  we ship. You can step into each, live, and move the hour. It has no button to
  install or remix one, and no Worlds by other people
  ([`worlds.html`](../../site/worlds.html)).
- **Today.** The Worlds we ship come with the desktop, so there you choose one
  without installing it
  ([`config.qml`](../../distro/pkgs/sky/package/contents/ui/config.qml)).
- **Roadmap.** A gallery on tlonix.com where you look at a World, install it or
  remix it ([gallery](https://tlonix.com/mission.html#rm-world-gallery)).
- **Today.** A program checks the form of a World: its files, its size, its
  manifest and what the scene may do. It does not look for copied art, faces,
  text or logos ([`build.mjs`](../../distro/worlds/tools/build.mjs)).
- **Today.** Virgil is told to draw no face that could be known, and nothing in
  the style of a living artist or a brand. That is an instruction to a model, not
  a check ([`world.md`](../../guide/server/model/world.md)).
- **Roadmap.** Before a World is public, checks look for copied art, other
  people's faces, text and logos, and problems with licences, also those of its
  parents. Then a person approves it. Nothing becomes public without that
  ([checks](https://tlonix.com/mission.html#rm-world-checks)).

## 7. Who pays

- **Intent.** Making a World runs on your own key or subscription. Tlonix never
  pays for someone else's generation, unless they pay Tlonix for it.
- **Today.** Virgil on the desktop uses only a model that you or your
  configuration connected. Without one he makes no World. There is no paid
  default ([`provider.mjs`](../../guide/server/model/provider.mjs)).
- **Today.** He counts what a World used and shows it when the World is done
  ([`spent.mjs`](../../guide/server/spent.mjs),
  [`making.tsx`](../../guide/ui/making.tsx)).
- **Roadmap.** If you would rather not bring a model, you can pay Tlonix to run
  one ([services](https://tlonix.com/mission.html#rm-services)).

## 8. The first one

- **Roadmap.** Brutalistmas is the first World to go the whole way described
  here: made with Virgil, remixable, checked, approved by a person and published.
  It does not exist yet
  ([Brutalistmas](https://tlonix.com/mission.html#rm-brutalistmas)).
