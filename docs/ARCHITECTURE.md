<!-- doc:layer state -->

# Star Swarm — architecture

This document describes the code as it actually stands in this repository. It is
for someone who wants to run the game, see it moving, and understand the shape of
what has been built — not a contributor's guide. Where the design plan
([`docs/DESIGN.md`](DESIGN.md)) and the code disagree, this document follows the
code, and [§5](#5-what-is-not-here-yet) says where they diverge.

> **This is the one document here that makes claims about what exists**, so it is
> the one under test. `tests/unit/docs-accuracy.test.ts` checks every path it
> names, every link and heading it points at, every command it tells you to run,
> the Node range it quotes, every count it states, and — in [§5](#5-what-is-not-here-yet) —
> that everything it calls absent really is. A change that falsifies one of those
> fails its own pull request. `AGENTS.md` has the marker vocabulary; what is not
> checked is prose about _why_, which no test can reach.
>
> Intent lives in [`docs/DESIGN.md`](DESIGN.md), what is next in
> [`docs/ROADMAP.md`](ROADMAP.md), and the unpromised in
> [`docs/IDEAS.md`](IDEAS.md). None of those describes this tree.

---

## 1. What this is

Two things at once, and the second is the reason for most of the structure.

**A 1981-arcade formation shooter.** A 224×288 portrait playfield, a fighter on a
rail along the bottom, forty aliens that fly in as five scripted entry waves,
take formation, breathe in and out, and then peel off in dives to bomb you. It
runs at a fixed 60 Hz, sounds like a cabinet, and is meant to feel right to
someone who played the original.
<!-- check:count classic.formation.slots 40 classic.entryWaves 5 -->

**A content platform that happens to ship that game first.** Almost nothing about
Star Swarm is written into the program. The aliens, their sprites, their sounds,
their flight paths, the formation's geometry, the stage list, the score values,
the difficulty tables, the movement cadence and the playfield itself are JSON
documents under [`packs/classic/`](../packs/classic/). The code that runs them
holds no numbers of its own. A second game in the same arcade lineage is another
directory under `packs/`, not a fork.

**And the build offers more than one game, chosen at start-up.** A **variant** is
one game on the platform, declared as a document under
[`variants/`](../variants/): a display name, the packs it layers, and the
difficulty presets a player may pick from. Star Swarm is `variants/classic.json`
and is the first entry in that list rather than a case the others work around.
Six variants ship: the arcade game, a demonstration overlay, the forged Deep Sea
game ([§4.6](#46-the-forge)), Spore Storm, the game that switches on four of the
new abilities, Mirage, which switches on the other two, and Convoy, a game from
the second lineage that layers over nothing
([§4.4](#44-where-a-second-game-plugs-in)).
<!-- check:count variants.count 6 variants.demonstrations 1 -->

**And variations other players made sit on a shelf beside them.** A shelf entry
is a variant document like any of those, kept in [`shelf/`](../shelf/) rather than
`variants/`, credited to whoever made it, listed on the game list after the games
the build ships and on a page of its own, and judged by the same gate before it is
published — curated through pull requests, with [`CONTRIBUTING.md`](../CONTRIBUTING.md)
as the way in ([§6](#the-shelf-other-players-variations)).

That split is the whole architecture, and it is enforced rather than trusted —
see [§3](#3-the-layers).

The game is playable now, and Milestone 2 is complete: entry waves, formation
motion, slot homing, dive attacks, enemy fire, the difficulty ramp, the transform
attack, scoring, lives, attract mode, game over, the hit-ratio results card and
the high-score table are all in; all thirteen of the arcade's entry scripts,
each difficulty rank's own sequence of them and eight challenge stages are
authored as pack data; and the capture mechanic — tractor beam,
captured fighter, rogue, rescue and dual fighter — is in. A bomb, a tractor beam
and flying into an enemy all take a fighter, which is every way the arcade has of
doing it. Milestone 3 is complete: the variant concept, the start-up selector and
the player-settings menu are in ([§4.5](#45-variants-the-games-this-build-offers)
and [§6](#6-settings-and-the-difficulty-preset)), the validator flies every
stage it passes ([§4.7](#47-the-playability-pass)), and the ability registry is
in, with six abilities a pack's aliens switch on beside the capture beam and two
shipped games that switch on all six between them
([§4.4](#44-where-a-second-game-plugs-in)).
[§5](#5-what-is-not-here-yet) is what is left.
<!-- check:count classic.stages.normal 13 classic.sequence.normal 17 classic.stages.challenge 8 -->

---

## 2. Running it

You need Node — see the versions below — and nothing else.

```sh
npm install
npm run dev            # star-swarm running at http://127.0.0.1:8795/
```

Then press **Enter** (or **1**) to start a game, **←/→** or **A/D** to move, and
**Space** or **Z** to fire. Fire is an auto-repeat button, as it is on the
cabinet: hold it down, and a shot leaves whenever the two-shot cap frees a slot.
**Esc** (or **M**) goes back from attract to the game list, whose last row,
`SETTINGS`, opens the settings menu. **P** pauses a game
and **X** leaves one, after asking. The game boots into the start-up selector —
more than one game ships — and then into _attract mode_, so nothing responds to the
arrows until you have pressed start.

Every card that waits on a keypress is worked one way, and says so on itself in
the same words: **↑/↓** (or **W/S**) move between rows, **←/→** change the row
under the cursor, **Enter** takes what is highlighted and **Esc** goes back. Fire
takes, too. A card with one line of choices — the game list, the exit card's two
words, an initial being entered — answers every direction. Taking a game on the
selector lands on that game's attract screen, and **Enter** there plays it.
**Esc** is back on every screen, and the game list is the top: from attract it
climbs to the list, and on the list it does nothing. [§6](#working-a-card) has the
scheme and why.

### Supported Node versions

`package.json` declares `"node": "^22.13.0 || >=24.0.0"`. The floor is set by the
toolchain rather than by the game: Vitest 5 needs 22.12 or newer and ESLint 10
needs 22.13 on the 22 LTS line. CI runs Node 24; this was last verified end to
end on Node 25.9.0, where the whole check suite below passes.

### The commands

| Command                  | What it does                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `npm run dev`            | Vite dev server, with the `/lab` route (see [§4.3](#43-lab)); `-- --status` reports every project's servers    |
| `npm run build`          | Typecheck, then build to `dist/`                                                                               |
| `npm run preview`        | Serve the built bundle on a free port of the block                                                             |
| `npm run lint`           | ESLint and Prettier                                                                                            |
| `npm run typecheck`      | `tsc --noEmit`                                                                                                 |
| `npm test`               | Vitest: the `unit` and `sim` suites, both headless                                                             |
| `npm run test:e2e`       | Playwright against the dev server                                                                              |
| `npm run validate-packs` | Schema-, reference- and playability-check `packs/`, `variants/` and `shelf/`                                   |
| `npm run sprite-sheet`   | Render a pack's art to `docs/media/classic-sprite-sheet.png`                                                   |
| `npm run capture`        | Render a replay to a GIF or MP4 through the real game (see [§4.3](#43-lab))                                    |
| `npm run record`         | Record a live run's inputs to a replay log (see [§4.3](#43-lab))                                               |
| `npm run derive`         | Derive a stage from a committed clip, with a model in the loop (see [§4.8](#48-deriving-a-stage-from-footage)) |
| `npm run derive:score`   | Score a derived stage against the true one (see [§4.8](#48-deriving-a-stage-from-footage))                     |

CI runs lint, typecheck, both test suites, pack validation, the build and the
Playwright smoke test on every push and pull request.

> **Two dev servers at once.** The dev server's port is shared between
> checkouts, and so is its record: `npm run dev` in a second checkout stops the
> first checkout's dev server and takes its port, because
> `~/.config/star-swarm/server.json` belongs to the user, not to a checkout.
> `playwright.config.ts` reuses an existing server outside CI, so a second
> worktree's Playwright run will silently test the first one's build. Set
> `STAR_SWARM_PORT` — a port of 8790-8799, which the config insists on — to give
> a checkout its own.

### Local ports: one block, one copy

The captain's projects share a Mac by an agreement the README states in full
([Local ports](../README.md#local-ports)): a block of ports each, `127.0.0.1`
only, one copy of each project at a time, a shared registry, and `GET /whoami`
on every server. This project's block is 8790-8799 and its name is `star-swarm`.

Three files hold it. `scripts/localhost.ts` is the agreement — the one
`STAR_SWARM` value naming the project, its block, its default and its
repository, and every operation on them: choosing a port, the registry,
`server.json`, `/whoami`, replacing an older copy and `--status`.
`scripts/dev-server.ts` is the command `npm run dev`, `npm run dev -- --status`
and `npm run preview` run. And `localIdentity` in `vite.config.ts` is the half
every Vite server here runs, whoever started it: it mounts `/whoami`, and stamps
each page the dev server sends with the port in its title, a favicon and the
label. Vite binds; nothing here reimplements a server. The config sets
`127.0.0.1`, port 8795 and `strictPort`, and the command hands Vite one port of
the block at a time with `strictPort` on — without it Vite walks upwards from a
busy port and out of the block.

| Server           | Started by         | Port                                          | Stops an older copy | Pages stamped |
| ---------------- | ------------------ | --------------------------------------------- | ------------------- | ------------- |
| The dev server   | `npm run dev`      | 8795, else the next free port of the block    | yes                 | yes           |
| The preview      | `npm run preview`  | the first free port, the default last         | no                  | no — `dist/`  |
| The record page  | `npm run record`   | the first free port, the default last         | no                  | yes           |
| The capture page | `npm run capture`  | the first free port, the default last         | no                  | yes           |
| Playwright's     | `npm run test:e2e` | `STAR_SWARM_PORT`, or 8795; that port or none | no                  | yes           |

Every one of them answers `/whoami`. Only `npm run dev` replaces anything, and
Playwright runs plain `vite` rather than `npm run dev` for exactly that reason. A
port counts as busy if anything answers on `127.0.0.1` or `::1`, not only if it
cannot be bound: macOS lets a process bind `127.0.0.1` beside another's wildcard
socket on the same port. A full block starts nothing, and the message names each
port's holder as `lsof` and `/whoami` see it.

**The kill path is `retireOlderCopy`, and it signals a process only when four
things agree:** `server.json` names it, it is still running, the recorded port is
inside the block, and `/whoami` on that port answers `star-swarm` _and that pid_.
Anything else — a pid that has exited, a pid since reused by an unrelated
process, a port outside the block, a server answering as another project, a
server not answering at all, another `star-swarm` server on the recorded port —
leaves everything as it was, and the new copy simply takes another port. A copy
that does pass is sent `SIGTERM`, sent `SIGKILL` only if it is still running 3
seconds later, and its port is waited for before it is taken. A copy shutting
down removes `server.json` before it releases its port, and only while the file
still names it, so it can never delete its replacement's record.

<!-- check:count localhost.graceSeconds 3 -->

The startup line, `star-swarm running at http://127.0.0.1:<port>/`, replaces
Vite's own banner; Vite's keys still work — `r` restarts, `q` quits — and a
restart keeps the port.

**The page stamp is development-only, and the build is what proves it.** The
stamp is a `transformIndexHtml` hook in a plugin declaring `apply: 'serve'`, so it
does not exist while `vite build` runs: the published `index.html` is the
document in the repository, titled `Star Swarm` with no port, no label and no
favicon. `tests/unit/lab-dev-only.test.ts` runs the real build and checks exactly
that, and that no shipped file carries `/whoami`, the label or a module of the
agreement. `tests/unit/localhost.test.ts` holds the three rules the agreement
asked to be tested — never a port outside the block, never another project's
server, always its own older copy — with real sockets and real processes,
including two runs of the real `npm run dev`, each with a throwaway `HOME` so
the machine's `~/.config` is never read or written.

### Which build am I playing?

Every screen carries it, and **no part of it is written down by hand**: the short
commit the build was made from, a `+` if the working tree was modified, `DEV` if a
dev server made it rather than `npm run build`, and the date. `scripts/build-identity.ts`
derives all four from git and the clock, and the plugin in `vite.config.ts` puts
that one serialisation in two places — into the bundle, and into a static
`build.json` beside `index.html`.

It is two dim rows in the **top HUD band**, hard right of the arcade's own score
labels, and one spelled-out line under the attract screen's prompt. Nothing is
drawn over the playfield, and the corner rows fit the gaps the score leaves
exactly (`src/ui/build-stamp.ts` has the arithmetic).

![The attract screen, with the build date and commit in the top-right corner and spelled out under the prompt](media/build-stamp.png)

**A running page notices when a newer build is being served.** It fetches
`build.json` every 60 seconds of simulation time, and when what is served is not
what it is running it blinks an amber notice in place of the commit and on the
attract line.
<!-- check:count build.pollSeconds 60 -->

![The same screen with a newer build published: NEW BUILD in the corner, NEW BUILD - REFRESH under the prompt](media/build-update-notice.png)

The notice is text and nothing else. It never pauses the game, never takes a key,
and never moves anything already on screen — the rows it blinks in are rows it
already owned. A fetch that fails, or a host with no `build.json` to serve,
changes nothing at all: `src/ui/build-info.ts` swallows it, counts a miss, and a
detection already made is not retracted by going offline. Refreshing **does** lose
the run in progress; the high-score tables survive a reload, a game does not,
which is why nothing here ever refreshes for you.

### Refresh, or restart?

Measured against the dev server rather than assumed — a page was open throughout
and each row is what it actually did:

| You changed                    | The dev server                                     | You do                                    |
| ------------------------------ | -------------------------------------------------- | ----------------------------------------- |
| anything under `src/`          | serves the new module and reloads the page for you | nothing                                   |
| a JSON document under `packs/` | the same — a pack edit reloads the page too        | nothing                                   |
| `index.html`                   | the same                                           | nothing                                   |
| `vite.config.ts`               | restarts itself, and the page reloads              | nothing                                   |
| a dependency in `package.json` | ignores it completely                              | `npm install`, then restart `npm run dev` |

So in day-to-day work there is nothing to press: the dev server reloads the page
itself, for game code and for pack data alike. Two things do not follow that rule:

- **The stamp is the moment `npm run dev` started**, not the moment you last
  edited a file, because the identity is derived when Vite reads its config.
  Restarting the dev server re-stamps it; so does touching `vite.config.ts`,
  which restarts the server anyway.
- **A new dependency needs both halves.** A running dev server goes on failing to
  resolve a package after `npm install` has put it in `node_modules`; only a
  restart picks it up.

For a **hosted** build there is no dev server and no reload: publishing is
`npm run build` and then serving `dist/`, which already contains `build.json`
alongside `index.html`. An open tab polls that file every minute of simulation
time and says so when it changes; nothing else has to be pushed to it. Two things
the host has to get right — `build.json` must sit beside `index.html`, because the
page asks for it relative to its own document so that a deployment under a subpath
works, and a host that caches must stop doing so when a new build is published,
because the poll cannot make it.

That host is GitHub Pages, and the publisher is the workflow that already runs
the checks. [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) packages the
`dist/` its own build step produced, and a second job deploys that package — so
**every push to `main` that passes lint, typecheck, both test suites, pack
validation and the smoke test publishes, and a push that fails any of them does
not.** Pull requests never reach the deploy job at all. There is no release build
and nothing to run by hand: what reaches the site is the bundle the suite just
passed against, because it is the same bundle.

Both host requirements above are met, and neither is met by a setting:

- **Beside `index.html`** — `dist/` is published whole, and `build.json` is
  already in it. A project Pages site is served from a repository subpath, which
  is why `vite.config.ts` sets `base: './'`: every asset reference and the
  identity poll alike are relative to the document, so the same bundle works at a
  domain root and under `/star-swarm/` without being rebuilt for either.
- **Fresh because publishing makes it fresh, not because the request asks.**
  `src/ui/build-info.ts` fetches with `cache: 'no-store'` and a `?t=` stamp that
  differs on every poll. On an ordinary static host that is what does it, and it
  is why the dev server and the Playwright run see every change at once. **On
  GitHub Pages neither buys anything**: Pages serves every file through Fastly
  with `cache-control: max-age=600`, will not let you set a header on one file,
  and its edge keys on the path alone, so a request carrying a unique `?t=` comes
  back `x-cache: HIT` with the same `age` as a plain one, and
  `Cache-Control: no-cache`, `no-store` and `Pragma: no-cache` are ignored the
  same way. The 600 seconds is a real lifetime — left alone, `age` climbs to 592
  and resets at the instant `expires` names. **What keeps the poll honest here is
  the deployment: publishing discards the edge copy.** Measured across a real
  deploy, the edge served the old build at `age` 299 — half its lifetime still to
  run — and six seconds later served the new one at `age` 0, `x-cache: MISS`, in
  the same sample that the origin changed. An expiry would have come at 600; this
  was a purge.

So the update path for a hosted build is the merge, and nothing else: a merge to
`main` rebuilds, republishes, and a tab that was already open says **NEW BUILD**
within a minute of simulation time. The minute is the poll's own interval and
nothing else waits behind it — the edge is already serving the new build by the
time the next poll goes out, because the deployment purged it. The ten-minute
lifetime above is what the edge does when nothing is published; it does not stand
between a merge and a player, and it is worth knowing only so that nobody
mistakes it for a bound on the notice. Refreshing is still the player's to press —
it costs the run in progress, which is why nothing refreshes for them.

Where the site is depends on how the repository has Pages configured, so this
document does not write the address down: the deploy job publishes its URL as the
`github-pages` environment's, which is on the workflow run and under the
repository's **Environments**. A hand-copied address here is the same
hand-maintained fact the build stamp exists to avoid.

A build also carries the notices its licences ask a copy to carry: the plugin in
`vite.config.ts` emits the project's `LICENSE` and a third-party notices file
beside `index.html`, both read from their sources by
`scripts/licence-notices.ts` — the repository's own `LICENSE`, and the licence
file each package in `package.json`'s `dependencies` ships in `node_modules`.
`tests/unit/licence-notices.test.ts` builds the bundle and checks both.

### The portfolio hub reads the build; this project only tells it when

The captain's portfolio site, the repository `sgwoods/public`, carries a status
page for this project, and **this project exports nothing to it**. The hub owns
the record and writes it itself: its `render-public-index.yml` workflow fetches the
`build.json` the site is serving, accepts it only if it is a clean `release` build
of a commit that exists, and rewrites the record's commit, commit time, build time
and build label from that. Some of the captain's projects run an exporter, because
what they release is not simply their branch; what this project releases is the
`dist/` of `main`, published with its identity beside it, so the hub can observe it
directly and nothing here writes into the hub's contents.

What the hub cannot do is know when to look. Its workflow runs on a push to its own
repository, when started by hand, and once a day — the hub's
`PROJECT-STATUS-CONTRACT.md` in `sgwoods/public` is the authority on when — so a
merge here could wait up to a day before its status page caught up. The third job in
`.github/workflows/ci.yml`, `notify-hub`, closes that gap: after `deploy` succeeds
it waits until the site's own `build.json` names this run's commit — asking any
earlier would have the hub record the previous build — and then starts the hub's
workflow, which observes, writes and republishes as it always does.

It authenticates with the repository secret `PUBLIC_HUB_DISPATCH_TOKEN`: a
fine-grained personal access token owned by the captain, limited to the one
repository `sgwoods/public`, with one repository permission, **Actions: read and
write** — the narrowest permission GitHub offers that can start a workflow, and
one that cannot read or change the hub's files. Without the secret, as on a fork, the job leaves a warning
naming it and succeeds, because the deployment it follows is already good. With
the secret, a refused request fails `notify-hub` but never `deploy`: an expired
token is how the status page would go stale again without anyone noticing.

### What it looks like

Stage 1 from the first frame: five entry waves flying in on scripted paths, the
formation assembling slot by slot, the sway running out until the whole block is
exactly centred, the breathe taking over — and then the fighter opening up on it.

![The game: entry waves, formation and the fighter shooting](media/arch-gameplay.gif)

The front end around that is one state machine with seventeen phases — the start-up
variant selector, attract, the settings menu, the pack manager, the
stage-sequence editor and the naming, delete, export and import cards it opens, a
game's own options card, playing, paused,
the exit confirmation, the between-stage challenge card, game over, results and
high-score entry. The cabinet boots into the selector when there is more than one game to
choose — the shipped games, the shelf's and the player's variations — and into attract when there is not; **Esc** from attract climbs back to the selector, whose last row opens the settings, or opens the settings directly when there is no selector, and **up** or **down** from attract opens that game's own options ([§6](#a-games-own-options)). Behind the cards the demo is the _real_
simulation, flown in turn by the game's own autoplay personas (§7) — or, for a game
that declares none, replaying a hand-written input log; start begins a game; three fighters
lost ends it into the game-over banner, the hit-ratio results card, and then
either the high-score table or straight back to attract.
<!-- check:count flow.phases 17 -->

![The front end: attract mode, a game, and out to the results card](media/arch-front-end.gif)

`challenge-results` is one of the two phases that return to `playing`: a challenge
stage has ended, the next stage is already on the field, and the world simply stops
being stepped while the card is up. It is a phase rather than a flag precisely so
that "playing" never sometimes means "not stepping the world" — `src/ui/flow.ts`
says so at the top of the file, and the two menu phases are phases for the same
reason: "attract, but not responding to start" is the shape that file exists to
refuse.

### Pause, and the way out

`paused` is the other phase that returns to `playing`, and it is the same
argument a third time: a `paused` boolean beside `phase` would be "playing, but
not stepping the world".

**Pausing is a flow concern and the simulation never hears about it.** Nothing in
`src/sim/` has a notion of being paused; the flow simply stops calling `stepWorld`.
The frame carrying the press is stepped **before** the phase changes, and the
frame carrying the resume is the flow's — the way the start frame in attract is —
so the simulation sees exactly the frames it would have seen had nobody paused. A
resumed run therefore continues **bit for bit**, which `tests/unit/flow.test.ts`
asserts by fingerprinting a paused run against an unpaused run of the very same
frames rather than against a remembered number. A game over raised on the frame
the key was pressed wins: there is nothing left to hold.

**`exit` pauses first and then asks.** Pressing it stops the game on that frame
and raises the confirmation over a world that is no longer moving, so the question
is never answered under fire. Cancelling lands in `paused` — where an ordinary
pause lands — so there is one way to resume and not two. The cursor opens on
`RESUME`, the exit key is also the cancel, and only `fire` or `start` commits —
neither of which opens the card — so no single stray press can end a run. `start`
is there because Return is the key a player reaches for on a yes-or-no card, and
before it committed the card swallowed it without a sign.

**The card says all of that on itself**, in two dim lines under the question:
`L/R MOVE   ENTER CHOOSES`, and then that the exit key cancels and is not the way
out. The first names Enter rather than Space because `start` is bound in every
control scheme and `fire` is Space in only two of the three. The second line is the one the arrangement needs, and it is written as a
negative: the pause card this one opens from says `X EXITS`, which is true of the
pause and false here, so a player who takes that promise at face value presses the
key, lands back on the pause card reading `X EXITS` again, and has seen nothing
happen twice. `src/ui/pause.ts` builds the lines under the choice row as a list
and `drawExitConfirm` draws exactly that list, so the card's height is counted
from its contents and `tests/unit/pause.test.ts` can check what it says without a
DOM — there is none on either Vitest project.
<!-- check:count ui.exitCardHelpLines 2 -->

The settings card is built the same way and for the same reason: its two control
lines are drawn whatever the browser allows, where an earlier draft swapped both
of them for `THIS SESSION ONLY` when `KeyedStorage` was blocked and left that
screen saying nothing about which key changes a row or which one leaves.
<!-- check:count ui.settingsHelpLines 2 -->

![Pause, resume, and the exit confirmation answered both ways](media/m3-pause-exit.gif)

**Confirming discards the run.** The score does not reach the high-score table:
the table records games played out, and a run abandoned halfway is not one. The
other half of that decision is that nothing is discarded _silently_ — the card
names the score, and when the table would have taken it, the place it would have
taken. **Home is attract** in both cabinets: the game being left is the game the
player stays in, exactly as when a run ends, and the selector is never entered at
all when one variant is installed, so it cannot be what leaving a game means. The
way up to the list is **Esc** from attract.

### Losing a fighter

The moment a player sees most often, so it is drawn rather than left to a sprite
that stops being there. Losing the fighter in play raises `player-hit`, the
manifest's `effects` map binds that name to a sprite, and `src/render/effects.ts`
plays it where the event says — the same subscription `src/audio/sfx.ts` already
makes for the `player-death` sound, and the same one-way traffic. Two events are
bound: `player-hit`, and `dual-half-lost` for a rescued second ship being shot
away.
<!-- check:count classic.effects 2 -->

The animation is four frames held twelve simulation steps each — 48 steps, four
fifths of a second — against a respawn the rules put at 90 steps. That gap is the
design and not a leftover: the bang finishes, roughly four tenths of a second of
empty sky follows, and then the fighter comes back. **The explosion is fitted to
the rules, never the other way round**; `tests/unit/effects.test.ts` asserts it
finishes inside the respawn with room to spare, so an animation that outgrew the
window would fail rather than tempt anyone to move a verified-or-provisional
arcade number.
<!-- check:count classic.death.frames 4 classic.death.steps 48 rules.respawnFrames 90 -->

Three decisions worth recording, because none of them is forced:

- **The explosion is bigger than the fighter** — 32×32 over a 16×16 ship, pulled
  back by `-8, -8` so the two share a centre. An explosion the size of the thing
  that died reads as a sprite being swapped; one that overflows it reads as a
  destruction. It is the only sprite in the Classic pack outside the 16×16 cast.
- **Nothing else stops.** Enemies keep flying, the formation keeps breathing and
  the starfield keeps scrolling through a death. That is not a preference so much
  as a consequence: presentation may not reach into the simulation, so anything
  that "held" the world for the animation would be the simulation hearing about
  the renderer — the same shape [pausing](#pause-and-the-way-out) refuses.
- **The reserve indicator drops on the frame of the hit**, not when the animation
  ends. The HUD reads `world.lives.reserve` directly and a lagging copy would be a
  second source of truth about how many fighters are left; the cost reading at the
  same instant as the flash is also what ties the two together.

**The arcade sources do not settle what its own death animation looked like.**
Neither the frame count, nor its timing, nor whether the game holds still around
it appears in [the reference](reference/arcade-reference.md) or in the rules and
scoring investigation behind it — the reference's section 11 lists two open
questions and this is not one of them, because nobody has looked. So the four
frames come from `docs/DESIGN.md` section 5, the timing is ours, and none of it is
marked verified anywhere. It is presentation, so it is not in `rules.json` and
`provenance` cannot reach it; the counters above are what hold this page to it
instead, exactly as they do for [the starfield](#the-backdrop)'s byte arithmetic.

![A fighter's death: flash, fireball, shell, embers](media/m3-death.gif)

### The backdrop

The starfield behind all of that is the arcade's routine rather than a scroll of
our own. The simulation reports a per-stage **speed byte** — the pack's verified
ROM formula, five values stepping every four stages and plateauing from stage 16 —
and `src/render/starfield.ts` turns it into pixels the way the hardware does: the
byte is added into a six-bit phase accumulator every frame, and the accumulator's
overflow is what scrolls. The rate is therefore `byte / 64`, the field moves
**whole pixels**, and the five bytes give 1.00, 1.25, 1.50, 1.75 and 2.00
px/frame. At 1.25 that is three frames of one pixel and a fourth of two, and the
dithering is the point rather than a rounding detail: a float scroll averaging the
same rate has none of the shimmer. The parallax layers and per-star blink this
replaced were ours — the chip has one scroll register, so every star moves the
same whole pixels on the same frame.
<!-- check:count starfield.speedByteUnit 64 starfield.stageSpeeds 5 -->

Three more behaviours come out of the same ROM routine. The byte **ramps** one
unit per frame toward the stage's target, so stage 4 eases into its rate over
sixteen frames rather than jumping. The field runs **backwards at 3 px/frame while
a tractor beam is out**, which reaches the renderer as `capture-started` and ends
on `capture-failed` or `player-captured` — the backdrop learns it from an event
and never reads the capture channel. And the **twinkle** is not a per-star blink
at all: the generator holds four star banks and draws a pair of them, picked from
two bits of a frame counter the scroll cannot stop, so half the field swaps out
every 8 frames and each star is lit for exactly half of a 32-frame cycle.
<!-- check:count starfield.reversePixels 3 starfield.banks 4 starfield.twinkleFrames 8 -->

All four are verified in `docs/reference/arcade-reference.md` section 2, and they
are the scout report's acceptance tests **M6, M7 and M8** in
`tests/unit/starfield.test.ts`. The reverse is asserted by playing a real capture
and feeding the renderer the events the simulation raised, rather than by setting
the flag and believing it.

![The scroll rate before and after: half the reference's, then the reference's](media/starfield-rate.gif)

### The CRT filter

`CRT` in the settings menu, off by default, lays scanlines and the suggestion of a
curved tube over the picture. It is drawn **after** the backbuffer is scaled, in
device pixels, because the 224×288 backbuffer has no room inside a pixel for a
scanline and a real barrel warp would resample the art the whole-number scale
keeps sharp. `src/render/canvas.ts` takes it as a `ScreenFilter` that `present()`
draws over the scaled image; `src/main.ts` sets or clears it from the setting, and
nothing upstream of the display ever sees it — not the backbuffer, not the world,
not a replay.

It only removes light: one dark band at the bottom of every logical row (none at
1x, where there is no room), a vignette that is zero over the middle of the screen
and takes at most 30% at a corner, and corners rounded three logical pixels in.
`tests/e2e/crt.spec.ts` checks it on the real canvas at 2x and 4x: off, every
device pixel is exactly its logical pixel; on, nothing is brighter than the blit,
every lit pixel keeps most of its light, and the top row of every lit pixel in the
middle of the screen is still exact.

![The same frame at 4x with the filter off, then on](media/crt-off-on.png)

### The two mechanics that are easiest to read about and hardest to picture

**Capture.** A captor loops out of the formation, slides down and opens its
tractor beam; the beam takes the fighter and drags it into the captor's own
captive slot; the captured fighter then dives _with_ its captor, is freed when
the captor is shot while both are attacking, and spins in to dock as a second
ship you fly alongside.

![The capture arc: beam, captive slot, rescue and the dual fighter](media/m2-capture.gif)

That clip is a golden replay played back through the real simulation and the real
renderer, so what it shows is the recorded run rather than a staged one.

An attempt is a **committed swoop**: the captor takes its aim once, at the frame
its `aimAtPlayer` segment begins, and opens its beam where that aim pointed
whatever has happened since. So destroying the fighter in between — a bomb, a
body — leaves a beam open over the column it died in, and the channel stays busy,
because the arcade's capture flag is not cleared by the player dying. The
replacement fighter therefore waits: `resolveRespawn` serves the respawn timer as
usual but holds the fighter off the field until the beam has retracted
(`beamIsOut` in `src/sim/abilities/capture-beam.ts`). Without that hold it arrives at its one
fixed column underneath a beam already at full extension and is taken on the
frame it appears. The hold is bounded — a beam that catches nothing always
retracts and releases — and the beam stays on screen throughout, so the pause
reads as the beam passing rather than as a stall.

**A challenge stage and its card.** Forty enemies in five groups of eight fly
scripted convoys and leave without ever attacking; the stage then ends on the
between-stage card, with the hit count and the end-of-stage award.

![A challenge stage played to a perfect, and the card that follows](media/m2-challenge.gif)

> The score this clip happens to land on is one the arcade record does not yet
> settle. `docs/reference/arcade-reference.md` section 11's open item is whether a
> challenge stage's second wave keeps four boss-class objects; the two readings
> differ by 1,200 points on a perfect first challenge stage, and the pack is built
> to one of them. `packs/classic/stages/README.md` carries both. Read the clip as
> the mechanic, not as the number.

---

## 3. The layers

Six directories under `src/`, in two groups: the half that computes what happens,
and the half that shows it. The arrows below all point one way, and that is the
single most important fact about this codebase.
<!-- check:count src.layers 6 -->

```mermaid
flowchart TB
    subgraph authored["Authored content — data, not code"]
        pack["packs/classic/<br/>pack.json · rules.json<br/>aliens · paths · stages<br/>sprites · sounds"]
    end

    subgraph platform["src/content/ — the content platform"]
        schema["schema.ts<br/>Zod schemas: what a pack may contain"]
        loader["loader.ts<br/>schema pass, then reference pass"]
        rules["rules.ts<br/>the only reader of the rules layer"]
        stages["stages.ts<br/>stage number to resolved StageContent"]
    end

    subgraph deterministic["The deterministic half — headless, no host APIs"]
        engine["src/engine/<br/>fixed 60 Hz loop · seeded RNG<br/>trig tables · abstract input · replay logs"]
        sim["src/sim/<br/>world · player · shots · enemies<br/>formation · paths · dives<br/>challenge · ability registry"]
    end

    subgraph presentation["The presentation half — subscribers"]
        render["src/render/<br/>canvas · sprites · text · starfield"]
        audio["src/audio/<br/>synth · event to sound<br/>music channel"]
        ui["src/ui/<br/>flow · attract · HUD<br/>results · high scores"]
    end

    pack --> loader
    schema --> loader
    loader --> rules
    loader --> stages
    rules -- "one resolved Rules value" --> sim
    stages -- "one resolved StageContent" --> sim
    engine -- "one InputFrame per step" --> sim
    sim == "SimEvent[]" ==> render
    sim == "SimEvent[]" ==> audio
    sim == "SimEvent[]" ==> ui
```

`src/main.ts` is the only place those four meet and is deliberately not on the
picture: it loads the pack, owns the display, the keyboard and the audio context,
calls `flow.step(frame)` once per simulation step, hands the events that come
back to the subscribers, and draws whatever phase the flow says it is in. It
holds no game logic of its own.

Read the picture as three claims.

**`src/sim/` imports nothing from `src/render/`, `src/audio/` or `src/ui/`, and
touches no host API.** No DOM, no Canvas, no Web Audio, no `Date`, no
`performance`, no `Math.random`. It is handed an input frame and a step, and it
hands back a list of events describing what happened. The presentation layers
read those; nothing calls back in.

**That rule is mechanical.** `eslint.config.js` restricts the imports and the
host globals inside `src/sim/`, and bans `Math.random` — and every `Math`
function the specification leaves to the engine, with the `**` operator — across
`src/sim/`, `src/engine/` and `src/content/`. `tests/unit/sim-boundary.test.ts`
scans the tree as a backstop _and_ runs ESLint against a deliberately illegal
probe file, so the rules cannot be quietly deleted. Both run in CI. (The tree
scan is textual, which is why an identifier spelled exactly `window` fails inside
`src/sim/` even as a local variable — name it `hitWindow`.)

**That is what buys the testing story.** Because the simulation needs no browser,
both Vitest projects run on the **Node** environment with no DOM at all:
`tests/sim/` runs whole games headlessly, and the golden replays in
`tests/sim/golden/` re-run a recorded seed and input log and fail if the run no
longer ends in the same state. Attract mode is the real game pointed at the
screen — flown by the same pilots a watched game uses, or replaying a real input
log for a game with no personas — so the demo cannot drift from the game.
<!-- check:count vitest.projects 2 -->

**Determinism holds across machines, to the bit.** The specification lets an
engine approximate `Math.sin`, `Math.cos` and `Math.atan2`, and V8 approximates
them differently on arm64 and x86-64 — on one Node release, roughly one call in
two hundred lands a unit in the last place apart, which is how a golden recorded
on an arm64 Mac once failed CI on x86-64 Linux. So the simulation calls none of
them. Every sine, cosine and heading comes from `src/engine/trig.ts`: an integer
angle of 2^22 to the degree, a quarter-wave table of fixed-point sines with an entry
at every 64th of a degree, and a table of arctangents, built at load from
arithmetic the specification pins to the bit. Everything else the simulation
computes is `+ − × ÷` and `Math.sqrt`, which it pins too. Every whole degree —
what headings, arcs and bombing vectors are written in — reads an exact entry, so
`sin 30°` is exactly a half. Between entries the cost is precision nobody can see:
a sine within 1.1e-8 of the true value, an arctangent within 5.5e-9 rad, and over
every path the shipped packs held when the tables went in, no position further
than 3.6e-6 px from where the engine's functions put it. The return is that a
golden compares every number exactly: `fingerprintWorld` rounds nothing, and a
golden recorded on either architecture replays byte for byte on the other.
<!-- check:count trig.sineEntries 5761 trig.arctanEntries 8193 -->

### The layers one at a time

| Layer          | What it is                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/engine/`  | The fixed-step loop, the seeded RNG, the trigonometry tables, abstract input, and input recording/replay. Knows nothing about this game or any game.                                        |
| `src/sim/`     | The world and one step of it: player, shots, collisions, lives, enemies, formation, the path interpreter, dives, enemy fire, challenge stages, and the ability registry with capture in it. |
| `src/content/` | The content platform: the Zod schemas, the loader, the registry, the module that interprets a rules document, stage resolution, and what a pack mix is coupled to.                          |
| `src/render/`  | The 224×288 backbuffer presented at a whole-number scale, sprite rasterisation, the pixel font, the starfield, one-shot effect animations, scene composition, and the optional CRT filter.  |
| `src/audio/`   | A parametric synth over Web Audio, the mapping from simulation events to sounds, and the music channel the jingles play on.                                                                 |
| `src/ui/`      | The game-flow state machine, attract mode, the HUD, the menus and the pack manager, the results card, the high-score table — and the dev-only `/lab`.                                       |

Four properties worth knowing, because each one is load-bearing:

- **Time is steps, never milliseconds.** `src/engine/loop.ts` accumulates in
  whole steps and carries a tolerance, because 1/60 is not representable in
  binary floating point and naive millisecond subtraction loses a step per burst.
  Every timer in `src/ui/flow.ts` counts simulation steps too, so a screen looks
  the same at the same step on any machine.
- **The simulation has no constants.** `createWorld` _requires_ a resolved
  `Rules` value. The movement cadence, travel limits, shot cap, hit windows,
  extra-life thresholds, the formation's sway and breathe, the enemy update
  cadence, the starfield speed formula and the playfield dimensions all arrive
  from the pack. A number the sim needs that is not in the schema is a number no
  pack can change — which is the failure this arrangement exists to prevent.
- **The renderer holds no art and no colours.** Everything derived from pack data
  is rasterised once when the pack loads, not per frame, and a sprite colour the
  pack's palette does not declare is a load-time error rather than a silent black
  pixel.
- **Audio is optional by construction.** No `AudioContext` exists until a user
  gesture unlocks one, and every call into Web Audio is wrapped, so a browser
  that blocks audio leaves the game running correctly in silence. Which event
  plays which sound is the pack's `sounds` map; `src/audio/sfx.ts` names no
  effect of its own. **Jingles are the same data on a channel of their own**: the
  manifest's `music` is an ordered list of cues, and `src/audio/music.ts` starts
  the sound named by the earliest cue anything in a step matches, cutting the
  jingle still playing — effects stack, two tunes at once do not. A cue may narrow
  on an event's fields, which is how Classic tells a new game's `stage-started`
  from every later one, and a jingle is an ordinary sound whose `parts` sound
  beside its `sequence`. The channel hears a player's game only — not the attract
  demo, and a pause cuts it — and plays through the same master gain as every
  effect, so the volume and mute settings reach it with no control of its own.
  **The picture works the same way**: the manifest's `effects`
  map says which event plays which sprite animation, and `src/render/effects.ts`
  names no explosion of its own either.

---

## 4. Where a new pack, and a new game, plug in

### 4.1 The content pipeline

A pack is authored — by hand, or by the `/forge` skill ([§4.6](#46-the-forge)) — as
plain JSON under `packs/<name>/`. Nothing else reads those files: everything goes
through one `loadPack`, and the same function serves the browser, the tests and
the validation gate, so the game and the gate cannot disagree about what a pack
contains.

```mermaid
flowchart LR
    author["An author, or a prompt<br/>(.claude/skills/forge)"]
    docs["packs/&lt;name&gt;/<br/>pack.json · rules.json<br/>aliens · paths · stages<br/>sprites · sounds"]
    fs["content/fs.ts<br/>node:fs"]
    bundle["content/bundle.ts<br/>import.meta.glob"]

    subgraph load["content/loader.ts — one loadPack, two passes"]
        pass1["1 · Schema<br/>every document, strict objects"]
        pass2["2 · References<br/>every id another document names"]
    end

    err["Errors: a per-file report.<br/>The pack does not load at all."]
    gate["npm run validate-packs<br/>the CI gate"]
    reg["content/registry.ts<br/>packs layered; a later pack wins"]
    game["The game<br/>main.ts → flow → world"]
    lab["/lab previewer<br/>one game's paths, aliens,<br/>stages and sounds"]

    author --> docs
    docs -- "CLI and tests" --> fs
    docs -- "the browser" --> bundle
    fs --> pass1
    bundle --> pass1
    pass1 --> pass2
    pass2 -- "on failure" --> err
    pass2 -- "on failure or success" --> gate
    pass2 -- "on success" --> reg
    reg --> game
    reg --> lab
```

Three things the picture is making explicit:

- **A pack that fails either pass never loads.** `loadPack` returns errors or a
  pack, never both, and there is no partially-loaded intermediate for a caller to
  reach for. `npm run validate-packs` calls that same function rather than
  reimplementing the checks, which is why the gate cannot pass something the game
  then refuses to boot on.
- **Two readers, deliberately.** `fs.ts` walks the directory with `node:fs` for
  the validator and the tests; `bundle.ts` walks the same tree with Vite's
  `import.meta.glob` for the browser. Neither is re-exported from the platform's
  `index.ts` — one would pull `node:fs` into the browser bundle, the other a
  Vite-only transform into plain Node — and `tests/unit/bundled-packs.test.ts`
  holds the two to each other.
- **The simulation never sees any of this.** It is handed a resolved `Rules`
  value and a `StageSource` that answers "what plays as stage _n_". It has no
  idea a pack, a registry or a file exists.

### 4.2 How far each number may be trusted

Arcade-derived packs mix numbers taken from a ROM disassembly with numbers
somebody chose, and the two are not equally free to change. So the marking is
data: `provenance` in `rules.json` maps a field path to **verified**
([`docs/reference/arcade-reference.md`](reference/arcade-reference.md) carries
the routine behind it) or **provisional** (it is ours), with a note. The loader
rejects a provenance key that names no field, so a rename cannot leave a stale
marking behind. It is granular where the confidence is: a shot window's Δx bounds
are verified and its Δy bounds are not.

### 4.3 `/lab`

`/lab` is where a human checks one piece of content in isolation before it goes
anywhere near a game. It previews one game at a time — any game the build offers,
at any of its difficulty presets — in four views:

- **Paths**: every movement path the game holds, one drawn at a time, with a
  scrubber, a live readout of position, heading and speed at the current frame, a
  mirror toggle, and click-to-place markers for the formation slot and the player.
- **Aliens**: the alien's sprite and hit sprites frame by frame; every dive it can
  be launched on — its own, and the rules' capture dive when its role captures —
  flown from a real formation slot of its role and mirrored as the attack director
  mirrors it, with the alien's own sprite flying the one highlighted; its
  abilities with their parameters; what the rules give its role, from the launch
  rate on every stage of the rank to the captor's dive and the escort bonus; and
  the stages that send it, at the stage numbers they play as.
- **Stages**: the stage document run by the simulation with the controls
  untouched, drawn by the game's own scene renderer, with every formation slot
  marked so the formation can be seen filling and the flight path of every enemy
  still flying in. It steps a frame at a time in either direction, jumps to the
  next launch or to the frame the formation settles, and lists each wave as the
  document states it and as the run launched it, the aliens it sends and the
  events raised up to the frame.
- **Sounds**: every sound document, played on its own through the game's synth
  and drawn as the plan the synth builds for it — each voice's pitch with its
  vibrato, and its level; where the game binds it, cues it or swaps it; and each
  audio theme the game's packs declare, auditioned event by event or all in turn.

![The alien view: the warden's own dive and its capture dive flown from slot 0](media/lab-aliens.png)

![The stage view: stage 1 at frame 360, waves 1 and 2 still flying in](media/lab-stages.png)

![The sound view: a DUSK jingle playing, the theme's bindings beside it](media/lab-sounds.png)

**Everything shown is read from the game, never kept.** The lab loads the packs
and the variants through the loaders `src/main.ts` runs, previews the game's
composed registry, and draws, flies, steps and plays through the renderer, the
path interpreter, the simulation and the synth the game uses, so it holds no
content of its own and no rule of its own. Three tests hold it there:
`tests/sim/lab-stages.test.ts` runs stage 1 of the shipped Classic game the way the
stage view does, on the `stage-entry` golden's seed, and lands on the golden's
recorded final state bit for bit; `tests/unit/lab-content.test.ts` holds an
alien's facts to the registry's documents and the rules' own resolvers, and a
theme's audition to `themedSounds`; and `tests/e2e/lab.spec.ts` opens every view
of every game in a browser. Where a preview meets one of the couplings the pack
manager reports ([§6](#the-pack-manager-and-the-stage-sequence-editor)), it reports
it in the card's own words.

The keys are the game's scheme: on a list `U/D` moves and the highlighted entry is
shown, `ENTER` plays it from its start, and `ESC` goes back along the links one
view opens into another — an alien to its dive path, a stage to an alien, a theme
to the sound it swaps in — and at the top does nothing. The address bar carries
the game, the difficulty, the view and the item, so a reload, including the one
editing a pack document causes, comes back to the same place.

Three things it does not do. **It shows no sprite on its own**: a sprite appears
in the alien view as an alien's, so the fighter, the explosion and the badges have
no view. **It runs a stage with nobody playing**: the fighter sits at its start
column, so a stage that bombs during its entry takes it there, as it would take a
player who did not move. And **it does not present a field the engine reads
nothing from** — an alien's `sounds` and a stage's `diveRules` and `modifiers`
(`docs/content-guide.md`) — as if it did anything.

![The path view, before the other three joined it: scrubbing a path frame by frame, then mirroring it](media/arch-lab.gif)

Two details the clip shows that matter more than they look:

- **Mirroring is a reflection applied to the evaluation, not a second copy of the
  data.** World-space targets reflect in, sampled positions reflect out, and arcs
  reverse their handedness because the reflection says so. A pack that ships a
  hand-mirrored twin of a path is working against the interpreter. The game uses
  the same mechanism to fan a dive outwards, picking the flag from which side of
  the formation the enemy sits on.
- **A dive path states no start position.** It is flown from wherever the enemy
  already sits, so every segment is relative to the flyer's pose. `/lab` starts
  such a path at its slot marker, which is why a dive previews there at all.

`/lab` is dev-only, three ways at once: Vite's build inputs are `index.html` and
`shelf.html` and nothing else, nothing on either graph imports the lab, and the URL
is wired up by a plugin declaring `apply: 'serve'`.
`tests/unit/lab-dev-only.test.ts` checks all three.

#### Rendering a replay to a clip

The lab directory holds two more pages, each its own entry document on the same
footing as `lab.html`: `capture.html`, with `src/ui/lab/capture.ts` behind it, and
`record.html`, with `src/ui/lab/record.ts` (see
[Recording a live run](#recording-a-live-run) below). `npm run capture`
(`scripts/capture.ts`) is the command that drives the first:

    npm run capture -- --replay dual-fighter --from 3800 --to 6600 --fps 10

![The dual-fighter golden from step 3,800, rendered by that command](media/capture-dual-fighter.gif)

The command starts its own dev server on a free port, opens the page in headless
Chromium, and hands it one run: a golden's log with the seed, cabinet and starting
stage `GOLDENS` in `scripts/record-replay.ts` records for it — or a `.replay.json`
path, which plays on the shipped Classic rules from `--stage`. The run is built by
`src/ui/lab/game-run.ts`, the one function both clip pages build a run with: the
world, the sprite sheet, the effects and the starfield as `src/main.ts` builds
them, with the world's opening events handed to the starfield and the effects the
way the flow hands them over when a game starts — so a run that starts on stage 20
scrolls at stage 20's rate from its first frame. The page then **steps** rather
than waits: each call is exactly one `createLoop` advance of one step's time,
every step is taken, and only the steps that become frames are drawn — `--fps 10`
is every sixth. A frame is the 224x288 backbuffer, saved as a numbered PNG under
`.scratch/capture/`, and `ffmpeg` makes the clip. What is drawn is the game's own
render pass less the front end: the starfield, advanced once per step as a 60 Hz
display advances it, `drawScene`, the pack's effects and the HUD, without the
build stamp, the flow's cards or a stored high-score table, because a replay is a
world rather than a session.

Three properties follow, and the command checks the two it can:

- **The run is the golden.** After the last frame the page steps on to the end of
  the log and compares `fingerprintWorld` with the golden's recorded final state,
  so a capture that played something else fails instead of rendering it.
- **The clip is the backbuffer.** A GIF is decoded again and compared with the
  frames, scaled the same way, byte for byte. Three things make that hold.
  `flags=neighbor` and `dither=none` are two, and the comparison is what shows
  they matter: on the clip above, `flags=bilinear` changes about four million of
  120 million pixels at `--scale 2`, `dither=bayer` about fifty million, and a
  64-colour palette about 16,000 — the beam and the explosions are drawn with
  blending, so the clip holds 249 colours. The third is the palette, which is the
  frames' own colours exactly: one for the clip when they fit `--colors` (256
  unless told otherwise), or one per frame, which a GIF allows, when the clip holds
  more and no one frame does. `ffmpeg`'s `palettegen` builds its palette in a
  perceptual space and can fold two colours a step apart into one — it turned a
  fading ember's `#020505` into `#020405` in the first recorded run, with 34
  colours on screen — so it is used only when a single frame holds more colours
  than a palette, and the check then fails saying how many. An MP4 is not
  checked: H.264 subsamples colour.
- **Time is a choice, not a measurement.** No clock is read, so a slow machine
  renders the same clip more slowly. The 467 frames above, from a run of 7,400
  steps, took about two seconds end to end on an arm64 Mac.

`ffmpeg` is an external tool rather than a dependency; without it on the `PATH`
the command stops and says so. The capture page is kept out of the bundle the way
the lab is — it is not a build input and nothing on the game's graph imports it,
which `tests/unit/lab-dev-only.test.ts` checks for all three pages — and it needs
no route of its own, because the dev server serves a root document by its own
name.

#### Recording a live run

`npm run record` (`scripts/record.ts`) is the other half: it turns a run somebody
plays into a log the command above renders.

    npm run record                   # serve record.html and open it
    npm run record -- --stage 3      # every run starts on stage 3

![A run of stage 1 played on the record page, rendered from its committed log](media/record-last-fighter.gif)

The command starts a dev server of its own on a free port and opens the record
page in the browser. `ENTER` starts a run, `P` holds it and `X` ends it, and a game
over ends it too. The page plays at 60 Hz on the real `createLoop`, from the
keyboard and with the sound the pack binds, and puts `recordInput` from
`src/engine/replay.ts` — the wrapper the goldens are recorded with — between the
keyboard and the world (`src/ui/lab/recording.ts`). The rules it keeps are the
flow's: the frame carrying `start` begins the run and the world is first stepped
on the next; a held run records nothing; and the frame carrying `exit` is stepped
and the run stops after it. Each run takes the next game index and is seeded from
it, `record:game-<n>`, the shape `startGame` gives a game's seed, so the log needs
nothing beside it to come back.

When a run ends, the page seals the log with `fingerprintWorld` and posts it to
the command, which **plays it again in Node** to that fingerprint before writing
it under `.scratch/record/` and printing the `npm run capture` line that renders
it. A run that does not replay is refused, on the page and in the terminal, and
nothing is written. The clip above is a run of stage 1 played on the page with
real key presses — by a script standing in for a person — that loses two
fighters, and is held and ended at step 1,521 with a captor's beam open over the
last one: the moment somebody would stop to keep. Its log is the 2.8 KiB
`docs/media/record-last-fighter.replay.json`, which the clip is regenerated from
with no other input:

    npm run capture -- --replay docs/media/record-last-fighter.replay.json \
      --out docs/media/record-last-fighter.gif

**What the page plays is what the capture page builds back, and nothing else**:
the shipped Classic pack on its own rules (`LOG_PACKS`), from the rules' first
stage or `--stage`, built by the same `src/ui/lab/game-run.ts`. That is the whole
of the guarantee that a recording renders, and `tests/e2e/record.spec.ts` holds it
end to end. It plays the page with real key presses, holds and lets go mid-run and
ends with `X`, then requires the log to replay in Node to the sealed state, the
capture page to land on it too, and the capture page's frame at each step the test
photographed during play to be the record page's own frame, pixel for pixel. The
cost is reach. The front end is not on the page — no selector and no cards, so a
challenge stage runs straight on into the next — and neither is a choice of game,
difficulty or fighter count, because a log names none of them; the stage a run
started on is the one thing outside the log, and it travels in the capture line
as `--stage`.

Off by default means four things, and each is held:

- **Nothing records unless something asks.** The recorder exists on the record
  page and nowhere else. `src/main.ts` constructs none, armed or not, so a session
  of the game samples its keyboard exactly as it did before the page existed.
- **No idle cost, because there is no idle path.** On the record page the cost is
  one wrapper sampled once per step; in the game it is nothing, because the game
  has no wrapper to skip.
- **No files unless a command wrote one.** A log is written by `npm run record`
  when a run ends and replays, frames by `npm run capture`, both under `.scratch/`,
  which is git-, Prettier- and ESLint-ignored. The page opened from a plain
  `npm run dev` records into memory and says it kept nothing: the route it posts
  to exists only on the record command's server.
- **Nothing in the shipped bundle.** `tests/unit/lab-dev-only.test.ts` builds the
  bundle from the real config and looks: `index.html` is its only page and only
  entry, no module under `src/ui/lab/` and neither command is in it, and
  `src/engine/replay.ts` — which ships, because attract mode plays a log for a
  game with no personas — ships without `recordInput`. A player downloads not one
  byte of the recorder.

How long a recording can be is the log's question rather than the page's: input
barely changes between steps and the log is run-length encoded, so the run above
is 2.8 KiB against 516 KiB for its clip. The limit is the GIF — past a minute or
so it stops being something to attach to a pull request — and an `--out` ending
`.mp4` makes the longer clip.

### 4.4 Where a second game plugs in

Star Swarm is the first game on a shared arcade platform, and a game from the
second lineage is the second. A sibling game is **another pack and another `rules.json`**,
and nothing under `src/` changes — which [`packs/convoy/`](../packs/convoy/) now
shows rather than expects, with the one capability it found missing set out below
and in [§5](#5-what-is-not-here-yet).

```mermaid
flowchart TB
    subgraph ss["packs/classic/ — Star Swarm"]
        direction TB
        s1["pack.json<br/>palette · roles drone/wing/warden<br/>the 40-slot formation · sound map"]
        s2["rules.json<br/>four rank tables · sway and breathe<br/>capture · transform · challenge cadence"]
        s3["aliens · paths · stages · sprites · sounds"]
    end

    subgraph sib["packs/&lt;sibling&gt;/ — a second game"]
        direction TB
        t1["pack.json<br/>its own palette and role ids<br/>e.g. a 6×10 grid formation"]
        t2["rules.json<br/>its own tables and cadence<br/>no capture channel at all"]
        t3["its own aliens · paths · stages · sprites · sounds"]
    end

    subgraph reused["Reused untouched — the platform"]
        direction TB
        p1["src/engine/<br/>fixed step · seeded RNG · replay"]
        p2["src/sim/<br/>world · formation addressed by index<br/>path interpreter · attack director<br/>ability triggers · collisions · lives"]
        p3["src/content/<br/>schemas · loader · registry · rules reader"]
        p4["src/render/ · src/audio/ · src/ui/<br/>subscribers: sprites · synth · flow · HUD"]
    end

    ss --> reused
    sib --> reused
```

The clearest single example of that boundary is the tractor beam, because it is
already built both sides of the line. `packs/classic/paths/dive-capture.json` is
four segments of authored data, and the third of them is:

```json
{ "type": "trigger", "ability": "captureBeam" }
```

The path says _when_ — a `trigger` segment on the flight's timeline, after the
loop and the run at the player. `src/sim/abilities/capture-beam.ts` is _what_, and
it opens the beam when a flight passes that segment naming that ability. Neither knows the
other: the path names an id from the fixed registry in `src/content/schema.ts`,
and the channel matches on the id. So moving the beam later in the dive is a
one-line edit to a pack document, and a sibling game that wants a beam of its own
authors the same `trigger` in its own path — while a sibling that wants none
simply never writes one, which is why "no capture channel at all" is a property
of a pack rather than a branch in the engine.

The beam is the first module of the **ability registry** in `src/sim/abilities/`,
and every other ability is on the same side of the same line. An ability is engine
behaviour a pack switches on and tunes, never one it defines: `splitOnHit`,
`transform`, `shield`, `teleport`, `spawnMinions` and `mirrorPlayer` are each a
module of hooks the world calls at fixed points of a step, switched on by an entry
in an alien's `abilities` whose parameters that ability's own schema validates —
and `transform`, `teleport` and `spawnMinions` can be told _when_ by the same kind
of `trigger` the beam uses. `ABILITY_REGISTRY` is typed over exactly the ids the
schema implements, so an id without a module, or a module for an id still
reserved, does not build — and no id is reserved now. The capture beam is the one
registered ability that is a channel rather than something an enemy carries, which
is why `rules.capture` switches it on and an alien may not. Content that declares no
ability passes through the registry untouched and fingerprints byte for byte as it
did before the registry existed, so every golden still reproduces.
<!-- check:count sim.abilities.implemented 7 schema.reservedAbilityIds 0 -->

Two of those six were reserved — named in the schema, read by nothing — until
what each _means_ was decided, and the decision is the module. A `transform` is
a change of type on a trigger: a diving enemy becomes one other alien and keeps
its position, its speed and its place on the path, loses everything that belonged
to the old alien, and is worth what the new one is worth. It is not the arcade's
transform attack, which turns one enemy into a group and stays in the rules layer
as `rules.transform`. A `mirrorPlayer` diver copies the fighter's horizontal
movement — closing on the fighter's column or on its mirror image, as it stood a
pack-stated number of frames ago and by a pack-stated fraction each frame — so it
moves because the fighter moved. `src/sim/abilities/README.md` carries both
definitions in full.

The roadmap's test of all this is that a pack with a new ability plays without an
engine change, and `tests/sim/ability-pack.test.ts` is that test rather than a
claim about the loader: a pack of nothing but documents, layered over Classic the
way `packs/deep-sea/` is, switches on four of the new abilities and is played to
the end of its stage by an autoplay persona — splitting, shielding, teleporting
and spawning on the way. `tests/sim/morph-mirror-pack.test.ts` is the same test
for the other two, changing type and mirroring the fighter.

**And a game a player can start uses those four.**
[`packs/spore-storm/`](../packs/spore-storm/), named by
`variants/spore-storm.json`, is the same kind of overlay on Classic: four aliens in
its formation, each carrying exactly one of `splitOnHit`, `shield`, `teleport` and
`spawnMinions`, and two more that an ability puts on the field. Its point is that each ability is **readable** — a
watcher can say what each alien does without being told — so every event the four
raise is bound to a sound and to an effect in its manifest, exactly as a fighter's
death is, and none of it is code. `tests/sim/spore-storm.test.ts` holds it to that:
one ability per alien, every event bound and centred, and all four happening on
stage 1 of every seed under the persona the attract demo flies first. The pack's
README carries what playing it measured, and the one rules-layer coupling it found
that `docs/content-guide.md` does not list ([§5](#5-what-is-not-here-yet)). It
predates `transform` and `mirrorPlayer` and uses neither.

**And a second game uses the other two.** [`packs/mirage/`](../packs/mirage/),
named by `variants/mirage.json`, is an overlay of the same kind: a `shell` that
changes into a `stinger` mid-dive at a `trigger` on its own path, an `echo` that
slides wherever the fighter slid a beat later (`track`), and a `glass` that slides
the other way (`opposite`). It is a game of its own rather than more of Spore
Storm, so that each game's formation is about its own abilities; the pack's README
gives the reasoning, the tuning that keeps a mirror from reading as drift, and how
its change of type is kept apart from Classic's transform attack, which these rules
run too. `enemy-morphed` is bound to a sound and an effect in its manifest, and on
the sound channel only. `tests/sim/mirage.test.ts` holds it to that, and to both
abilities happening on stage 1 of every seed under the persona the attract demo
flies first.

![Mirage, chosen from the start-up selector and played by an autoplay persona: shells hatching into stingers mid-dive, echoes and glasses diving](media/m3-mirage.gif)

![Spore Storm, chosen from the start-up selector and played by an autoplay persona: cysts splitting, a husk's shield lighting up, a flicker teleporting and a brood spawning](media/m3-spore-storm.gif)

**And a game from the second lineage plays on the same console.**
[`packs/convoy/`](../packs/convoy/), named by `variants/convoy.json`, is the first
shipped game that is not an overlay on Classic: its own four roles, a forty-six-slot
convoy, its own art and sound, and its own `rules.json` with no capture, no dual
fighter, no transform attack, no challenge stages and one shot in flight. Its
divers sweep down in curves and leave by the bottom, and come back in at the top
through the same `returnPath` Classic's do. The controls are the same three, and
the game needed no new input action. Nothing under `src/` names it, and
`tests/sim/convoy.test.ts` holds that true by scanning the tree.

It found one thing the platform could not say when it shipped: a **sortie
group**, a leader and its members formed at launch and keeping one identity for the
whole flight, which the lineage's escorted flagship needs and Classic's escorted
captor needs too. The platform says it now (below), but the pack declares no
escorts, so a flagship here dives alone, and is worth what the lineage pays a
flagship with no escort. The pack's README sets out what is left to declare, and
the two smaller places the game departs from its lineage — a convoy that drops into
place at the start of a stage, and a drift of fixed width, written as a breathe in
which every column moves together.

**And a sortie is a group.** In both lineages a score can depend on which enemies
flew together, so the platform can say so. An alien whose `dive.escorts` names who
flies with it is launched by the attack director with up to that many settled
enemies, found at the pack's offsets from its slot along the formation's axes.
They fly its dive path from where each of them sits and hold their place beside it
until each leaves the bottom. `src/sim/groups.ts` records them as one group for the
whole flight, including the wrap-around back to the top. A sortie is one launch:
the leader spends the credit and passes the diver-limit check, and its escorts
count as divers from then on. A capture attempt is one of these launches too, and
it goes alone.

Scoring reads the group in exactly three ways, all from `scoring.escortBonus` in a
`rules.json` and all for the one `role` it names:

- what launched with the leader, latched onto it at launch (`byEscortCount`);
- what is still flying with it when it dies, for the pairs a pack lists
  (`atKill`);
- the whole group destroyed with none escaping (`wholeGroup`).

That role is stated in scoring rather than taken from `capture.captorRole`, so a
game with no tractor beam can still have escorts. No score reads the order of
kills. Neither lineage has such a rule, and the record keeps no kill log for one
to read.

The record does not know how a group was born, but a launch is the only birth
built so far. The challenge stage's group of eight and the transform attack's trio
are still state machines of their own, in `src/sim/challenge.ts` and
`src/sim/dive.ts`.

Classic is the one shipped pack that declares an escort. Its `warden` takes up to
two `wing`s from the three top-row slots beneath it — its own column and one
either side, the left one first, which is the arcade's own window
([reference](reference/arcade-reference.md#boss-escorts) section 6) — so a boss
dives alone, with one escort or with two, and is worth 400, 800 or 1,600, latched
when it launches. Classic, and `swarm-remix`, which flies Classic's warden, are
therefore the games that form groups. For a world that forms none,
`groupFingerprint` returns nothing rather than an empty list, so it fingerprints
exactly as it did before groups existed. `tests/unit/groups.test.ts` holds all of
this, including that Classic's warden is the only alien that names escorts, and
`tests/sim/classic-escorts.test.ts` pays all three values on the shipped pack.

The split follows the classification in the rules-and-scoring scout report
(section 9), not a fresh decision:

**Platform — the shape any game in this lineage needs.** The score pipeline: a
base value, a multiplier that depends on the target's motion _state_, and a
separate bonus channel — and the sortie group a bonus may read, with the three
ways it reads one. The rules skeleton: reserve lives, threshold-based extra
lives with a repeat interval and a ceiling, a cap on player shots and a cap on
enemy bullets, rank as a selector over whole data tables rather than a
multiplier, and a stage-number → table lookup whose plateau rule is per-table
data. The formation geometry: _N_ column coordinates plus _M_ row coordinates,
with enemies addressing them by **index** — which is why sway and breathe move
sixteen numbers instead of forty, and why a differently shaped grid inherits both
motions with no new code. The starfield's speed byte.

**Star Swarm's own, and therefore in the pack.** The specific values and the
specific state machines: the 50/80/150 score bases, the escort-bonus table, the
capture channel and everything hanging off it (a sibling need not have any of
it), the transform attack, the challenge cadence, the sway and breathe
amplitudes, and the entry scripts.

**The two seams that would fork the engine if hard-coded.** The report names
both, and the code keeps both on the data side:

1. **The score-group table.** The doubling _rule_ is the platform's —
   `rules.scoring.movingMultiplier`, applied by the simulation on the target's
   motion state, so an alien shot while diving or entering is worth double the
   one sitting in formation. The _values_ are the pack's: each alien declares its
   own base score, and "this one takes a second hit" is that alien's own `hp` and
   `hitSprites`, not a role the engine knows about. A sibling with different
   groups and a different two-hit rule changes only its own documents.
2. **Stage-index arithmetic.** This game alone uses several different functions
   from stage number to table row, so the platform provides "look up row
   _f_(stage) in table _T_" with _f_ declared per table: every ramp is literal
   rows plus its **own** plateau period (`plateauTableSchema` and `resolveRow` in
   `src/content/schema.ts`), and the normal and challenge stage sequences
   deliberately plateau on different periods. Nothing interpolates between rows,
   and there is no difficulty multiplier anywhere — three of the four rank tables
   contain a stage markedly easier than the one before, and a curve cannot
   reproduce that.

Concretely, a sibling supplies a manifest (its palette, its role ids, its
formation), a `rules.json`, and its own aliens, paths, stages, sprites and
sounds. It reuses the loader, the registry, the path interpreter, the formation
machinery, the attack director, the renderer, the synth, the front-end flow and
the whole test harness.

### 4.5 Variants: the games this build offers

A **variant** is one game on the platform. `packs/` says what content exists;
`variants/` says which _game_ a player can start, and the two are different
questions — the registry layers packs within one game, which is not the same as
offering several. A variant document is a display name, the packs it layers, and
the difficulty presets it offers:

```json
{
  "id": "swarm-remix",
  "name": "SWARM REMIX",
  "packs": ["classic", "swarm-remix"],
  "demonstration": true
}
```

`src/content/variants.ts` holds the schema and the two-pass load, beside the pack
schemas it belongs with. Adding a game is adding a document: nothing under `src/`
names a variant, a pack or a rank.

**A variant is validated exactly as a pack is.** The schema first — strict
objects, so a misspelt field is a failure rather than a field that silently does
nothing — then the references: every pack it names must be installed, the packs it
layers must supply a `rules.json` between them, and every difficulty preset must
name a rank those rules declare. A failure carries the document and the field
(`variants/swarm-remix.json` · `difficulty.presets[0].rank`), errors or variants
come back but never both, and `npm run validate-packs` runs the same
`loadVariants` the browser does.

**Both directories are read the same two ways.** `content/fs.ts` walks them with
`node:fs` for the validator and the tests, `content/bundle.ts` globs them for the
browser, and `tests/unit/bundled-packs.test.ts` holds the two readers to each
other for variants as well as packs — a variant on disk but not in the bundle is a
game the gate passes and the browser cannot offer.

**"Later wins" reaches the manifest and the rules, which is what makes an overlay
pack possible.** `src/content/registry.ts` composes the layered packs' manifests
field by field rather than taking the last one whole: `roles`, `formations`,
`sounds` and the audio `themes` merge per key, the last stated `defaultTheme` wins, the palette is a **union** (it is a permission list that
`src/render/sprites.ts` checks membership in and never indexes), and
`stageBadges`, `music` and each half of `stageSequence` are replaced by the last
pack that states a non-empty one. Rules are the whole document from the last pack that ships
one — less any rank's own sequence for a half that a pack layered after it states,
since that rank override is a statement about the same half and the later one
wins. Without it the Deep Sea game would play its own stages at its default rank
and Classic's combat scripts at the other three, because Classic's ranks B, C and
D each name their own; the rest of the document is still Classic's object, shared
rather than copied. A player's order from the stage-sequence editor is the same
statement one layer further on — stated after every pack, so it supersedes the
packs' combat half and every rank's override of it
([§6](#the-pack-manager-and-the-stage-sequence-editor)). A single-pack registry gets its own manifest back unchanged, so this is a
generalisation of the rule the registry always documented rather than a second
rule beside it — and it is what lets `packs/swarm-remix/`'s `pack.json` be four
lines.

`packs/swarm-remix/` is the demonstration, and it exists to prove the claim rather
than to be a game: it states three documents — a different drone dive, a different
fire sound and a differently coloured player shot — and inherits the roles, the
forty-slot formation, the stage sequence, the badges, the palette and all 2,200
lines of `rules.json` from the pack it is layered over.
`tests/unit/variants.test.ts` asserts that: the demonstration runs the _same_
`Rules` object as Classic, and the documents that differ between the two variants
are exactly the ones the overlay directory holds.

**One limit worth stating, because it bounds what an overlay can be.** `loadPack`
validates a pack's references _within that pack_, which is what makes
`npm run validate-packs` meaningful per pack and what lets a pack be loaded on its
own. So an overlay can **replace** a self-contained document — a sprite, a sound,
a path that names no sound — but cannot add one that _references_ the base pack's
content: a stage naming Classic's aliens, or a stage sequence naming Classic's
stages, fails its own load. Richer overlays would need the reference pass to run
over the composed variant, and nothing does that today.

**A variant may state a combat order, a starting count, an audio theme, and where it
came from.** Four optional fields exist for the player's variations
([§6](#a-players-variations)), and a shipped document may use any of them:
`stages`, an order for the combat stages stated after every pack — a selection
among stage documents the packs already hold, checked against them, exactly as the
stage-sequence editor's order is — `lives`, the fighters a game starts with, which
must be one of the counts its rules offer (`lives.default` or one of
`lives.options`, through `startingLivesOffered` in `src/content/rules.ts`), as a
game's `SHIPS` row chooses it ([§6](#a-games-own-options)) — `theme`, one of the
audio themes its packs declare, as the `AUDIO` row chooses it — and `derivedFrom`,
the id of the game a document was made from. `derivedFrom` is provenance and
nothing else: the loader does not resolve it, so a document plays the same whether
the game it names is installed or not.

**A variant does not override rules.** There is no mechanism in the schema for
patching a rules field, deliberately: a variant that could nudge individual
numbers would be a difficulty multiplier with a different name, and
[`docs/DESIGN.md`](DESIGN.md#6-configuration-system) section 6 is explicit that
rank selects whole data tables instead. A variant that wants different numbers
ships a pack with a `rules.json` that has them — which is also exactly what
[§4.4](#44-where-a-second-game-plugs-in) says a sibling game does. `lives` is not
an exception: it states no number the rules do not already list, any more than a
preset states a rank they do not declare, and a count they do not offer is
refused naming the field (`variants/x.json` · `lives`). `theme` is not one either:
it names sounds a pack ships, and one its packs do not declare is refused the same
way.

### 4.6 The forge

`docs/DESIGN.md` pillar 3 is that a single sentence becomes a validated content
pack you can play in minutes. Three things make that true today, and one of them is
a refusal:

| What                             | Where                                                                 |
| -------------------------------- | --------------------------------------------------------------------- |
| the procedure                    | `.claude/skills/forge/SKILL.md`                                       |
| what a pack may say, and may not | [`docs/content-guide.md`](content-guide.md)                           |
| the pack it produced             | [`packs/deep-sea/`](../packs/deep-sea/) plus `variants/deep-sea.json` |

The split is the usual one here: the skill is a procedure and names no field, the
guide is a state document whose claims are checked, and neither copies
`src/content/schema.ts`. A schema pasted into a skill is the failure this project
has already fixed in a README, a plan, this document and a pack README.

**`packs/deep-sea/` is the end-to-end proof, and it was proved by playing.** Three
aliens, four flight paths, three stages, four sprites, two sounds and a
twenty-six-slot formation of its own, layered over Classic for the rules, the
roles, the badges and the challenge half of the stage sequence. Its own README
carries the sentence it came from, the measurements, and the two things the forge
got wrong before it got them right.
<!-- check:count deepSea.aliens 3 deepSea.paths 4 deepSea.stages 3 deepSea.sprites 4 deepSea.sounds 2 deepSea.formationSlots 26 -->

![The forged Deep Sea game: chosen from the start-up selector, then played by an autoplay persona](media/m4-forge.gif)

**Two limits shape what a forge can promise**, and both are measured rather than
described:

- **Only the registry's abilities can be composed.** `src/content/schema.ts` lists
  seven ability ids, all seven implemented in `src/sim/abilities/`, each
  validating its own parameters. So an alien can split, shield, teleport, spawn,
  change type and copy the fighter as those modules specify, and a prompt that
  needs anything else an alien might _do_ is refused.
  <!-- check:count schema.abilityIds 7 sim.abilities.implemented 7 sim.abilities.modules 8 -->
- **Passing the validator means the stage was flown, within a protocol.**
  `npm run validate-packs` starts the simulation for every stage every variant
  plays and fails a pack for being unplayable ([§4.7](#47-the-playability-pass)).
  What it measures is a fixed set of seeds and personas, so a forge still reports
  its own numbers: `tests/sim/forged-pack.test.ts` is the worked example — every
  enemy reaching its slot, every dive staying on screen from every slot its alien
  can occupy, the stage being clearable, no run stalling, and one seed giving one
  world — and it holds Deep Sea to measured numbers tighter than the gate's.

**Refusing is a feature of the skill, not a failure of it** — `docs/DESIGN.md`
section 7.5 asks for it — and the reason it has to happen at generation time is
machine-checked. `tests/unit/forge-guard.test.ts` asserts that a world plays
_identically_ whether or not a stage states `modifiers` or `diveRules`, and that an
alien in a role no difficulty row names never launches — and, the other way round,
that an implemented ability does change the world, so the line between the two
cannot quietly move. It used to assert the identity for the two reserved ability
ids as well; with both implemented it pins the reserved list empty and asserts
the opposite for each. Each of the first group validates, passes the gate, and
does nothing —
so a pack that improvised around a missing capability would be indistinguishable
from one that worked until somebody played it. The same file holds every pack,
every variant and every shelf entry to `docs/DESIGN.md` section 2: a scan for the
original's name and for the arcade's own enemy-type words as ids, which is what
makes "original by rule" something neither a prompt nor a submission can argue
with.

### 4.7 The playability pass

`docs/DESIGN.md` section 8 step 2 asks the validator for four checks the schema
cannot make: paths stay on screen, the stage is clearable, no unavoidable bullet
walls, and it finishes inside a time limit. They are the last pass of
`npm run validate-packs`, in `scripts/playability.ts`, and they generalise what
`tests/sim/forged-pack.test.ts` proved over one pack by hand. They fly every entry
on the shelf as well as every shipped game — the pass the shelf's gate rests on
([§6](#the-shelf-other-players-variations)).

**The unit is a stage document as a variant plays it.** A stage runs under a
variant's rules, layered content and rank, so every document a variant's sequence
plays is flown at the first stage number that plays it — under the difficulty row a
player meets it with. Nothing is sampled: every stage of every variant, every slot
of every role. Each flight's stage source answers only the stage being flown, so a
stage that cannot be built is not blamed on the stage cleared before it.

| Check           | What fails it                                                                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entry`         | the fleet cannot be built, an enemy never reaches a slot of its own, the formation never settles, or an entry path strays past the off-screen margin |
| `dive`          | a dive, flown from any slot its role holds and aimed at the fighter's home column, leaves either side or never leaves the bottom                     |
| `finishes`      | the strong persona, with lost fighters replaced, is still on the stage at the time limit on more than two seeds                                      |
| `clearable`     | the mid-tier persona, fighters replaced, clears fewer seeds than the protocol asks                                                                   |
| `bullet-wall`   | the bullets in flight leave no column of the fighter's row alive from any starting position                                                          |
| `deterministic` | a seed flown twice ends on two different worlds                                                                                                      |
| `ordered`       | once per variant: the strong persona does not outscore the mid-tier one over whole games                                                             |
| `personas`      | a variant has stages to fly and no persona to fly them                                                                                               |

Each failure names the variant, the stage number, the document an author would
open — the stage, or the path for a dive — and the reason. The two checks that
need no pilot, `entry` and `dive`, are one function, `checkStructure`, and the pack
manager runs that same function on every list a player composes
([§6](#the-pack-manager-and-the-stage-sequence-editor)). The numbers it rests on
(seeds, time limits, the clear threshold) are `PROTOCOL` in the same file, and the
seeds are fixed strings, so a verdict reproduces on any machine.

Five decisions in it are worth knowing before changing it:

- **Fighters are replaced, because the question is the stage.** With a variant's
  own three, Classic's stage 5 is lost by the strongest persona during the entry, on every
  seed — a fact about the pilot. Topped up, it clears every time; a run that
  still cannot clear is a stage nothing can finish.
- **A variant without personas borrows them** from a variant running the same
  rules document, because a persona's units are that document's pixels and steps.
  Swarm Remix declares none and is flown by Classic's. With nothing to borrow, the
  variant fails `personas` rather than passing unflown.
- **Dives are aimed at the home column.** Aimed at a fighter parked in a corner,
  Classic's own dives overshoot a side by up to 36 px, and the reference does not
  say that is wrong — so the check asks about a path's shape, not about a cornered
  fighter.
- **The wall check is generous to the fighter**: it may start anywhere and take its
  longer step every frame, so a wall it reports is one no pilot escapes.
- **Two stalls in sixteen are a lost duel, not an unfinishable stage.** A stage
  nothing can finish stalls on every seed — the fixture's ledge on 16 of 16 — and a
  strong pilot that loses to a lone diver stalls on a few. Measured over 48 extra
  seeds per stage when the thirteen Classic scripts landed: Classic 0 stalls in
  1,008 runs, Deep Sea 0 in 528, Swarm Remix 6 in 1,008, the astronaut never
  killing a lone drone that flies that pack's dive. That rate predates the thirteen
  scripts — it reached documents that were already shipped, and surfaced when a
  rename redrew their seeds. So `finishes` fails on a third stall, and a tolerated
  one is still named on the variant's report line rather than swallowed. That duel
  turned out to be the pilot walking through the drone's flattened pass to stand in
  the clear column behind it; since it stopped, 480 extra seeds per stage stall
  Swarm Remix 0 times in 10,080 runs, Classic 0 in 10,080 and Deep Sea 1 in 5,280,
  and the threshold stays at two as the floor for a duel any pilot can lose.

What it does not cover: challenge scripts are flown but not path-checked, since
their flyers leave the screen by design; a transform's spawned divers start
mid-dive, out of reach of a slot check; and the wall check is the single fighter's.
Flying every shipped stage measured about fifteen seconds when the pass landed and
about thirty-six once all thirteen Classic scripts did: 53 flights across the three
variants against 37, with Classic's later scripts first flown on harder difficulty
rows. Spore Storm added eleven more — its own three stages and Classic's eight
challenge scripts as it plays them, 64 flights across four variants — and about
six seconds: timed in one process, its flights take 6.1 s against Deep Sea's
6.0 s for the same eleven and Classic's 15.1 s for twenty-one. Mirage added eleven
more on the same pattern — 75 flights across five variants — and timed in one
process on a busier machine took 6.0 s and 8.5 s over two rounds, against Spore
Storm's 6.9 s and 7.0 s and Deep Sea's 6.3 s and 6.7 s. Convoy added one flight
rather than eleven — one stage document and no challenge scripts — for 76 across
six variants. The shipped packs and games are
flown twice per CI run — by its own step and by the test that wraps it, under a
180-second timeout — so a game of this size costs CI about twelve to fifteen
seconds. The shelf is flown once, by the step: the test hands the script an empty
shelf, because what is on it changes with every accepted submission.
`tests/unit/playability.test.ts` pins its thresholds from both edges, and
`tests/sim/validate-packs-playability.test.ts` runs the script over the shipped
tree, which passes, and over `tests/fixtures/unplayable/` layered on Classic,
which loads cleanly and fails for being unplayable.

### 4.8 Deriving a stage from footage

`npm run derive` turns footage of a stage into the content that plays it: the
formation, the entry waves, the entry paths, and the role, hit points and score of
each enemy. A model derives it, and the pipeline checks every answer and sends the
findings back:

```
npm run derive -- --footage docs/media/m4-forge.gif --stage reef-1
npm run derive:score -- .scratch/derive/<run>
```

| Step            | What happens                                                                                                                                                                                    | Where                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| the kit         | the stage's frames at 2x, a contact sheet, the schema, a redacted content guide, platform notes, the base pack, the engine's path sampler and a task sheet, in a directory outside the checkout | `scripts/derive/kit.ts`, `scripts/derive/task.ts`     |
| the model       | the Claude Code CLI, headless, under the login of whoever runs the command; `--model` chooses it, Opus by default                                                                               | `scripts/derive/model.ts`                             |
| the assembler   | the answer becomes an overlay pack on the base pack, enemies named by colour and the supplied documents renamed to match                                                                        | `scripts/derive/assemble.ts`                          |
| the gate        | the loader and the entry checks in process, then `npm run validate-packs` on the assembled tree; its lines go back verbatim                                                                     | `scripts/derive/gate.ts`                              |
| the self-flight | the stage flown with the dives held off, against the points the model says it measured, on the time base it says it used                                                                        | `scripts/derive/self-flight.ts`                       |
| the priors      | every value footage cannot settle must be listed in the answer's `priors`, with what it rests on                                                                                                | `scripts/derive/unobservable.ts`                      |
| the repair      | any finding resumes the same session with all of them, up to `--max-repairs` rounds                                                                                                             | `scripts/derive/pipeline.ts`                          |
| the score       | after the last round, the result against the true stage                                                                                                                                         | `scripts/derive/score.ts`, `scripts/derive/flight.ts` |

A run writes everything to `.scratch/derive/<stage>-<time>/`: each round's prompt,
reply, assembled tree, gate output, self-flight and priors report, the model's
`stream-json` transcript, then `run.json` (tokens, cost, time, and an audit of
every file the model read and command it ran), `score.json` and `report.md`.
`--answer <file>` replays recorded replies through the same loop with no model.

**The kit is blind, and that is checked.** `leakScan` reads every text file in
the kit for the true pack's id and name, its variant's id and name, and the id of
every document it ships that the base pack does not, and `buildKit` fails on a hit.
The guide's redactions are rules that must each match once, so a guide edit that
moves one fails the kit rather than leaking. The kit sits outside the checkout
because a session started inside it is told the repository's status and recent
commits, which name the packs. A repair message is built from the derived tree and
the answer alone, so it cannot leak either (`tests/sim/derive-loop.test.ts`).

**The model is boxed in by the CLI, not by asking.** `--safe-mode` loads no
project instructions, skills or hooks; the toolset is `Read` and `Bash`; and
`--permission-mode dontAsk` refuses every call not allowed in advance. Reads in the
kit need no permission and reads outside it are refused; `Bash` runs text tools
whose paths the CLI checks against the kit, and `node` only as the kit's sampler,
which itself reads no file outside the kit. An interpreter running inline code is
not path-checked, so none is allowed.

**The score is the scouts' benchmark.** Fields are scored exactly, as fixed before
any answer was: aliens, formation rest positions, and wave timing, spacing, flags
and path starts, with an observable variant that leaves out the spacing of a wave
that never applies it. Trajectories fly both stages on one seed and match enemies
by type each step: the visible-only entry error with the dives held off is the
headline, and the dive phase is flown armed. Paths are compared mirror-free, and
mirrored pairs pair-level, because a path authored as the truth's reflection with
inverted flags, or a crossing pair read as not crossing, flies the same curves.
`tests/sim/derive-score.test.ts` holds the harness to the numbers the scouts
published for their recorded answers, which live in `tests/fixtures/derive/`.

Its limits, as built:

- **A footage entry is written by somebody who has seen the truth.** Where a
  clip's stage begins and ends, and which on-screen colour is which enemy's art,
  are hand-measured once in `scripts/derive/footage.ts`, which holds each entry to
  its clip's SHA-256. Two clips have entries, stage 1 of Deep Sea and of Mirage.
- **Only the entry choreography is derived.** Sprites, sounds, dives, fire,
  abilities and the rules are supplied from the true pack, under colour names.
- **The self-flight checks consistency, not truth.** It proves the stage flies
  through the model's own measurements; a mismeasured point fitted exactly passes.
- **The four unobservable classes are the ones the scouts found**: captive slots,
  a lone pair's spacing, an off-screen start, and which side a crossing pair ends
  on. Each is detected from the answer, and the list is not proven complete.
- **Nothing here runs a model in CI.** The tests drive the loop with recorded
  replies, and a live run spends the account's usage at the rate the report
  records.

---

## 5. What is not here yet

Milestone 2 is complete, so nothing below is missing from the game you can play
today — it is the content the pack does not yet author, and the modules the plan
calls for that nobody has written. **Every absence here is checked**: the marker
at the end of each item fails the build on the day the file lands, because a
stale absence list is the failure mode this section is most prone to — a document
describing as deliberately absent something that shipped two merges ago.
[`docs/ROADMAP.md`](ROADMAP.md) is where each of these is scheduled.

- **A game layered over Classic's rules cannot switch off Classic's transform
  attack, or choose what it turns into.** `rules.transform` is the arcade's
  one-into-a-trio attack — not the `transform` ability — and its `types` name three
  of Classic's aliens, so from stage 4, once a stage, Deep Sea, Spore Storm and
  Mirage each turn one of their own drones or wings into three of Classic's
  scourges. In Mirage, whose `transform` ability is a change of type of its own,
  that is the hardest to miss; `packs/mirage/README.md` says how the two are kept
  apart. An
  overlay cannot change a rules field ([§4.5](#45-variants-the-games-this-build-offers)),
  and `docs/content-guide.md` section 7 does not list this among the couplings a
  pack meets; `packs/spore-storm/README.md` has the measurement.
- **No stage is a boss stage.** `boss` is one of the three stage kinds the schema
  admits, and no pack document uses it — what a boss stage would be has never
  been specified ([`docs/IDEAS.md`](IDEAS.md)).
  <!-- check:count classic.stages.boss 0 schema.stageKinds 3 -->
- **Convoy's flagship dives alone, though a document can now say that enemies fly
  together.** A sortie group is a leader and its members, formed at launch and
  keeping one identity for the whole flight, and scoring in both lineages reads one
  in three ways — the members launched with the leader, the members still in flight
  when it dies, and the whole group destroyed with none escaping. All of that is
  built ([§4.4](#44-where-a-second-game-plugs-in)), but `packs/convoy/` declares no
  escorts, so its flagship still dives alone
  ([`packs/convoy/README.md`](../packs/convoy/README.md)). Classic's warden does
  name them (§4.4).
- **Which of Classic's bosses launches is a weighted draw, not the arcade's
  preference for a full escort.** The arcade's boss launcher looks first for a
  boss with two of its three wings free, then one with one, and only then takes
  any boss at all, so a boss with company is chosen over one without
  ([reference](reference/arcade-reference.md#boss-escorts) section 6). The attack
  director picks the warden by the aliens' dive weights
  ([§4.4](#44-where-a-second-game-plugs-in)), and then takes whatever escorts its
  window holds, so a boss launches alone or with one more often than the arcade's
  would once the wings start thinning out. No document can state the preference:
  it is a rule about choosing the leader, and an alien's `dive.escorts` describes
  only who goes with one.
- **There is no pulsing-formation sound.** `formation-settled` is raised on the
  frame the sway passes back through zero and the breathe begins there, which is
  asserted in `tests/unit/formation.test.ts`; the arcade starts its pulsing
  formation tune on that same frame, and `packs/classic/pack.json` binds no sound
  to the event. The second half of acceptance test **M2** is therefore about
  something the pack does not ship yet.
- **The pack manager does not fly a persona.** Its verdict on a list is the
  loader and the structural half of the playability pass, run live; the flown half
  — whether a persona can finish what loads and builds — is left to the gate,
  because it costs seconds per list where the card needs milliseconds
  ([§6](#the-pack-manager-and-the-stage-sequence-editor)).
- **Other players' games reach this build only through a pull request.** A
  variation travels between two players' machines as text, by hand
  ([§6](#carrying-a-variation-to-another-machine)), and onto the shelf as a file
  somebody submits and the captain merges
  ([§6](#the-shelf-other-players-variations)). There is no upload, no account, no
  shared store and no link that carries a game that is not already in the build:
  the page has no server to keep one, and a shelf entry is curated rather than
  posted. Only variations are taken; a whole game — a pack of its own — is not
  accepted from outside the project.
- **An overlay pack cannot reference the base pack's documents**
  ([§4.5](#45-variants-the-games-this-build-offers)). It can replace a
  self-contained document and nothing more, because the loader's reference pass
  runs within one pack.
- **A variant cannot reference another variant's autoplay personas.** Each document
  declares its own, and the forged game's `astronaut` is therefore the same eight
  numbers as the Classic game's rather than a reference to them — the one piece of
  duplication the variant schema has no way to avoid. It is small and visible, and
  a shared-persona mechanism has never been specified.

Two arcade questions are also still open rather than decided, and the game is
built to one reading of each. Both are written down in
`docs/reference/arcade-reference.md` section 11, and both are recorded here
rather than resolved because nothing in `src/` turns on the answer, as they are
in [`docs/ROADMAP.md`](ROADMAP.md#open-questions-this-roadmap-does-not-answer):

- **Whether a challenge stage's second wave keeps four boss-class objects.** It
  changes what a perfect challenge stage pays; the alternative readings are also
  in `packs/classic/stages/README.md`, and switching is one line per challenge
  document.
- **What a collision with an enemy body does beyond killing the fighter** —
  whether it destroys the enemy as well, and whether it scores. Every kill and
  every point the reference traces arrives through the original's _rocket_ hit
  dispatcher and none through the fighter-hit path, so the engine takes the
  negative reading of both: a ram costs a fighter and changes nothing else.
  Switching would be `resolveBodyCollisions` in `src/sim/world.ts` and the
  goldens it moves.

<!-- check:count reference.openQuestions 2 -->

### Three places where the tree departs from the plan

[`docs/DESIGN.md`](DESIGN.md#9-architecture-split-so-crewmates-dont-collide)
section 9 fixes the six directories under `src/` and what belongs in each; it
names no modules, deliberately, and this document is the listing. Three of its
divisions of labour did not survive contact with the code, and the code is what
this document follows:

- **There is no scoring module and no stage module in the simulation.** Scoring
  lives in `src/sim/enemies.ts` and `src/sim/world.ts`, with what a sortie group is
  worth in `src/sim/groups.ts`, because a score is a property of the thing
  destroyed, the group it flew in and the run it happened in rather than a stage
  in a pipeline. Stage resolution is `src/content/stages.ts`, on the content side
  of the boundary, because turning a stage number into documents is content work:
  the simulation is handed a resolved `StageContent` and never learns a pack
  exists.
  <!-- check:absent src/sim/scoring.ts src/sim/stages.ts -->
- **`src/content/` grew past the three modules the plan sketched.** Alongside
  `schema.ts`, `loader.ts` and `registry.ts` there are `rules.ts`, `stages.ts`,
  `variants.ts`, `errors.ts`, and the two pack readers `fs.ts` and `bundle.ts` —
  one for Node, one for the browser, held to each other by a test
  ([§4.1](#41-the-content-pipeline)).
- **There is a seventh top-level directory, `variants/`.** Section 9 lists what
  sits outside `src/` — `packs/`, `tests/`, `docs/` — and a variant does not fit
  any of them: it _composes_ packs, so it cannot live inside one, and
  `npm run validate-packs` treats every directory under `packs/` as a pack. It is
  a sibling of `packs/` for that reason
  ([§4.5](#45-variants-the-games-this-build-offers)). `shelf/` is an eighth beside
  it, for variant documents other players made: a directory of their own is what
  lets a submission be one file in one place, held to rules a reference game is not
  ([§6](#the-shelf-other-players-variations)).

None of the three is a change of plan; the plan remains the source of truth for
scope and milestones.

---

## 6. Settings, and the difficulty preset

[`docs/DESIGN.md`](DESIGN.md#6-configuration-system) section 6 has three
configuration layers: engine rules, content packs, and the player's settings. The
third is in, as `src/ui/settings.ts` and the menu in `src/ui/menus.ts`, and the
whole of what is interesting about it is the boundary with the first.

**Nothing in the settings is a number the simulation steps.** The eight values are
the chosen game, the difficulty **preset id**, the autoplay **persona id**,
volume, mute, the CRT option, the control scheme, and the games the player has
made, each a whole variant document ([below](#a-players-variations)). Where each one
arrives:

| Setting      | Applied by                                                                     |
| ------------ | ------------------------------------------------------------------------------ |
| `variant`    | which game `src/ui/flow.ts` builds every world from, shipped or the player's   |
| `difficulty` | a preset id → a rank → the rules layer's own tables                            |
| `autoplay`   | a persona id → the pilot the flow hands the controls to ([§7](#7-autoplay))    |
| `volume`     | `Synth.setVolume`, on the one master gain every effect and jingle goes through |
| `muted`      | `Synth.setMuted`, on the same master gain                                      |
| `controls`   | the keyboard map handed to `createKeyboardInput`, one of three schemes         |
| `crt`        | `Display.setFilter` with the scanline filter from `src/render/crt.ts`          |
| `variations` | the player's own games, listed after the shipped ones and played as written    |

<!-- check:count ui.controlSchemes 3 -->

The menu shows at most one row per setting, plus the rows that act on games —
`PACKS`, `STAGES`, `NAME`, `DELETE`, `EXPORT` and `IMPORT` — and seven are shown
only when there is something to choose: `GAME` needs more than one game,
`AUTOPLAY` needs a game that declares personas, `STAGES` and `IMPORT` need
something to compose with — which the browser always has, and a flow built in a
test may not — and `NAME`, `DELETE` and `EXPORT` need the chosen game to be the
player's own variation, because a shipped game is neither renamed, deleted nor
exported: every machine running this build already has it.
<!-- check:count ui.settingsRows 13 -->

**The difficulty preset does exactly one thing: it chooses the rank.** It is not a
multiplier and there is nowhere in the shape to make it one. A preset is an id, a
label and a rank id; `rankFor` in `src/content/variants.ts` turns the setting into
a rank, and `src/content/rules.ts` resolves that rank into whole data tables. The
rank reaches **both** halves of what section 6 says a rank selects — the per-stage
difficulty rows and the entry-wave script sequence — because the flow passes it to
`createWorld` _and_ to `createStageSource`; a preset that reached only the world
would apply half of it. On Classic both halves are visible: EXPERT is rank D, which
plays script row 7 as stage 4 where ARCADE's rank A plays row 4. `tests/unit/variants.test.ts` asserts the resolved row is
_identical_ to the rank's own row rather than merely different between presets,
which is the assertion a multiplier would also pass.

A preset the active variant does not offer resolves to that variant's default
rather than throwing. A settings document outlives the build it was written
against, so an id from another game — or a variant that is no longer installed —
has to read as "use the default".

### One high-score table per game

A score is comparable only with scores from the same game, so each game on the list
— a shipped one, a shelf entry or a player's variation — keeps its own table, keyed by its id.
`HighScoreBook` in `src/ui/highscores.ts` holds them all in one stored document
under the same key the single table used, and hands each game an ordinary
`HighScoreBoard`, so ordering, insertion and the tie rule are one implementation.
The flow's `highScores` is the **chosen** game's table, and a run is filed in the
table of the game it was started on. A variation set aside — one that will not load,
so the game it was made from plays in its place — still files in its own table: a
variation's score never reaches a reference game's table by any path. A game with no
table yet starts from `DEFAULT_HIGH_SCORES`, as the one table did, and the attract
title card reads the chosen game's name rather than one name for every game.

Deleting a variation deletes its table, and the delete card says so
(`ITS HIGH SCORES GO TOO`): the next variation made from the same game can be given
the same id, and must not inherit a table from a game that no longer exists.

**A table stored before this names no game, and which game set each score cannot be
told** — every game the build offered shared it. It is carried, whole, to the first
game on the list (`carryTo` in `src/main.ts`): CLASSIC, the game a cabinet boots on
and the only game there was until the selector existed. Scores set on another game
after the selector shipped are counted as CLASSIC's by that, and nothing can tell
them apart now. The book writes its new shape straight back, so the carry happens
once. `tests/unit/highscores.test.ts` holds the book; `tests/unit/variations-flow.test.ts`
plays a run on a variation through the flow and checks CLASSIC's table is untouched.

**Settings persist the way high scores do, and degrade the same way.**
`src/ui/storage.ts` holds the one `KeyedStorage` both use: two methods over a
string, neither of which may throw. `localStorage` is not available in every
browser state — a private window, blocked site data, a cookie policy that makes
the property access itself throw — so the browser implementation catches on every
path, including the construction-time probe, and falls back to an in-memory store
that behaves identically for one session and reports `persistent: false`. The
settings screen says so when it is session-only.

**The menu applies nothing.** A row that changes calls `write` with a patch and
stops; what a changed setting _does_ belongs to whoever owns the synth, the
keyboard and the sprite sheet, which is `src/main.ts`. So there is one place a
setting has consequences, and the menu is testable on the Node environment with no
DOM like everything else in `src/ui/`.

**And `src/main.ts` asks which game is in force rather than assuming.** The flow
starts on the _remembered_ variant, which is not the first one in the list, and
`onVariantChange` reports a **change** — which starting on one is not. So the
presentation is built by calling `applyVariant(flow.variant)` once at boot and
again from that callback, and `applyVariant` is the only thing that may build one:
a second builder is a second answer to which game this is. Two answers is exactly
what shipped — a refresh onto Deep Sea ran a Deep Sea world under Classic's sheet,
and every enemy drew as a flat placeholder square.

That failure was invisible to a suite that asks the page what it thinks, because
the page thought correctly about all of it. Two things close it. `src/render/scene.ts`
no longer treats "no sheet" and "a sheet without this sprite" as one case: the
first is the documented art-free fallback, the second can only be a sheet and a
world from different variants and throws `SceneSheetMismatchError`. And
`tests/e2e/variants.spec.ts` reads the **canvas** after a reload onto a remembered
variant and requires none of `scene.ts`'s three placeholder colours on it — a
pixel assertion rather than a state one, which is what this suite was missing.
`tests/unit/scene.test.ts` holds both halves, including that no shipped pack
palette declares a placeholder colour, so the pixel test cannot quietly stop
meaning anything.

![The same Deep Sea run after a refresh: placeholder squares, then the pack's own art](media/deep-sea-remembered-variant.gif)

![The start-up selector, then the settings menu changing the difficulty preset](media/m3-variants.gif)

### The pack manager and the stage-sequence editor

The settings card's last two rows each open a card of their own: `PACKS` the pack
manager and `STAGES` the stage-sequence editor, both in `src/ui/packs.ts`. Left or
right on the row opens it — those are the keys that change a row, and a list is
changed on its own card — and on both cards up and down move, left and right change
the row under the cursor, **Enter** keeps and **Esc** cancels, in the voice every
card speaks ([below](#working-a-card)). Each is a phase of `src/ui/flow.ts`, for
the reason every card is.

![The pack manager and the stage-sequence editor: Deep Sea mixed in, a list refused, a Classic script ordered first and played](media/m3-pack-manager.gif)

**The pack manager lists every installed pack, and the value is the layer.** The
rows stay in a fixed order; a pack that is on reads its place in the layering — `1`
is the base, the highest number wins, which the card says under the list — and one
that is off reads `OFF`. Switching a pack on puts it **on top**, so order is chosen
by switching a pack off and on again. Each row's note says what the pack brings:
whether it ships rules, and how many stages.

**The stage-sequence editor orders the combat stages.** Its first row, `ORDER`,
reads `OWN` — the packs' own order at the rank in force, drawn dim — or `MINE`. Each
row below cycles through every combat stage the composed packs hold, then empty;
an emptied row stays on screen until the order is kept, and the `+` row appends.
Each row's note says which stage number it plays as, because the challenge stages
take their own numbers and the third row is not stage 3
([`docs/content-guide.md`](content-guide.md) section 7.5). A kept order is stated
after every pack, so it is the combat half at **every** rank and cycles whole once
past its end. The challenge half and the rules' challenge cadence are not the
player's to reorder: a challenge script's flyers leave the screen by design, so in
a combat slot it would be a stage that ends itself, and the loader refuses one.

**What keeping does depends on whose game it is**, and both cards say which under
the list. Over a shipped game they read `KEEPING MAKES A NEW GAME`: **Enter** on a
changed draft opens the naming card, and only a named draft is kept — as a new
variation, chosen, with the shipped game left as it ships one row up the list.
Over a variation they read `KEEPING CHANGES YOURS`, and **Enter** writes the draft
into its document. Keeping the game's own list changes nothing and makes nothing.
The variant in force is what every world, the attract demo and the sprite sheet
in `src/main.ts` are built from: a mix of Classic and Deep Sea draws the reef
stages in Deep Sea's art, which `tests/e2e/packs.spec.ts` reads off the canvas.
[Below](#a-players-variations) is the whole account of a variation.

**A card refuses at the point of choosing.** Every change is judged at once and the
verdict is on the card under the list: a green `LOADS AND BUILDS`, or a red
`WILL NOT LOAD` or `UNPLAYABLE` with the reason on the two lines under it. **Enter**
on a refused draft keeps nothing, and the headline gains `NOT KEPT` so the press is
seen. The draft itself may pass through a refused list — switching the base pack
off on the way to another is one — so only keeping is refused, never a press.

**The verdict is two of the gate's checks, run live, and not the third:**

| Question               | Whose check                                                                  | On failure     |
| ---------------------- | ---------------------------------------------------------------------------- | -------------- |
| Will it load?          | `resolveVariant` in `src/content/variants.ts` — the two passes of the loader | refused        |
| Will its stages build? | `checkStructure` in `scripts/playability.ts` — `entry` and `dive`            | refused        |
| What is it coupled to? | `findCouplings` in `src/content/couplings.ts`                                | said, not kept |

`resolveVariant` is the variant document with its `packs` replaced, so a list is
refused for exactly the reasons a document naming it would be. What the card does
not run is the flown half of the pass — `finishes`, `clearable`, `bullet-wall`,
`deterministic` and `ordered`. Measured over the shipped packs under the Classic
game when the editor landed, the whole pass took 7.6 seconds for Classic with Deep
Sea and 24 to 27 for the mixes that keep Classic's twenty-one stages; the
structural half took 11 to 128 milliseconds, which is a verdict on every keypress.
So the accepted word is `LOADS AND BUILDS` rather than "playable", and the cost is
real: a list whose stages build and settle but that no persona could finish is
accepted. `tests/sim/pack-manager-cost.test.ts` holds that in place with the
fixture's `ledge` — accepted by the card, refused by the gate — so the day the card
starts flying personas that test says so.

**The couplings are said, not refused.** `src/content/couplings.ts` finds the four
of [`docs/content-guide.md`](content-guide.md) section 7 that the documents alone
show: a role no difficulty row names never attacks, a formation whose axes do not
match the breathe table breathes unevenly, a fleet smaller than the rules' own
pack's turns bombing continuous sooner, and a formation with captors and no captive
slot never captures. Each loads, passes the gate and plays, so each is a line under
an accepted verdict rather than a refusal. With the shipped packs one of them
appears: the reef stages launch twenty-six enemies under thresholds written for
Classic's forty — `BOMBS GO NONSTOP AT 6-14`, `LEFT OF 26, NOT OF 40` — on every
list that plays them, the Deep Sea game's own included.
<!-- check:count content.couplingKinds 4 -->

**A stored variation that no longer loads is set aside, not repaired.** A settings
document outlives the packs it named, so a variation naming a pack this build
does not install — or an order naming a stage its packs no longer hold — plays the
game it was made from, as shipped, whole: the `GAME`, `PACKS` and `STAGES` rows
read `YOURS WILL NOT LOAD`, the pack card shows the missing pack as a row reading
`MISSING` with the reason under it, and the document keeps the list for the day it
loads again. Switching a pack off can strand a stored order; that list may still be
kept, and its verdict says `CLEARS YOUR STAGE ORDER` before **Enter** does it.

`tests/unit/packs.test.ts` holds the two cards' shapes, `tests/unit/compose.test.ts`
the judge against the shipped packs and `tests/fixtures/unplayable/`,
`tests/unit/couplings.test.ts` each coupling against a pack built to have it, and
`tests/unit/pack-manager-flow.test.ts` the whole story through the state machine.

### A player's variations

The captain asked whether a player's changes persist, and whether they could break
a reference game. They persist; they cannot. **A shipped game plays as it ships
whatever is stored**, and it does so structurally rather than by the player knowing
how to put it back: every edit a player keeps is a game of its own — a
_variation_ — and nothing stored is ever composed over a shipped one.

![The player's variations: a migrated override on the selector, the pack card over a shipped game, the naming card, the settings over a variation, the delete card, and a refused list](media/m3-variations.png)

**Every game on the list is a variant document.** The shipped ones are
`variants/*.json`, bundled into the page and never written. The player's are the
same shape, kept in the settings document's `variations`. `src/ui/compose.ts` is
handed documents, and a shipped game's own document — recognised by identity —
comes back as the variant the build loaded without being judged; anything else is
judged. So choosing CLASSIC after making three variations of it is the very
`ResolvedVariant` the build loaded, which `tests/unit/variations-flow.test.ts`
asserts by identity and `tests/e2e/variations.spec.ts` reads off the canvas.

**A variation is a copy of a variant document, by choice.** `deriveVariant` in
`src/content/variants.ts` copies the shipped game's document — presets and
personas included — and gives the copy its own `id`, `name` and `derivedFrom`, the
pack list and stage order the player chose, and nothing else: the shipped game's
`description`, selector `order`, `demonstration` mark and `author` are claims about it and are
not copied. A delta stored against its base would be smaller and would follow the
base's later changes, but it would be a second kind of game with its own rules for
loading it, and it could not be handed to anyone. As a whole document, a
variation, a forged game and a shipped game are one concept: one schema, the same
two loader passes, and a variation could be dropped into `variants/` as it is.

**`derivedFrom` says where a game came from, and is never followed.** A variation
keeps the presets and personas it was made with when the game it came from changes
in a later build, and plays the same when that game is not installed at all. What
does reach it is its packs, named by id, so a fix to the Classic pack is a fix to
every variation that layers it. The front end reads `derivedFrom` to say where a
game came from (`YOURS, FROM STAR SWARM`, under the selector and the `GAME` row),
and to choose what plays in its place when it will not load.

**A variation is validated exactly as any variant is, and refused the same way.**
It passes the pack manager's judge: `resolveVariant` — the two passes of
`loadVariants`, over the one document, with the duplicate-id rule held against
the shipped games — then `checkStructure`. There is no second, weaker path: a
draft that fails is refused on the card before it can be named, and a stored
variation that stops loading is [set aside](#the-pack-manager-and-the-stage-sequence-editor),
still listed and still deletable. Judging measured 10 to 65 milliseconds per
shipped mix when variations landed, so a stored variation is judged when it is
chosen or the selector's cursor reaches it, not when the list opens; the selector's
line for a refused one reads `YOURS WILL NOT LOAD`.

**Naming, finding and deleting one.** Two cards, in `src/ui/variations.ts`, worked
like every other ([below](#working-a-card)):

| Card   | Opened by                                                    | Worked with                                                                                                                                         |
| ------ | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| naming | **Enter** on a changed draft over a shipped game; `NAME` row | every direction spins the letter under the cursor; **Enter** takes it, or on `END` keeps the name; **Esc** steps back a letter, or leaves with none |
| delete | the `DELETE` row                                             | every direction walks `KEEP` and `DELETE`, opening on `KEEP`; **Enter** takes; **Esc** goes back                                                    |

Naming is initials entry at a different length: up to fourteen characters, the
settings card's value column, from `A`–`Z`, `0`–`9`, space, `-` and `.`. It opens
on a name — `STAR SWARM 2` for a new game — with the cursor on `END`, so **Enter**
keeps it, and cancelling a new game's name goes back to the card it was made on
with the draft intact. An empty name is refused, and so is another game's:
two `STAR SWARM` rows would leave the reference indistinguishable from a copy. The
selector lists variations after the shipped games and the shelf, each marked `+`
and explained by a `+ YOURS` legend, in a window of eight rows that scrolls. Deleting chooses
the game the variation was made from.

**A settings document from the build before is migrated once.** Version 1 of the
document kept one pack list and one stage order per shipped game and composed
them over the game itself — which is what made CLASSIC play the player's Classic.
Version 2 has no such slot. On the first run after the change,
`createSettingsStore` reads a version 1 document, turns each override into a
variation of the game it was stored against — copied from that game's document,
named as a new one would be, and chosen if that game was the one playing — and
writes version 2 straight back. Nothing reads or writes the old tables after that
read, and an override that no longer loaded is migrated anyway and lands set
aside, so nothing a player made is dropped. A tab of the earlier build left open is
the one thing that can undo it: that build reads version 2 as no settings, and
writes version 1 over it on its next change.

`tests/unit/settings.test.ts` holds the stored shape and the migration,
`tests/unit/variations.test.ts` the two cards, `tests/unit/variations-flow.test.ts`
the whole story through the state machine, and `tests/e2e/variations.spec.ts`
plays it in a browser: edit CLASSIC, name the result, play CLASSIC as shipped,
keep two, reload and find both, delete one, and be refused one that cannot work.

### Carrying a variation to another machine

**The text is the document.** The `EXPORT` row, on a variation, opens a card that
puts the variation's stored document in a text box as JSON, two-space indented
with a closing newline — the way `variants/<id>.json` is written. There is no
envelope, version field or checksum: an exported variation and a shipped variant
are the same kind of thing, and the `IMPORT` row reads a file from `variants/`
exactly as it reads an export. `src/ui/exchange.ts` holds the text and both cards.

**The text travels through a text box, because that is what every browser has.**
The page has no server, and a canvas cannot hold text a player can select. So while
either card is open, `src/ui/text-port.ts` puts a real `<textarea>` over the bottom
of the screen: read-only and already selected on the export card, so one `CTRL+C`
copies it, and empty and focused on the import card, so one `CTRL+V` pastes into
it. **Enter** on the export card also writes the clipboard, where the browser
allows a page to, and the card says `COPIED TO THE CLIPBOARD` or, where it does
not, `SELECT IT AND COPY IT`. Reading the clipboard is not used — some browsers
never grant it to a page — and a file would need a picker the keyboard cards cannot
drive. Between machines the text goes by email, chat or a note: no tool the player
does not already have. The box has no keys of its own: the keyboard listens on the
window with its bindings, so **Enter** and **Esc** work the card, and a bound key
typed in the box is not typed into it. Pasting is a chord no binding claims.

| Card   | Opened by        | Worked with                                                                                                                       |
| ------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| export | the `EXPORT` row | **Enter** copies the text to the clipboard; **Esc** goes back                                                                     |
| import | the `IMPORT` row | paste into the box, and the card judges it at once; **Enter** keeps a game that loads, through the naming card; **Esc** goes back |

**An import is untrusted, and passes exactly what any variant passes.** The card
reads the text only as far as being a document — within 65,536 characters, JSON, an
object — and hands it to the composer: the loader's two passes with the
duplicate-id rule held against the shipped games, then the structural half of the
playability pass. A document naming a pack this build does not install is refused
there with `PACK <id>` and `IS NOT INSTALLED HERE`; one carrying a shipped game's
id with `A SHIPPED GAME HAS ITS ID` — and so is a file from `shelf/`, whose game is
already on the list under that id; one with a field no variant document has as
the schema refuses it. The verdict is on the card before **Enter**, and **Enter**
on a refused one does nothing. Unlike a stored variation, which is kept and set
aside when it stops loading, an import that does not load is never written.

**An import never takes the place of a game the player has.** An imported id that a
stored variation already has is replaced by a fresh one before it is judged, so
nothing is written over. And every import is kept through the naming card — opening
on the name the document carries, with `SHARED WITH YOU AS TEXT` under it — which
refuses a name another game already has, shipped or the player's. Cancelling the
name goes back to the import card with the text still in the box. A kept import is
chosen, and the settings cursor lands on `GAME`.

`tests/unit/exchange.test.ts` carries a variation between two cabinets through the
state machine and holds every refusal above, and `tests/e2e/exchange.spec.ts` does
it in a browser through the real box: make a variation, export it and read it back
off the real clipboard, clear `localStorage`, paste it with `CTRL+V`, keep it, and
play it; and be refused one naming a pack this build does not install.

### The shelf: other players' variations

**A shelf entry is a variant document, other players', published with the build.**
It is the text an `EXPORT` card writes, saved as `shelf/<id>.json` with its `id`
made the file's name and an `author` added — nothing else is written by hand, and
there is no other store, upload or account. `src/ui/shelf.ts` loads the directory
with the loader every variant goes through (`resolveVariant`, under the group
`shelf`, so a failure names `shelf/<id>.json`), then holds each entry to the rules a
reference game is not asked, because nobody outside the project writes one of those:

| Rule                                                                                         | Why                                                                                           |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| its `id` is no reference game's, and not `<id>-<number>`                                     | its high-score table is keyed by it, and that is the shape the game gives a player's own game |
| it names its `author`, in up to 21 characters the pixel font draws                           | the game list credits it, `BY` and the name, on a line twenty-four cells across               |
| its `name` is one the naming card could spell, and no other game's                           | the rule the naming card already holds a player to                                            |
| its `derivedFrom` names a game this build offers — a reference, or another entry still on it | what it changes is measured against that game                                                 |
| it changes something from that game                                                          | a copy of a reference is not a variation of it                                                |

**What an entry changes is derived, never written.** `shelfChanges` compares the
entry with the game it names — packs, stage order, starting ships, audio theme,
difficulty presets and autoplay personas, each as it plays rather than as it is
written, so stating the rules' own count changes nothing — and the shelf page and
the gate's report say what it found, in a sentence each. An entry cannot describe
itself as something it is not.

![The shelf page beside the game: an entry, who made it, what it changes, and PLAY](media/shelf-page.png)

**The shelf is a page, and a group on the game list.** `shelf.html` is the build's
second page (`vite.config.ts` names exactly two), filled by `src/ui/shelf-page.ts`
from the same readers and loaders `src/main.ts` runs, every string set as text
rather than markup because it is somebody else's. Each entry's **Play** is a link
to the game with that entry chosen, `./?game=<id>`: `src/main.ts` writes the choice
into the settings before the flow boots, as choosing it on the list would, and then
takes it out of the address, so a refresh after choosing another game does not
choose this one again. A link naming no game on offer chooses nothing. On the game
list an entry is listed after every reference game and before the player's own,
marked `=` and explained by a `= SHELF` legend — `* DEMO  = SHELF  + YOURS` when
all three kinds are on it — with `BY` and its maker under it when the cursor is on
it.

![The game list opened from a shelf entry's Play: DUSK PATROL marked =, its maker under the list](media/shelf-game-list.png)

**An entry plays as its document says, and nothing it says reaches a reference
game.** It is one of the games the flow is handed, read-only like a reference: an
edit to one on a card makes a new variation of the player's own, derived from the
entry and without its `author`, and the entry is left as published. It has a
high-score table of its own. An import of its text is refused, its id being taken.
`tests/unit/shelf.test.ts` holds the rules, the changes and all of this through the
state machine, and `tests/e2e/shelf.spec.ts` follows a page's **Play** into the game
and plays the entry.

**One entry never takes anything else down.** The reference games are loaded as
they always were — errors or games, never both, because a malformed shipped game is
a build that must not boot. The shelf is loaded after them, entry by entry, and an
entry that does not load in the browser is left off the list and said in the
console; `window.starSwarm.shelfRefused` is what a test reads to see it is empty.

**The gate is the one every game passes.** `npm run validate-packs` judges the
shelf as its fifth pass, after the variants it is judged against, and flies every
entry in its sixth — the playability pass ([§4.7](#47-the-playability-pass)), in
the same call as the reference games so that an entry declaring no personas borrows
them. CI runs it before the test suites, because the unit suite imports the bundled
content and a shelf file that is not even JSON would otherwise fail there first,
under a name a submitter is not sent to. So a submission that does not load, names
something this build does not have, or does not play is refused on its own pull
request, with the file, the field and the reason. `tests/sim/shelf-gate.test.ts`
runs the real script over a tree made for it: a variation of Convoy that plays
passes and is flown, one whose strongest persona was swapped for a beginner loads,
builds and fails `ordered`, and one naming a pack nobody installed is refused
before anything flies.

**A submission from outside the project is one variation and nothing else.**
`scripts/shelf-submission.ts` is a step of the same CI job, on pull requests: one
whose author GitHub calls anything but `OWNER`, `MEMBER` or `COLLABORATOR`, and
which touches `shelf/`, may add or change entries there and nothing more — not a
pack, not the code, not the directory's README, and it may not take an entry off.
So a whole game offered with a shelf entry is refused before anybody reads it.
[`CONTRIBUTING.md`](../CONTRIBUTING.md) is the way in, written for someone who has
never seen the project, and [`shelf/README.md`](../shelf/README.md) is the rules an
entry is held to.

Three limits, measured or stated rather than hoped about:

- **The gate guards against mistakes, not malice.** A pull request's checks run the
  workflow it carries, so one that rewrites `.github/workflows/ci.yml` can leave the
  scope step out — and shows that file in its diff.
- **A first-time contributor's checks wait for a click.** The repository asks for
  approval before running workflows for first-time contributors, so the first
  submission from anyone runs its gate only once a maintainer presses GitHub's
  **Approve and run**. That is a setting of the repository, not of this tree.
- **Every entry is flown in full.** An entry made from Classic plays Classic's
  twenty-one stage documents, and the gate flies all of them again however little
  the entry changes: the one entry the shelf shipped with took the gate from 76
  flights to 97, and one run of it on a busy laptop from 97 seconds to 119. Nothing
  the gate measures is shared between a reference and its variations, so a long
  shelf is a slower gate, entry by entry.

### A game's own options

**Each game has a card of its own, reached from the game.** **Up** or **down** on a
game's attract screen — the two keys the fighter never reads — opens it over the
demo, headed with the game's name (`STAR SWARM OPTIONS`), and **Esc** goes back to
that attract screen. It is `src/ui/options.ts`, the `options` phase of
`src/ui/flow.ts`, and the title card's third line says it is there:
`U/D OPTIONS`. No input action was added for it; up and down are the two already
appended for the cards ([below](#working-a-card)).

![A game's own options: CLASSIC's attract card naming U/D OPTIONS, its card on its own three ships, five ships drafted with their bonus line, the naming card, the new game's card saying keeping changes it, and that game started on five](media/m3-game-options.png)

**Every row is a field the game's variant document already selects**, so the card is
a view onto that document and holds no setting of its own:

| Row     | What it reads                     | What changing it does                                                                                |
| ------- | --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `SHIPS` | the fighters a game starts with   | steps through the counts the game's rules offer, wrapping, and says the bonus ships each one selects |
| `AUDIO` | the theme the game plays, by name | steps through the audio themes the game's packs declare, wrapping, and says each one's own line      |

**`SHIPS` is the variant's `lives`** ([§4.5](#45-variants-the-games-this-build-offers)),
so it offers exactly what the rules list — Classic's two to five, default three;
Convoy's two, three or five — and nothing in between or beyond. A count is not only
a longer game: the rules resolve a different extra-life award for it
(`resolveExtraLifeAward`), the arcade's own behaviour, so the note under the row is
that award — `BONUS 20K 70K EVERY 70K` on Classic's three, `BONUS 30K 120K EVERY 120K`
on its five. The count reaches every world the flow makes for the game, the attract
demo's included, and the playability pass flies a variant on its own count too.
Where the rules list one count, the row is dim and says `THE ONLY COUNT IT OFFERS`.

**`AUDIO` is the variant's `theme`**, and offers only what a pack declares. A pack
manifest may name **audio themes** (`themes`) and which of them is its
`defaultTheme`; a theme is a name, a line, and a map from sound id to sound id —
the sounds it plays _in place of_ the pack's own. Wherever a `sounds` binding or a
`music` cue names a sound a theme replaces, the replacement plays; the bindings
and cues themselves never change, so a theme cannot silence an event or give a
silent one a sound, and it needs nothing from the audio layer. `themedSounds` in
`src/content/themes.ts` is the one place a theme is applied, and `src/main.ts`
hands its map to the effect and music channels when a variant comes into force.

**The shipped sound is the default, exactly.** Each declaring pack's default
substitutes nothing, and with no theme chosen `themedSounds` returns the
registry's own sound map — the same object — so a game that chooses no theme hands
the audio layer what it did before themes existed. `tests/unit/audio-themes.test.ts`
holds every shipped game's default to that, event by event; a shipped document that
chooses a theme ([§4.5](#45-variants-the-games-this-build-offers)) plays that theme
instead, as a player's variation does.

Two packs declare a second theme. **Classic** offers `ARCADE`, its own sounds, and
`DUSK` (`packs/classic/sounds/dusk/`): sine and triangle voices only, about an
octave lower, with slower, softer envelopes and its own jingles in D minor.
**Convoy** offers `CONVOY` and `GRIT` (`packs/convoy/sounds/grit/`): sawtooth voices
in a lower register, its jingles in A minor, and longer, lower noise bursts. Those
are descriptions of their values; whether either sounds good is the captain's
call, and nobody had heard them when they shipped. Themes compose like the rest of
a manifest — merged per id, the last stated default winning — so every game
layered on Classic offers `ARCADE` and `DUSK` too. Because a theme substitutes by
sound id in the composed registry, an overlay's sound under one of Classic's ids
is replaced in `DUSK` like Classic's own, and an overlay's sounds under new ids
play in every theme.

**It is worked as the pack manager is, because it edits the same document.** The
card holds a draft, judged as it changes by the same composer — the loader's two
passes and the structural half of the playability pass — so a count is refused on
the card for exactly what a document in `variants/` stating it would be. **Enter**
keeps. Over a shipped game that makes a new game: the card says
`KEEPING MAKES A NEW GAME`, the naming card comes next and refuses the shipped
game's own name, and the result is a variation carrying `lives` or `theme` — the shipped game
starts on its own count as before, and choosing it again is the very variant the
build loaded. Over the player's own variation the card says `KEEPING CHANGES YOURS`
and writes the count in place; stepping back to the rules' default removes the field
rather than stating it, and stepping back to the packs' default theme removes
`theme` the same way. Keeping the count and theme the game already has makes
nothing. A count a document states and its rules do not offer — an imported one,
say — is refused as `SHIPS 99` / `ITS RULES DO NOT OFFER IT`, and a theme its packs
do not declare as `AUDIO <id>` / `ITS PACKS DO NOT HAVE IT`.

**What the card does not expose is as deliberate as what it does.** No scoring value
appears on it, and neither does any other rules number: a count the rules list is a
selection, as a difficulty preset's rank is, where a point value would be a number of
the player's own. Difficulty and autoplay stay on the settings card, where they are
the player's — one preset id and one persona id across every game — rather than a
game's. And **every game keeps its own high-score table**, so a run of a five-ship
variation never lands in the table of CLASSIC as shipped ([below](#one-high-score-table-per-game)).

A flow built with nothing to compose with — a test of the machine on its own — opens
no options card, exactly as it opens no pack card. `tests/unit/options.test.ts` holds
the card, `tests/unit/options-flow.test.ts` the whole story through the state machine
— including that every shipped document is byte-identical after a variation is made
from one — and `tests/e2e/options.spec.ts` plays it in a browser.

### Working a card

Twelve cards wait on an answer — the selector, the settings, the pack manager and
the stage-sequence editor, the naming, delete, export and import cards, a game's
options card, the pause card, the exit card and initials entry — and they are
worked with one scheme, held in `src/ui/keys.ts`:

| Key     | On every card                                                  |
| ------- | -------------------------------------------------------------- |
| `U/D`   | move between rows, wrapping                                    |
| `L/R`   | change the value of the row under the cursor                   |
| `ENTER` | take what is highlighted; fire does the same, and is unnamed   |
| `ESC`   | back: close the card, step back a letter, or climb to the list |

It replaced three that disagreed. Fire used to step to the next row on the
settings screen and choose a game on the selector; Return closed the settings and
committed the exit card; and there was no way to the row above except round every
other one, because nothing was bound to the vertical arrows at all. Each card's
hint was true, and a player who learned one card was misled by the next.

Four decisions inside it:

- **`up` and `down` were appended to `ACTIONS`**, taking bits 128 and 256.
  `src/engine/input.ts` explains why the list is append-only; every golden in
  `tests/sim/golden/` reads back unchanged, and `tests/unit/input.test.ts` reads a
  log written before the two existed as holding neither. Nothing in `src/sim/`
  reads them, and in a live game they are not a takeover of autoplay.
- **A card with one line of choices answers every direction.** On the selector,
  the exit and delete cards, initials entry and the naming card up does what left
  does and down what right does, so no direction is ever a press that does nothing.
- **Enter and fire mean one thing everywhere: take.** On the selector that now
  lands on the chosen game's attract screen rather than in play — the selector
  used to play on Enter and go to attract on fire, which is the disagreement this
  exists to remove — and on initials entry it takes one letter rather than the
  whole entry. The help names Enter and never fire, because fire is Space in two
  control schemes and Z in the third.
- **The exit key takes nothing on any card.** It opens the exit card and cancels
  it, which is the double-tap rule [above](#pause-and-the-way-out); `cardPress`
  leaves it out of the scheme altogether so it cannot be folded into "take".
- **Esc is back on every screen, and the selector is the top.** The attract screen
  was the one exception — Esc there went _forward_ into the settings, its only way
  in — and is not any more: it climbs to the selector, whose last row is
  `SETTINGS`, and on the selector Esc does nothing, which its help line says
  (`ESC NOTHING ABOVE THIS`). The settings close back onto that row. A build with
  one game has no selector, so there Esc from attract opens the settings: a list of
  one game and a `SETTINGS` row would be a screen to dismiss, and its one useful row
  is the settings. A finished run stays in its game, on that game's attract screen;
  only Esc climbs.

**The control scheme narrows `up` and `down` with `left` and `right`**, so on the
WASD scheme the card is worked with W, A, S and D and the arrows do nothing — one
set of keys rather than half of two.

Each card's help is a list its draw function iterates, built with `keyLine`: a key
from the one vocabulary, a space, and what it does **on this card**, pairs three
spaces apart. `tests/unit/keys.test.ts` reads every card's list, requires each
pair to start with a key from that vocabulary, refuses `FIRE`, `SPACE` or `START`
on any of them, and fits each line to its card in characters the font has.

**The attract screen speaks the same voice.** It is not a card — nothing on it has
a cursor — but it is where a player first reads the keys, and three changes had
each written to it in their own words. Its title card is now four `keyLine`s
(`attractKeys` in `src/ui/attract.ts`): moving and firing, pausing and leaving,
this game's options — `U/D OPTIONS` — and the way back — `ESC GAMES, SETTINGS`,
or `ESC SETTINGS` in a build with one game, where that is what it does. The blinking prompt under both attract cards is
`ENTER START`, the only place the screen says how to start. It is also the one
screen that names the fire key, because it teaches the game rather than a card,
so it names the key the player's own control scheme binds: `SPACE`, or `Z` on
WASD. The persona tag in the bottom band is a caption and is spaced like the
cards' captions, `AUTO NORMAL` beside `SCORE 2860`.

---

## 7. Autoplay

The cabinet can play itself, as one of several named **personas**, so that the game
can be watched rather than played. `beginner`, `normal`, `expert` and `astronaut`
ship with the Classic game, and the forged Deep Sea game, Spore Storm, Mirage and
Convoy declare two each — twelve across the build, because a persona belongs to the
variant it plays and there is no way for one document to reference another's.
<!-- check:count autoplay.classicPersonas 4 autoplay.forgedPersonas 2 autoplay.sporeStormPersonas 2 autoplay.miragePersonas 2 autoplay.convoyPersonas 2 autoplay.personas 12 -->

**An input log was the wrong shape for this, which is why autoplay was not built on
the attract demo — and why the attract demo is now built on autoplay.** A log
cannot adapt to a game that fights back differently, so four personas would have
been four recordings of four different runs rather than four ways of playing one.
The scripted pilots in `scripts/record-replay.ts` are the right shape: something
that reads the world and decides. `src/ui/autoplay.ts` is that, made into data,
and attract mode is its other customer (below).

### A persona plays; it does not cheat

The pilot is handed a `PilotView` — **a freshly built plain value holding what is
on the screen** — and never a `World`. It cannot read the difficulty row, a bomb
timer, a launch frame or the generator, and it cannot write anything at all,
because `viewOfWorld` copies numbers out and leaves no reference to reach back
through. What it returns is one `InputFrame` carrying the same three bits a
keyboard carries: left, right and fire.

That is asserted rather than described. `tests/unit/autoplay.test.ts` fingerprints
a world, samples the pilot against it 1,200 times, and requires the fingerprint to
be unchanged; it holds the view's field list to what a player can see, checks the
sightings are the ones `src/render/scene.ts` draws, and checks that no frame ever
carries `start`, `menu`, `pause`, `exit`, or left and right at once.

The view does carry three numbers that come from the rules — the fighter's
vulnerable depth and width, and its rocket speed. They are there because they are
properties of the player's own ship, learned in one life and visible in every shot
ever fired, and because without the rocket speed the pilot cannot **lead** a
moving target: a rocket takes about thirty steps to reach the formation, so firing
at where something _is_ misses everything that moves.

### Eight axes, and each one is a document's

A persona is eight numbers and a flag, all in `variants/<id>.json`, all in the
game's own units — pixels of the playfield and **simulation steps**, never seconds
and never a normalised "skill".
<!-- check:count autoplay.axes 8 -->

| Axis             | What it bounds                                                      |
| ---------------- | ------------------------------------------------------------------- |
| `reactionSteps`  | how stale the view it decides from is                               |
| `aimTolerance`   | how far off the intercept it will still pull the trigger            |
| `threatHorizon`  | how far up the screen it notices something coming                   |
| `dodgeMargin`    | the clearance it keeps, on top of the fighter's own vulnerable band |
| `shotDiscipline` | how reliably it keeps one of its two rockets back                   |
| `panic`          | how often a pressing threat provokes a wasted reversal              |
| `engage`         | how often it goes under a diver to shoot it rather than stay put    |
| `rescue`         | whether it takes the risk of going for the dual fighter             |

`src/content/personas.ts` holds the schema and is the only place a persona is
interpreted. There is no `if persona ===` anywhere: every field is read by name and
applied identically, so a fifth persona is a fifth entry in a document and nothing
else. A persona is validated the way a pack and a variant are — the schema first,
strictly, then the references — and a failure names the document and the field
(`variants/classic.json` · `autoplay.personas[1].id`).

**The names are a claim about outcomes, and it is tested.**
`tests/sim/autoplay-personas.test.ts` plays every persona over 32 seeds and
requires the mean score, the median score and the average survival to increase at
every step up the ladder, and the whole ladder to span at least half again from end
to end. One seed says nothing — a bad dive ends an astronaut's run and a lucky one
carries a beginner's — so the claim is only ever made over a block of them.

### The way in

The `AUTOPLAY` row on the settings screen, which lists OFF and then each persona
the active variant declares. Choosing one and leaving the menu is the whole of
starting: attract has no timer to move it on, so the flow pushes `start` there
itself and the persona flies the game that begins.

**A human taking the controls always wins, immediately.** `left`, `right` or `fire`
pressed while a game is live — or `start` pressed at the attract screen — clears the
setting on that frame, so the fighter is the person's from that step and nothing
takes it back without being asked again. The rule is deliberately no wider than
that: every other phase belongs to a _cursor_, and reading a press there as a
takeover meant that choosing a persona with `fire`, answering the exit card, or
skipping a seven-second results screen all silently ended the watch session.

`menu`, `pause` and `exit` are never takeovers. **A watched run pauses like any
other** — which is exactly what a watcher wants when a persona gets itself into
something worth looking at — and `exit` discards the run without disarming
autoplay, so the cabinet goes back to watching the next one.

One consequence worth stating because it is a real edge: with autoplay armed, the
attract screen lasts a single step, so the settings screen cannot be reached from
it. Changing persona means taking the controls first, which is one keypress and is
the same gesture as stopping.

![Beginner on the left, astronaut on the right, both playing themselves](media/m3-autoplay.gif)

### Attract mode is the personas, in turn

Nobody has to choose anything to watch. When the cabinet is sitting in attract, the
demo behind the cards is flown by the active game's own personas, one after
another — the variant's `defaultPersona` first, then on through the list in menu
order and round again. Which personas exist is read from the variant and nowhere
else: Classic cycles four, Deep Sea and Spore Storm two each, and Swarm Remix,
which declares none, is demonstrated by the hand-written input log in
`src/ui/attract.ts` that every game used before. That log is not a leg of the
cycle: between two personas it would be a fifth player with no name to show.

**The cycle turns on a finished run.** Each persona plays one game from the start,
and the next takes over on the step after its game over — so a persona holds the
screen for as long as it stays alive, which on the Classic demo seed runs from
about half a minute for the beginner to two and a half for the astronaut. There is
a ceiling of three minutes a turn; it exists so a persona that never dies cannot
keep the others off the screen, and the astronauts of Deep Sea and Spore Storm
are the shipped legs that reach it.

**It repeats exactly.** Every leg starts the same world from the same seed — the
same fleet, flown by somebody else — at the rank in force, and each pilot draws
from a seed of its own that the cycle never advances, so a leg plays identically
each time it comes round and the whole cycle is a pure function of the variant.
What the log had and the cycle does not is a length you can read off a file: how
long a leg lasts is found out by playing it, and a change to the pilot changes the
demo. `tests/unit/attract.test.ts` plays a cycle round twice and requires each leg
to end in the same fingerprint both times.

**Who is flying is named in the bottom band**, `AUTO` and the persona's label,
centred between the reserve fighters and the stage badges in the dim ink the cards
use for their hints. That band is the HUD's rather than the playfield's, so the tag
can never sit over a diver, a bomb or the fighter, and its width is counted from
the glyphs actually drawn either side of it, so a long run's badges push it down to
the label alone rather than under it. A watched game names its persona the same
way and in the same place. `tests/e2e/attract.spec.ts` reads the tag's pixels off
the backbuffer.

![The attract demo handing over from NORMAL to EXPERT](media/m3-attract-cycle.gif)

### Determinism survives

Same seed, same persona, same run. The pilot's only clock is the step count on the
view it is handed, and its only source of chance is a seeded `Rng` of **its own** —
never the world's, so how much a persona dithers cannot change what the simulation
computes. `eslint.config.js` puts `src/ui/autoplay.ts` under the same `Math.random`
ban `src/sim/` and `src/engine/` are under and bans `Date` and `performance` in it
besides, and `tests/unit/autoplay.test.ts` replays a recorded list of views through
two pilots on one seed and requires every frame to agree.

---

## Where to read next

| You want                             | Read                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| Why the project exists, and the spec | [`docs/DESIGN.md`](DESIGN.md) — intent, never state                          |
| What is next, and in what order      | [`docs/ROADMAP.md`](ROADMAP.md)                                              |
| Directions nobody has committed to   | [`docs/IDEAS.md`](IDEAS.md)                                                  |
| Why an arcade number is what it is   | [`docs/reference/arcade-reference.md`](reference/arcade-reference.md)        |
| What a pack may contain              | `src/content/schema.ts` — the schemas are the documentation                  |
| A directory's own rules              | The `README.md` in each of `src/*/`, `packs/`, `packs/classic/` and `shelf/` |
| How the clips were captured          | [`docs/media/README.md`](media/README.md)                                    |
| The sharp edges, and the doc rules   | [`AGENTS.md`](../AGENTS.md)                                                  |
| What a persona may say               | `src/content/personas.ts` — the schema is the documentation                  |
