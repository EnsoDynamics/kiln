# Phase 7: See and name every phase in progress, on the page, from a terminal and in the guide

**Closed:** 2026-12-17

**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "The Run's Page", "Merging Back and the Done Check" (Bringing in another's work), "Interfaces" (HTTP: `/<PRD folder>/phase/<phaseId>`; Snapshot; Command line), "Criteria Coverage" (AC-GUIDE-01), "Delivery" (Changelog)
**Model tier:** standard

## Summary
A run's page shows a card for every phase in progress, a card for a stop of the whole run or a restart above them, a header saying how many phases are running and what comes next, and on each phase that hasn't started what it waits for. The home screen and the terminal say the same, and the PRD's total counts time on the clock once. `kiln status` lists every phase in progress, each command that acts on one phase names it with `--phase`, `kiln settings` sets the choice, and Kiln's public guide describes running phases in parallel.

## Acceptance criteria covered
AC-PAGE-01, AC-PAGE-02, AC-PAGE-03, AC-PAGE-04, AC-PAGE-05, AC-CLI-01, AC-GUIDE-01

## Out of scope for this phase
The Accounts card (Phase 6).

## Phase dependencies
1 (the In parallel block, the estimate, and each phase's recorded reading); 2 (a parallel phase's workspace and its Merge back step); 3 (several phases in progress in the snapshot, and routes that take the phase); 4 (the run's stops, the restart review, and a usage wait for each phase); 5 (the run pause, and each phase's own pause)

## Carried forward from stakeholder feedback, 2026-12-16
- AC-CLI-01 now also says `kiln settings` sets the choice and the number at a requirements run's final review, before `kiln start-build`. Prove it with the built `kiln`: a requirements run at its final review, `kiln settings --phases-run in-parallel --at-most 3`, then `kiln start-build`, and after the start preflight two phases with no dependency between them start together. AC-GUIDE-01 now has the guide say so.

## Phase-specific notes
- Writes the changelog entries under Unreleased, with the Highlight, as the design's Delivery section lists them.

## Carried forward from Phase 3
- The page shows one phase while several are in progress: the `inProgress` entry marked `shown`, whose `key` and token `view/src/lib/api.ts` sends on every route that acts on one phase. Each card needs its own entry's `key` and token there instead.
- `inProgress` doesn't yet carry the phases a phase is bringing in (design, "Bringing in another's work").

## Carried forward from Phase 4
- The snapshot carries what the new cards need, with nothing drawn from it yet: `runStops` (the run's stop, then the billing hold), `restartReview.phases`, the `interrupted` state on an `inProgress` entry and on its plan row, and `resumeHeldBy` on a waiting phase.
- A phase held back for an account has the schedule reason `account_at_limit`, with the agent (`src/engine/phase-schedule.ts`). A stopped phase's recorded refusal holds others back the same way, so the row's words can't assume that a phase is waiting for usage there.
- Check again on the run's card settles every stop it shows. Once the spending a billing hold asked about is allowed, the resume it held goes ahead, so that card needs no Resume.

## Carried forward from Phase 5
- The run's pause is in the snapshot as `pause.run` (`RunPauseView`: each phase's row, `finishingFirst`, and whether it is still pausing or paused), with `pause.runOffer` for the run's Pause now and `pause.after` for the run's Pause after. The header, the home line and each phase's card still need to show it: "Pausing the run" or "The run is paused" in the header and on home, and a paused phase's card with its Resume.
- A phase waiting for usage under the run's pause has `resumeHeldBy` set to `"pause"`. Its card says the pause holds it, not the usage limit.
- The run's pause panel (`view/src/components/RunPausePanel.svelte`) takes the place of the phase's pause panel while the run is pausing or paused. It is a stopgap until the cards exist: move its rows onto the cards or keep it above them.

## Carried forward from Phase 6
- The Accounts card is complete (AC-THRESH-01, AC-THRESH-02, AC-CARD-01). `kiln status` already prints each account's `falls_back` line and the "in use by N phases" tag from the snapshot's `accounts` entries (`src/control/accounts-text.ts`); the changelog's Changed entry for the threshold describes what shipped there.
- The heads-up (`Engine.headsUp`) for an activity that holds no place reads the figure it would meet at its launch (`unplacedFigures` in `src/engine/engine.ts`), not the launch figure of a phase already in progress. A row or card that shows a forecast for a phase that hasn't started should take it from there, so it agrees with the Accounts card.
