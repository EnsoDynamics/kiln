# Technical Design: Kiln Update Notice

**PRD:** [Kiln Update Notice](kiln-update-notice-prd.md)

Replaces: `docs/changes/kiln-newer-version-notice/kiln-newer-version-notice-technical-design.md`, §The Route and §The View (the route and the top bar's panel give way to the update state and the strip). Its §The Check stays, with the recheck below added.

## One Update State per Kiln Process (AC-UPD-01, 02, 06, 12)

`src/kiln-update.ts` exports `KilnUpdate`, made once by each `kiln` (home) and `kiln run` process that serves the browser view. It owns everything this PRD adds on the server side: the check, the terminal notice, What's new, Later, and the install. Every page of that process reads it, so all of them agree, and a reload keeps Later (AC-UPD-06).

- **The check** is `newerKilnVersion` (unchanged, so development builds never ask, AC-UPD-12), run when the process starts and then every six hours on an `unref`'d timer (UPD-002). A newer answer it hadn't seen sets `latest`, prints the terminal notice once for that version, and starts the changelog read. An answer of nothing, or a failure, leaves the last answer standing.
- **The terminal notice** (AC-UPD-01) goes through a writer the process gives it: the home writes to its standard output, a run through its terminal writer, which clears the status line first. A run a home started (its environment names the home, `startingHome`) is given no writer.
- **State for the page** is `view()`, the JSON the route answers (below).

`KILN_NPM_REGISTRY` and `KILN_CHANGELOG_URL` override the registry and the changelog's address, as `KILN_PORT_RANGE` overrides the ports, so tests that run the built command never reach the network.

## What's New (AC-UPD-05)

Once a newer version is known, `KilnUpdate` reads `https://raw.githubusercontent.com/EnsoDynamics/kiln/main/CHANGELOG.md` with a 5-second timeout, once per version. Releases are prepared on `develop` and published from `main`, so `main`'s changelog has every published release's section. `releaseHighlights(text, running, latest)` reads each `## [x.y.z] - date` section with running < x.y.z ≤ latest, newest first, and takes the bullets under its `### Highlights`, joining each bullet's continuation lines. A failed read, or a changelog with no such section, answers `"unreadable"`; the panel then says Kiln couldn't read what's new. The request carries no header Kiln sets beyond `Accept` (AC-UPD-13).

## Where Update Kiln Is Offered (AC-UPD-07, UPD-001)

`canUpdate` is settled once, the first time a newer version is known: `npm root -g`, run with the process's `PATH` and a 10-second limit, gives npm's global folder, and `<that>/@ensodynamics/kiln` is the package `npm install -g` replaces. Kiln can update when it is a release build and it runs from that package: either the package's real path is the running package root, or the running root is a private copy (Kiln Upgrade While Running) whose name ends with the hash of that package's real path, which is how the launcher names a copy of it. Anything else, including a failed `npm root -g`, is `false`, and the strip gives the command instead.

## Routes

On both the home's server and a run's, behind the token and same-origin checks like every `/api/` route:

| Route | Does |
|---|---|
| `GET /api/kiln-update` | The state below, or `null` from a Kiln that doesn't check (a test server), which the page shows nothing for |
| `POST /api/kiln-update` `{ action: "update" }` | Starts the install (202); 409 while one is under way, when nothing newer is known, or when Kiln can't update |
| `POST /api/kiln-update` `{ action: "later" \| "show" \| "close" }` | Folds the strip, opens it again, or closes a finished state |
| `POST /api/kiln-update/switch` (home only) | A run's install finished: start the home again on the new version, as after its own install |

`GET /api/newer-version` goes, along with the view's call to it.

```
{ running: "1.6.1", latest?: "1.7.0", highlights?: [{ version, lines: string[] }] | "unreadable",
  canUpdate: boolean, folded: boolean, closed: boolean, windows: boolean,
  stage: "idle" | "installing" | "restarting" | "installed" | "updated" | "stays" | "failed",
  target?: "1.7.0", from?: "1.6.1", finishing?: string[],
  stays?: { why: "exiting" | "exit_waiting" | "no_hand_over" | "failed", reason?: string },
  failure?: { line: string, permission: boolean },
  homeStays?: { why, reason?: string, running: string } }
```

`windows` picks the failure advice's wording. `homeStays`, on a run's page only, is the followed home's answer when it stays (AC-UPD-09). A newer release found while nothing is under way returns the state to `idle`, clearing an earlier update's own fields, so the strip shows it again (AC-UPD-02). The first `GET` waits for the first check, bounded by its timeouts, since a page usually loads while it runs; `POST /api/kiln-update/switch` answers 409 while the home is installing, since it starts again on its own install.

```
```

## The Strip (AC-UPD-03 to 06)

`view/src/components/KilnUpdateStrip.svelte` renders every state as the mockup draws it, directly under `TopBar`, in `App.svelte` (a run's pages) and `Home.svelte`. `view/src/lib/kiln-update.svelte.ts` asks for the state when the page loads and then every minute, every second while the stage is `installing` or `restarting`, so a recheck reaches an open page within a minute (AC-UPD-02). The pill in `TopBar` shows when the state is folded; selecting it posts `show`. The panel's own link and command, Copy included, use the existing `CopyButton`. Its colors come from `theme.css`.

The stops-nothing line (AC-UPD-04) is the page's: the home page names its Working now lines, with the running version when every one of them is a run the home started (`list.exit.stops`); a run's page shows it while its feature state is `implementing` or `waiting`.

## Installing (AC-UPD-07, 11)

`update()` sets `installing`, prints the first terminal line, and runs `npm install -g @ensodynamics/kiln@<latest>` with `runHelper` (which goes through the shell on Windows for `npm.cmd`), from the home directory, with a 10-minute limit. When the global package already holds that version, as when another page's Update Kiln installed it, npm isn't run.

- **Success** is exit 0 and the global package's `package.json` saying the target version. Exit 0 with another version is a failure whose line says which version npm left there.
- **A failure's line** is npm's: the `npm error Error: …` line with `Error: ` removed, else the first `npm error` line that isn't `code`, `syscall`, `path`, `errno` or the log-file pointer, else the last line of its output. `permission` is true when npm's code is `EACCES` or `EPERM`. The stage is `failed`; nothing else changes.

Nothing in this touches a run: the install changes npm's folder, and every run runs from its own private copy (AC-UPG-01). The new version's first `kiln` makes its copy.

## The Home Screen Starts Again (AC-UPD-08, 10)

After a successful install, or a run's `switch`, the home checks what stops it handing over, in the order of the table, and otherwise starts its successor:

| The home is | Stage | Why |
|---|---|---|
| Exiting or stopping | `stays` | `exiting` |
| Waiting to exit after the current step | `stays` | `exit_waiting` |
| On Windows (`handsOver` 0) | `stays` | `no_hand_over` |
| Open | `restarting` | |

**The successor** is `node <global package>/dist/cli.js` with the home's own arguments, started in the home's folder with its standard input and output inherited and its standard error piped through to the home's, so its lines go to the home's terminal and the last one is kept. Its environment adds `KILN_HOME_UPDATED_FROM=<running version>`. Its launcher makes the new version's copy, and its `runHome` takes over by the existing hand-over (Kiln One Home Screen, AC-ONE-02): it asks this home, which agrees and lets its runs go, untouched (AC-ONE-03).

`KILN_HOME_UPDATED_FROM` tells the new home three things, and it removes the variable from the environment its runs get:

- it opens no browser, since the page reloads by itself;
- after its address line it prints `<runs> keeps building on <from> until it finishes.` (or `keep … until they finish`) in place of `It took the place of …`;
- its update state starts at `updated`, with `from` and `finishing` set to the runs the hand-over said keep running.

**The old home while the successor starts.** When it hands over to its own successor (the request's `pid` is the successor's), it prints no "handed over" line, and puts its terminal title back before it releases its lock rather than after, so the successor's title, set once it holds the lock, is the one left. Then, instead of returning, it waits for the successor to end and returns its exit code. While it waits it ignores SIGINT, which the terminal sends to the successor too, since both are in the terminal's foreground process group, and passes SIGTERM and SIGHUP on to the successor. So Ctrl+C in that terminal reaches only the new home's own handling, as before.

**A successor that ends before the hand-over** (it refused, timed out or failed, AC-ONE-04 to 06): the stage becomes `stays`, with `failed` and the successor's last error line as `reason`, or `exit_waiting` when the home has started waiting to exit meanwhile. The home carries on as it was.

The page, on the `replaced` event the hand-over sends, keeps the list and the strip's "Starting Kiln 1.7.0…" in place of today's "Moving to Kiln …", and reloads once the new home answers, as today.

## On a Run's Page (AC-UPD-09)

A run's install ends at `installed`. Then, when its `HomeLink` follows a live home, the run reads that home's token from the home's state directory (the same `home/<hash of the home's folder>/token` the home writes) and posts `switch` to the home's address. A home that isn't there, or refuses, changes nothing for the run.

## Terminal Lines

The home prints, with the local time as `HH:MM`: `Updating Kiln to 1.7.0, from the home screen…`, then `✓ Kiln 1.7.0 installed. Starting the home screen again on 1.7.0.`, or, for a stage of `stays`, the same sentences the strip gives. A failure prints `✗ npm couldn't install it: <line>` and `Run it yourself:  npm install -g @ensodynamics/kiln`, with `(with sudo in front if it asks for permission again)` when `permission` is set (on Windows, `(from a terminal run as administrator)`). A run started from a terminal prints the same lines with "from the run's page" and `✓ Kiln 1.7.0 installed. This run finishes on 1.6.1.`

## Tests

- `src/kiln-update.test.ts`: against a local HTTP server standing in for the registry and the changelog, and a scripted `npm` on the `PATH`: the notice printed once per version and not for a development build or without a writer; a recheck that finds a newer version; Later, show and close; `releaseHighlights` across sections, continuation lines and a missing section; `canUpdate` for the global package, its copy, and another install; install success, already installed, and failures with permission and without; the error line chosen from npm's real `EACCES` output.
- `src/server/kiln-update-browser.integration.test.ts`, headless Chrome on the built view, against the view fixture server answering each state: the strip under the top bar, What's new, Later and the pill, the stops-nothing line only while the build works, another install's command, each update state's wording on a run's page, and a phone's width. The routes themselves are proved on a run's real server in `local-server.integration.test.ts`.
- `src/home/home-update.integration.test.ts`, with real processes: an older Kiln, a release build of this one saying 0.0.1, installed in a stand-in npm global folder under `node_modules`, so it runs from Kiln's own copy as an installed Kiln does, runs the home and a run it started, mid-step. The stand-in `npm install` replaces the package as npm does, moving the old one aside, putting the new one in place and deleting the old one; after the update the run's agent session finishes its step and the run starts its next session, both on the old version's copy, which is still there. Update Kiln from the home's page installs this build there through a stand-in `npm`, the home starts again on it at the same address in the same process tree, the page reloads onto it showing the updated strip, the run's process and saved record are untouched, and the terminal shows the update lines and no "handed over" line. A second case installs from the run's page, and the home starts again the same way, listing the run as finishing on the old version. A third covers a home waiting to exit, which stays; an in-process case covers a newer home that ends before taking over, and one on Windows.
- `TopBar.test.ts` and the screen tests: the pill only when folded.
