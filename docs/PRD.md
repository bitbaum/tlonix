# Tlonix: product plan

created_date: 2026-12-23
last_modified_date: 2026-12-23
last_modified_summary: The becomes test lets Virgil use the unsigned paths already in the machine store, so a time-zone build does not try to rebuild the world.

This is the plan for Tlonix as it stands on 23 December 2026. Status is
honest: **done** means a check in this repository runs it; **partial** means
some of it works and the rest is named; **open** means it is not done.
Weight is how much of the tree a change touches, not a calendar estimate.

The two-laptop Loki/Orbis pilot is parked and is not near-term work.

## Done

| Item                                                 | Status  | Why it matters                                                                                                                                                                                                                                                                                               | Weight                                         |
| ---------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| NixOS module, sky wallpaper, look, template          | done    | A NixOS machine becomes Tlonix with three commands. Distro CI evaluates both systems and boots virtual machines.                                                                                                                                                                                             | already shipped                                |
| Preview ISO, live and install in virtual machines    | done    | An empty disk can be installed with no network. Image CI builds, starts and installs the image.                                                                                                                                                                                                              | already shipped                                |
| Eleven Worlds, same list on the site and the desktop | done    | The catalogue reads the Worlds registry, and Guide CI runs when Worlds or the distro change.                                                                                                                                                                                                                 | small, this change                             |
| Virgil: 58 settings, 45 moods, Keep/Undo, Meta+Space | done    | Everyday changes need no model. Guide tests and the `desktop` / `becomes` machines run them.                                                                                                                                                                                                                 | already shipped                                |
| Region, power, displays                              | done    | Catalogue groups and `guide/test/region-power-displays.test.mjs`.                                                                                                                                                                                                                                            | already shipped                                |
| Voice on the machine, including other languages      | done    | whisper.cpp; `tlonix.guide.voice.language`. Another change is improving how speech is chosen; this plan does not redo that.                                                                                                                                                                                  | already shipped                                |
| Local model path with no cloud account               | done    | `tlonix.ai.local.enable`; auto prefers Ollama. Tests drive Ollama's protocol with a stand-in and no cloud keys.                                                                                                                                                                                              | already shipped, tests added here              |
| OpenAI-compatible and Anthropic-shaped APIs          | partial | Protocol tests use stand-ins. A real vendor key has not been tried in this repository.                                                                                                                                                                                                                       | small to try for real, on a machine with a key |
| System change: build, password, switch               | partial | Unit tests cover the staged switch. The `becomes` machine locks the flake to the copies already in its store, builds a time-zone change, checks nothing switched, then approves and types the password. That machine run is CI's; this cloud environment has no KVM.                                         | medium, this change                            |
| Kept desktop settings in the flake                   | partial | Template installs write `/etc/nixos/home/settings.json`. Keep/Undo still work. Home Manager already kept settings in the flake. A machine installed before this change still has `~/.config/tlonix/settings.json` until the next switch makes the flake file writable and Virgil copies the old file across. | medium, this change                            |
| MIT licence                                          | done    | `LICENSE` is MIT. Site and docs now say so.                                                                                                                                                                                                                                                                  | small, this change                             |
| Honest site and docs                                 | done    | Eleven Worlds, VM-only hardware checks, `/etc/nixos` paths, a flake-check command that exists.                                                                                                                                                                                                               | small, this change                             |
| Website, sign-up, ask panel, portal                  | done    | Live site reports its commit at `/api/health`.                                                                                                                                                                                                                                                               | already shipped                                |

## Left

| Item                                                         | Status      | Why                                                                                                      | Weight                               |
| ------------------------------------------------------------ | ----------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Real-laptop ISO testing                                      | open, for G | The image has been started and installed in virtual machines only. A cloud agent cannot boot G's laptop. | G's machine, one afternoon of trying |
| Back up G's laptop `~/nixos-config`                          | open, for G | That tree is not in this repository and is not reachable from the cloud.                                 | G's machine                          |
| Real vendor keys (Anthropic, OpenAI, Groq, Gemini, DeepSeek) | open        | Tests use stand-ins. Claiming a vendor works needs a key and a run.                                      | small, needs a key                   |
| Real Ollama in CI                                            | open        | CI has no GPU and the model is about a gigabyte. The protocol is tested; a real pull is a laptop check.  | medium                               |
| Password dialog typed by a person on a real desktop          | partial     | The VM test types the password into Plasma's agent. A real laptop is still untried.                      | covered with the laptop ISO item     |
| Settings file on machines installed before this change       | partial     | Fallback and copy-across are in Virgil. Not yet watched on an already-installed laptop.                  | small, with the laptop check         |
| Secure Boot / lanzaboote                                     | open        | Image and installed system are unsigned.                                                                 | medium                               |
| Installer window clicked through to the end                  | open        | The install test runs the job with answers given directly.                                               | medium                               |
| Rebuild of an image-installed machine                        | open        | Test machines have no network; a later `nixos-rebuild` asks GitHub for Tlonix.                           | medium                               |
| Graphics-card cost of the sky                                | open        | Measured on one integrated GPU; processor-only cost is known.                                            | small, needs a card                  |
| Guide under its own user id                                  | open        | Today Virgil runs as the person.                                                                         | medium                               |
| Pre-approve small reversible changes                         | open        | Every system change asks.                                                                                | medium                               |
| Return by itself after a failed switch                       | open        | Rollback is a command or the boot menu.                                                                  | medium                               |
| Memory of the person, with consent                           | open        | Conversations stay on the machine; there is no consented long-term memory.                               | medium                               |
| His own spoken voice; teaches, offers, leads                 | open        | He hears speech; he does not speak. Offers exist as one quiet line.                                      | medium                               |
| Loki / Orbis two-laptop pilot                                | parked      | G parked this. Not near-term.                                                                            | parked                               |
| PRD kept current                                             | open        | This file is the first one. Update it when status changes.                                               | small                                |

## How to read a claim

A sentence on the site or in `docs/install.md` needs a command a check
runs. If a check has not run it, the sentence says so.
