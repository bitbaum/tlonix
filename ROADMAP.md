# Roadmap

From one laptop to the horizon. Each chapter starts only when the one before it works on a real machine. Every status is marked; when a page claims more than is true, we correct it.

This is the roadmap of the mission page (`site/mission.html`), in the form Loki reads for its public map of projects. The items and their states are those of `site/data/claims.json`, and `scripts/claims.test.ts` fails when this file says otherwise: change all three in one commit. A ticked item works today. An open item carries its state: preview, planned or idea.

## Now

### One reference laptop that is already the system.

The flake with Home Manager, the desktop AI apps from vendor packages checked by hand, Tlonix Sky with the sun, the weather, the moon's phase, stars, constellations, the Milky Way and molecules, colour schemes switched by the sun, and the documentation.

- [x] Flake, apps, the living sky, the docs
- [x] Fourteen painted Worlds, a different one each day
- [x] The World picker

## Next

### From a laptop to a distribution.

Split the configuration into a shared distribution module and a personal host file: done in version 0.1 of the module, which anyone on NixOS can install. (The installer image has its own number, 0.3.0-preview.) Build an installer image from the flake. Then the real test: install on a third computer, restore, and compare the two systems package by package.

- [x] Shared module + host file (version 0.1)
- [ ] Installer ISO from the flake (preview)
- [ ] Reincarnation test on a third machine (planned)
- [x] Encrypted backup of your files to a drive you plug in
- [ ] Encrypted secrets, snapshots, backup over the network (planned)
- [ ] A trademark check for the name (planned)

## Later

### The guide, for everyone.

The window, with voice and a hotkey, is here: Virgil, for settings, moods and apps. The safe loop is wired end to end as well, for any change he proposes with a model you chose: the difference shown, a test build, the risk named, the system's own password dialog, switch, undo. Next, the proactive layer: the first-boot guide, the offers, the teaching.

- [x] Window, voice, hotkey
- [x] The safe change loop, for apps and the time zone
- [x] The safe change loop, for any other change with a model you chose: up to four files, never secrets
- [ ] Proactive layer, first-boot guide (planned)
- [x] A local model, your own key, your own Claude Code
- [x] Other providers' keys
- [ ] A policy that pre-approves small changes; returning by itself after a failed switch (planned)
- [ ] Changing a World by saying it (planned)
- [ ] Sharing what you make (planned)
- [ ] A World as one package, with its music, parent and credits (planned)
- [ ] Remixing any World, with everyone it comes from named (planned)
- [ ] Your choice of World in the system's description, so going back covers it too (planned)
- [ ] Checks before a World is public: copied art, faces, text, logos, licences; then a person approves (planned)
- [ ] A gallery of Worlds on this site: look, install, remix (planned)
- [ ] Brutalistmas, the first World made and published this way (planned)
- [ ] Local open-weight models doing everything hosted ones do (planned)
- [ ] Measured numbers: idle processor, memory, start-up time, published with method and date (planned)
- [ ] Rebuilding a sample of the binary cache to compare (planned)
- [ ] A test that captures the system's actual network traffic (planned)

### A download, services, profiles, machines.

The site and the download go live. Then the paid services, starting with inference and encrypted backup. Profiles for robotics with ROS 2, a Bitcoin node and wallet, and builders. And machines from evig with the system preinstalled.

- [x] Website and version 0.1 live, on NixOS
- [ ] A download for an empty computer: the installer image (preview)
- [ ] Inference and encrypted backup (planned)
- [ ] Robotics, Bitcoin and builder profiles (planned)
- [ ] evig hardware, preinstalled (planned)

### Robots, compute, and a system that improves itself.

The flake that describes a laptop can describe a server or a robot, so one system runs on all three. Machines lend each other power and check each other's results: your own first, then the Orbis. Bitcoin, IPFS and zero-knowledge proofs come in where each solves a concrete problem, and not before.

And the system improves itself through its guide. Every improvement is a diff, a test build and a generation, so each step can be undone. We call that reversible self-configuration; the intelligence doing it is not modified by it.

- [ ] The same system on laptops, servers, robots (planned)
- [ ] Distributed compute across your machines (planned)
- [ ] Bitcoin, IPFS, zero-knowledge proofs (idea)
- [ ] Several identities, never linked unless you ask (idea)
- [ ] A home node, a robot base, a piece of the stack below (idea)
- [ ] A system that configures itself, reversibly (idea)
- [ ] The Orbis: verified computation paid per job (idea)
- [ ] Shared, reviewed improvements between guides (idea)
- [ ] Worlds for one date or one event (idea)
- [ ] New Worlds in your taste, learned with consent (idea)
