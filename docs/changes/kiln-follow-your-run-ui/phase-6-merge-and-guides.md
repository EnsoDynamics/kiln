# Phase 6: The merge on the same page, and the new commands and guides

**Closed:** 2026-12-23
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Merge"; in "What Today's Pages Hold", early merges, delivery history and earlier deliveries; in "Data Models", a pull request's `github`; in "Interfaces", "Command Line" and the snapshot's `afterDelivery.pullRequests[].github`; in "Verification", the pages, a lost connection and the guides; in "Delivery", the changelog
**Model tier:** standard

## Summary
The pull request waits, merges and finishes on the same card as the work before it, beside what GitHub itself says about conflicts, checks and whether it is merged. The `kiln` command can save a run's settings as the person's defaults, go back to them, resume every phase a pause stopped, and show each stop's command. The README and the command-line guide describe the new pages.

## Acceptance criteria covered
AC-MERGE-01, AC-MERGE-02, AC-MERGE-03, AC-SAME-02, AC-KEEP-01, AC-CLI-01, AC-GUIDE-01, AC-SAME-03 (also applies to this phase's work)

## Out of scope for this phase
The product owner's own run through the new pages, which comes after the build and before the release (technical design, "Delivery").

## Phase dependencies
1 (the bar, the header and the plan's Merge row); 2 (the saved settings the new commands act on, and the Settings row early merges stand under); 3 (the card of work in progress, and resuming every paused phase); 4 (the start page and reviews, which the guides describe); 5 (the card of a stopped merge, and the command each stop, review and waiting pull request has)

## Phase-specific notes
- From AC-KEEP-01's table, this phase places what stands on the merge's card and under the pull request, then proves the whole table. AC-SAME-02 is proved here too, once the last of today's per-state screens is gone.

## What Phase 3 hands this phase
- Resuming every phase a pause stopped is built: the engine's `resume-all` instruction, `POST /api/live/resume-all`, and `pause.resumeAll` in the snapshot, which says when it can be offered. It is an internal action of `src/control/commands.ts` with no command and no `resume_all` feature yet; both are this phase's.
- The pull request's and the merge's sessions already have the new card while they run (`ProgressCard.svelte`), without a message field or Pause.

## What Phase 5 hands this phase
- What a person can run in a terminal is worked out in one place: `src/engine/terminal-answer.ts` (the rule) and `src/engine/terminal-view.ts` (the facts behind it). The snapshot carries it as `work[].terminal`, `runStops[].terminal`, `requirements.review.terminal` and `sessionTerminals`, the last for work that is finished or running, by the row's key. The snapshot Kiln saves for reading while it is closed holds all of them, so `kiln status` can show each stop's command from it.
- A pull request that waits for the person has no terminal answer yet. `terminalReviewPrompt` in `src/session/terminal-prompts.ts` already takes `pull_request`, and `reviewTerminal` shows how a review's is made. The instructions of a new session go to `terminal-sessions/<key>.md` in the run's state directory, through `engine.sessionInstructions`.
- `TerminalWays.svelte` draws an answer, with its line for a lost connection. `terminalOffer` in `src/test-support/terminal-offers.ts` reads one from a real engine in a test.
- A merge or a push of the plan that stopped or was interrupted has its card (`work[]`), which stands above `Delivered.svelte`. The pull request that waits, merges or is merged is still drawn by `Delivered.svelte`, and its card is this phase's.
- A run that goes on without a confirmed pull request (AC-WAIVE-01) completes with `pullRequests: []`. Its card must not say that a pull request waits or is merged.
- Cards that change state while the page is open can't be sized by CSS container queries: Chrome 131 leaves a container's children undrawn. `ProgressCard.svelte` measures its width instead.
