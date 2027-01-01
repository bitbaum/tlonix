# Agents

<!-- fleet:rules:begin — generated from bitbaum/fleet templates/agent-rules.md; edit it there, not here -->

## Org rules

Read `bitbaum/fleet` `AGENTS.md`, `SHARED.md` and the registers it names before
inventing a host, a name, a page or a shared behaviour. Do not copy their facts
into this file.

- **Packages first.** If a `@bitbaum/*` package (or `bip-kit`, `limitkit`,
  `threadkit`, `ai-forms`) already does it, use it and fix a defect in the
  package, not in this app. Every chat is `@bitbaum/chatkit`, every search box
  `@bitbaum/searchkit`, every chart `@bitbaum/chartkit`, accounts
  `@bitbaum/accountkit`, model calls `@bitbaum/ai-kit`. Review this product's
  `package-plan.json` before building anything. When a second product needs
  what one product built (a map, a globe, a calculator), extract it into a
  package before writing the second copy.
- **The experience belongs to the package.** Anywhere a person types words
  there is a microphone (`@bitbaum/chatkit`: `Composer`, `DictationField`);
  articles are `@bitbaum/writingkit/react`, comments are chatkit's
  `CommentThread`, header, menu, tab bar and footer are `@bitbaum/sitekit`,
  every walkthrough or tour is `@bitbaum/sitekit/guide`.
  Apps own brand, words and backend, not the behaviour or the layout. If a
  component cannot do what the product needs, extend the package in the same
  session (fleet `AGENTS.md`, "The experience belongs to the package").
- **A gap is a task, not an answer.** Never end the work, or a reply, at "not
  supported" or "not available". When a source cannot be read or a case does
  not fit the model, find another way (another format or publisher, the
  official tool measured, the model extended) and do it. What truly cannot be
  done yet is tracked with its plan, never presented as a limit of the product.
- **Work from the plan, and keep it true** (the owner, 2026-12-26). The plan is
  `docs/prd/<name>/PRD.md` where there is one, else `ROADMAP.md`. Read it
  before you start; with Loki's tools connected, `loki_plan_read` shows it with
  the owner's newest changes. In the same pull request, tick what you finished
  and write in what was decided or added. End a commit message with
  `PRD: <item ID>` where the item has one, or `PRD: none, <why>`. Loki lists
  what was built and is in no plan.
- **We improve as we work.** Every session leaves the system better at the
  next one. When something fails, fix the cause where it lives (package,
  template, check, prompt, these rules) and add the check that would have
  caught it. Before building what a lab already ships (Claude, ChatGPT, Grok,
  Gemini, Cursor), study how theirs works and take the good parts. Write what
  the next agent needs where it will read it, dated (fleet `AGENTS.md`, "We
  improve as we work").
- **We only pay when somebody pays us** (the owner, 2026-12-23). A person's own
  AI key pays for itself: we are the plumbing. A subscriber's models are paid
  out of what they paid, never more. Everybody else gets free models and a
  clear offer to subscribe or bring a key. No spending on free users, tools or
  ads until the owner sets a loss budget in the back office
  (`@bitbaum/adminkit/spend`, `AiMoney`); do not propose any. Never write a
  second set of these limits in an app (fleet `AGENTS.md`, "Money").
- **Every page leads to an action.** What a reader learns, they can act on
  from the same screen: file, pay, apply, compare, ask, contact.
- **One shape per kind.** Things of the same kind look the same and sit in the
  same place (fleet `AGENTS.md`, "One shape per kind").
- **Designed, not generated.** Before building or restyling a screen, follow
  the `bitbaum-design` skill in `@bitbaum/design-tokens` (from 1.8.0:
  `.claude/skills/bitbaum-design` after `pnpm exec design-tokens-skill`, or
  `node_modules/@bitbaum/design-tokens/skills/bitbaum-design/SKILL.md`): one
  art direction, built on the tokens, then screenshotted with its `look.mjs`
  and fixed until it holds up. A visual pull request carries its screenshots.
- **GitHub Actions is CI and deploy** (decided 2026-12-23). Checks and deploys
  run on GitHub Actions. Gitea is an optional mirror.
- **One big PR per deployable unit.** Batch related work. Merge only when
  checks are green and the PR has no hold label. No duplicate CI runs. Open a
  non-draft pull request and leave it. Never merge by hand, through the merge
  API, with `--auto` or with an admin bypass. Never force-push a shared
  branch. Never use `--no-verify`.
- **Open source by default.** Existing public repos stay public. Private data
  (legal case, finances, other people's details, secrets) never goes in a repo.
- **Nothing made up.** A fact on a page or in a doc needs a source that was
  opened; where there is none, the line is removed or softened. A gap is
  filled with sourced data, never with a guess.
- **Bitcoin orange is for Bitcoin and top-of-funnel actions only.**
- **No model identifier** in anything pushed to a repository.
- Before you finish, run `node <fleet>/scripts/ci/docs-truth-audit.mjs --dir .`:
  the same check the sweep runs on every pull request.

<!-- fleet:rules:end -->

Repo-only notes live below this line.

- **The website is `site/`, and it is edited here** (since 2026-12-21; before
  that it was copied in whole from a design repository). It is plain files
  with no build step, its look is decided in `site/style.css`, and Prettier
  skips it: keep its own style. Refine it, do not redesign it. Everything else
  is the app around it. The app claims
  names that may never exist in `site/`: `api/`, `ask/`, `signup/`, `_next/`,
  `account/`, `me`, `manage`, `sign-in` (`scripts/stage.mjs` fails the build if one
  does).
- **A log entry is a file of its own**: `site/log/<day>-<id>.json`, in all nine
  languages (`scripts/lib/log.mjs` says how, and refuses one that is not
  whole). The log's pages and its feed are made of them; never write an entry
  into `log.html` or `log.xml`.
- **The site's other languages are made, never written by hand.** The English
  pages in `site/` are the source. `python3 -I scripts/site/i18n.py` reads
  them into `site/i18n/en.json`; a language is `site/i18n/<code>.json`, and
  `--build` writes its pages (`site/<code>/`) and its words for the scripts.
  After changing any English text: run it, translate what is new in every
  language (rules and word lists: `scripts/site/translating.md`), `--build`, then `--check` (`pnpm run check:i18n`, part of
  `verify`), which fails on a text some language lacks. The no-script menu on
  every page is written by `scripts/site/noscript-nav.py` from the menu in
  `site/js/common.js`.
- **A work joins the Library through two scripts, not by hand.** Put the works
  in a list (`scripts/site/library-add.py` says how), each fact read first at
  its publisher or at one of the records the page's "How?" names, and the day
  it was read: a work whose facts could not be seen there stays off the page.
  `python3 -I scripts/site/library-add.py works.json` writes every entry in
  the page's form onto its shelf, recounts the shelves, names a work on the
  other shelves it belongs to, and renews the page's total and the days on
  which it says its entries were checked (`--check` only checks, as
  `lib/library-page.test.ts` does). After `i18n.py`,
  `python3 -I scripts/site/library-sync.py` writes in each language what
  follows from the page's own conventions, in the words that shelf already
  uses, and lists what is left for a translator. Show the translator the lines
  that shelf already has: the languages were translated in batches that chose
  different forms (page numbers are « pp. » on one French shelf and « p. » on
  the next), and a new line follows its own shelf, not the page's majority.
- **The Frontier page lists what a program found, and says so.**
  `/api/frontier` (`lib/frontier.ts`) asks arXiv and OpenAlex through
  `@bitbaum/sciencekit` every six hours, about the topics in
  `scripts/lib/research-topics.mjs` (the Library's weekly watch reads the same
  file); `site/data/frontier.json` is the list a release starts with
  (`node scripts/frontier-seed.mjs` renews it). No model writes a word of it,
  and a visitor's browser asks only this site.
- **The facts that drifted live in `site/data/claims.json`**: the licence, the
  versions, the number of Worlds and languages, and every roadmap item with its
  state. `pnpm run check:claims` (in `verify`; it is `bip-claims check` from
  `@bitbaum/bip-kit`, the check every product shares) fails when a page says
  otherwise, or when a "planned"/"idea" label has no link to a roadmap item
  (`mission.html#rm-…`) and no listed reason (`data-why`).
  The same check holds a label to exactly its item's state, a page to the two
  versions (`facts.versions`) and the roadmap on the mission page to this
  list, item for item and word for word (`roadmapPage`).
  `scripts/claims.test.ts` runs the same check, shows that the list's patterns
  bite on the real pages, and adds what only this site has: the words of a
  roadmap label, the count of labels, the two tables of labels, `ROADMAP.md`.
  A gap in the shared check is fixed in bip-kit, not here. Change the fact
  there and on the page in one commit. A measured figure (how much
  processor, how many right, how many seconds) goes on a page only when it is
  in that file's `numbers`, with where it was measured and the day; the five
  status labels are listed there too. Never "forever" or "always" about
  price or licence: say what is true today and what is planned.
- **The site is served as files.** `scripts/stage.mjs` copies `site/` into the
  generated `public/`; Next's file server serves it (byte ranges, ETag,
  Content-Length), `next.config.ts` adds the clean addresses, the security
  headers (`lib/security.ts`) and the caching. Those promises are tested
  against the built server by `scripts/smoke.mjs`, the last step of `verify`.
  Do not move the site behind a route handler: Next strips Content-Length
  from handler responses and the music stops seeking.
  `proxy.ts` adds the two answers Next's file server turns into a 500: 405 for
  a method other than GET and HEAD, 416 for a byte range past a file's end.
- Run: `pnpm install`, `pnpm dev`. Done means `pnpm run verify` is green; CI
  runs it verbatim, plus `pnpm run test:integration` against a real Postgres.
- **Every page fits every screen.** `scripts/any-screen.mjs`
  (`pnpm run check:screens`) opens every page of the site and every screen of
  the app from 280 to 3440 pixels wide, with the portal off and on, and fails
  when something sticks out, is cut or is squashed; on the app's own screens
  also when text is under 12px or a finger misses a button. A new `page.tsx`
  must be in its list. Without a build:
  `node scripts/any-screen.mjs --origin URL ROUTE ...`.
- **Privacy is the product.** The personal data is the `signups` table and,
  with the portal on, the account tables (`lib/db/schema.ts`), every one of
  which hangs off `users.id` with `ON DELETE CASCADE`: no IP address, no user
  agent, ever (accountkit keeps none on a session). Rate limits key on
  a salted hash that lives in memory only (`lib/visitor.ts`). Nothing logs an
  address, a token, a question or an answer: operational lines use
  `console.info`/`console.error` and ESLint refuses `console.log`. Questions
  to the guide are not stored. A change to any of this changes
  `docs/privacy.md` in the same pull request.
- **What a World is stands in `docs/worlds/SPEC.md`**, each line marked Today
  (with its proof) or Roadmap (with its `rm-…` item). Building one of them
  changes its line in the same pull request. The manifest's fields are
  `docs/worlds/manifest.schema.json`. `scripts/world-spec.test.ts` and
  `scripts/world-manifests.test.ts` hold both.
- **The guide says only what the pages say.** Its knowledge is the index
  built from `site/*.html` and `docs/*.md` (`scripts/build-index.mjs`); its
  rules are in `lib/ask/prompt.ts`. Never add product facts to the prompt:
  put them on a page.
- **A question costs nothing.** Model calls go through `@bitbaum/ai-kit`'s
  free chain (`lib/ai.ts`); never opt this app into paid providers. The caps
  are in `lib/limits.ts`. Past them the guide rests and links the pages.
- Every route's logic lives in `lib/routes/` and takes its dependencies as an
  argument, so its test runs without a database, a model or a mail account.
  The files under `app/api/` only wire the real ones in.
- Schema changes: edit `lib/db/schema.ts`, `pnpm run db:generate`, review the
  SQL in the pull request. The box applies new files in `drizzle/` forward
  only, before the build, and refuses destructive statements.
- **The portal is `@bitbaum/accountkit`** with `passwords: false`
  (`lib/auth.ts`, `lib/portal.ts`, README "The portal"). It is off unless the
  box sets `TLONIX_PORTAL=on` and it fails closed: every portal address
  answers 404 until the switch, `BETTER_AUTH_SECRET`, the database and mail
  are all there. A sign-in, menu or account-screen defect is fixed in
  accountkit, not here. Sign-in providers are allow-listed in `authEnv()`;
  never let the shared environment add one.
- The chat is `@bitbaum/chatkit` (`components/ask-panel.tsx`). A missing
  behaviour goes into chatkit, not into this repository. Never pass
  `attach={false}` or `voice={false}`.
- Colours, type and radii for the app's own pages are in `app/globals.css`
  only, under the same names as `site/style.css`.
- Public words: the project is run by Cato. No company name, no legal name.
- **The distribution is `distro/` and the flake at the root.** It is Nix, not
  part of the app: Prettier and ESLint skip it, and `pnpm run verify` does
  not build it. Its verdict is `.github/workflows/distro.yml` (evaluation for
  both systems, the small checks, and two tests that boot a virtual machine),
  which runs only when `distro/`, `flake.nix`, `flake.lock` or the workflow
  change. A claim in `distro/README.md` or `docs/install.md` needs a command
  that one of those checks runs; a command printed there must be one a check
  types. Nothing personal goes in: no user, no machine name, no place.
- **`distro/worlds/` is a copy, never edited here.** The Worlds, the sky's
  shader and the molecules are written in the website's repository and
  copied by `distro/worlds/sync.sh <its worlds folder>`, which also writes
  the wallpaper's `molecules.js`. Change a World where it is written, sync,
  and let the `worlds` and `preview` checks judge.
- **One push, one run.** `.github/workflows/checks.yml` calls every check;
  never give another workflow a `pull_request` or `push` trigger (above 500
  runs a day the whole organisation's Actions go off). Collect the work,
  commit locally, push once. Keep the pull request a draft while it changes:
  a draft gets the checks of a few minutes. `gh pr ready` starts the virtual
  machines; merge only when the job `complete` is green, never on a draft's
  run. Merge with main taken in, and main does not repeat the long parts.
  To run the machines on a draft:
  `gh workflow run checks.yml --ref BRANCH -f what=distro`.
- This repository's pull requests are checked by GitHub Actions and merged
  once green; it has no forge mirror. GitHub's own auto-merge does it (the
  owner's yes, 2026-12-26; this repository's exception to the rule above on
  `--auto`): open the pull request when it is finished, then
  `gh pr merge NUMBER --auto --merge` once. It lands by itself when `complete`
  is green. No sweep and no timer. To hold one back: keep it a draft, or
  `gh pr merge NUMBER --disable-auto`.
- **The branch `carried` belongs to a robot.** The newest Claude Code, Claude and
  Grok Bot come without a pull request: `.github/workflows/claude-code.yml` hands
  them in there, and once `complete` is green on that commit, main takes it
  (`scripts/ci/carried.sh`).
