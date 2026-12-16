# Phase 2: Say where Kiln is running, ask before Ctrl+C interrupts work, and describe it all in the guides

**Closed:** 2026-12-16

**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant sections: "Existing Code"; "Design Decisions" (what Ctrl+C would interrupt; when a first press may stop at once; how long a press waits; how long the second press counts; the terminal's wording; how and when the tab's title is set and put back; how `kiln status` learns of home screens; where the home's path and start time come from); "Where Kiln Is Running"; "Ctrl+C"; "Interfaces" (`runsFrom`, `home_screens`, the terminal); "Verification" (What a press names; The real page: the header's path and time; The terminal; `kiln status`); "Delivery" (In the build)
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary
A person with many terminals open can find the one a home screen runs in, and a stray Ctrl+C there no longer ends work in progress. The home screen names its terminal tab and says in its header which folder it runs from and since when, `kiln status` lists every home screen the person has running with the runs a Ctrl+C there would interrupt, and on macOS and Linux a first Ctrl+C that would interrupt a working run lists those runs and stops nothing until it is pressed again. The README, the command-line guide and the changelog describe this and Phase 1's list page as built.

## Acceptance criteria covered
AC-WHERE-01, AC-WHERE-02, AC-WHERE-03, AC-STOP-01, AC-STOP-02, AC-GUIDE-01

## Out of scope for this phase
Nothing later: this is the plan's last phase. The list page's search, Recently changed, progress line, facts, track and Finished row are Phase 1's.

## Phase dependencies
1 (the rebuilt list page, whose header gains where it runs from; the page and list command the guides describe).

## Phase-specific notes
- The design reference is [the terminal mockup](mockups/kiln-home-find-your-work-terminal.html), and the header of [the home screen mockup](mockups/kiln-home-find-your-work-home-screen.html).
- AC-GUIDE-01 is whole here: the guides' words for Phase 1's page and for the list command's null `track` are written in this phase, with the `Superseded in part by:` line on the earlier AC-GUIDE-01 it replaces in part.
- CI runs on pull requests and on `develop`, not on a push to this branch, so the CI step that settles PLAT-003 first reports on the PRD's pull request. The Linux terminal tests are written to the assumption as stated.

## What Phase 1 hands Phase 2
- The page's header is the `<header>` in `view/src/screens/Home.svelte`, just below the sticky progress line (`data-reading`); Phase 1 left it as the folder name only, with no lead-in paragraph (AC-TOP-01), so the path and start time go there. Phase 1's browser tests are in `src/home/home-find-browser.integration.test.ts`.
- Known failures, not Phase 1's, both reading the exit control as unavailable when the test expects it available (verified 2026-12-16 on this machine): `src/kiln-run-exit.integration.test.ts` fails both its tests every run, on the branch without Phase 1's changes too, so on develop as of `3d56cf7c`; `src/home/home-exit.integration.test.ts`, "a home killed while it waits lifts the hold, and the run carries on", failed 2 of 7 runs (`kiln status` just after the killed home lifted its hold) and passed the rest, with and without Phase 1's changes. Phase 2's Ctrl+C work is in this area: a change there that makes either fail differently is Phase 2's to fix.

## What Phase 2 hands the closing audits
- The Linux terminal tests and PLAT-003's CI step (`node scripts/exploration/pty-ctrl-c-under-script.mjs` in the Ubuntu job) were written to the assumption and have run only on macOS: their first Linux run is the PRD's pull request.
- Known failures at close, not this phase's (full `npm run verify`, 2026-12-16, this machine): `src/kiln-run-exit.integration.test.ts` fails both its tests, as recorded under "What Phase 1 hands Phase 2"; `src/engine/routes-and-waits.integration.test.ts`, "ends a usage wait moved to Cursor on Cursor's own reading…", timed out under the full run's load and passed alone.
