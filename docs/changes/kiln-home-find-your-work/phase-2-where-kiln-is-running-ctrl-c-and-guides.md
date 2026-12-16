# Phase 2: Say where Kiln is running, ask before Ctrl+C interrupts work, and describe it all in the guides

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
