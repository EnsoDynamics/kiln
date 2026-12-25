# Phase 19: Cards, pauses, session pages and a second finish show what is really there

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "Work in Progress", "Pausing and Going On", "The Session Page", "Messages", "The Merge", "Pages and Addresses"
**Model tier:** standard

## Summary
The cards show the agent's own words and name the right phase as next. A pause does what its words say and one press ends it. Every session that ran can be read, and a run that finishes a second time waits for, or makes, its new merge.

## Acceptance criteria covered
AC-NOW-01 (completes it; owned by phase 3), AC-NOW-03 (completes it; owned by phase 3), AC-PARALLEL-02 (completes it; owned by phase 3), AC-PAUSE-01 (completes it; owned by phase 3), AC-PAUSE-02 (completes it; owned by phase 3), AC-PAUSE-03 (completes it; owned by phase 3), AC-SESSION-01 (completes it; owned by phase 3), AC-SESSION-02 (completes it; owned by phase 3), AC-MESSAGE-01 (amended 2026-12-24; owned by phase 3), AC-BACK-01 (completes it; owned by phase 1), AC-SAME-03 (completes it; owned by phase 1), AC-MERGE-01 (completes it; owned by phase 6), AC-MERGE-02 (completes it; owned by phase 6)

## What the audit found missing
Functions are in `src/engine/engine.ts` unless another file is named.

- **AC-NOW-01:**
  - Claude Code's own error text, such as "API Error: …", shows as what Claude said last, and hides the last lines of output. Only its usage-limit notice is left out (`isLimitNotice` in `src/session/run-verdict.ts`, `linesOf` in `src/session/session-output.ts`, `agentResult` in `src/engine/stopped-phase.ts`).
  - Work whose session ran and said nothing, then stopped over its agent, shows no last lines (`needsYouView` in `src/engine/snapshot.ts` returns only `ranBefore`).
- **AC-NOW-03:**
  - At 1,280 by 900 a notice above the page (`.notices` in `view/src/App.svelte`) pushes the end of the agent's last message below the window. Measured in Chrome, with titles of two or three lines: "Agent compatibility" 917 to 948, "added to the plan" up to 915. Without a notice everything ends by 900.
  - When a split phase's page gives way to the run page, the page doesn't open at its top (`router.replace` in `view/src/lib/router.svelte.ts`).
- **AC-PARALLEL-02, the heading** (`workHeading` in `src/engine/work-cards.ts`):
  - It names a later phase that runs alone as next, though an earlier one starts first (`headerAddition` in `src/engine/snapshot.ts`). `several-phases-at-once.integration.test.ts` holds that function's order for the older header, which AC-PAGE-03 of Kiln Parallel Phases still owns.
  - It says a phase starts "when one finishes" when more phases are in progress than the number now chosen.
  - Beside a preflight it names one phase where several start together.
- **AC-PAUSE-01 and AC-PAUSE-02:**
  - With **Pause after these phases** set, a phase that fails its launch checks beside a running one goes to **Needs you**, and the pause never takes hold (`driveLane` has no `pausesInstead`).
  - A pause takes hold before waiting feedback is worked in, though its words say the stage finishes first (`driveRequirements`; `pausesWhen` and `pauseOne` in `src/engine/work-cards.ts`).
  - A phase whose prerequisites are being prepared pauses after that turn, though the words say the phase finishes (`advancePreparation`).
  - Before a pull request that already passes is found, a set pause is dropped and the run completes, and Kiln can then merge by itself (`complete` runs before `pauseDue` in `drive` and `decideNextActivity`).
  - On macOS, in the seconds before a Cursor or Antigravity session can be reached, **Pause now** gives a wrong reason and **Pause the run** lets the phase finish (`launchSession`, `liveTarget`).
- **AC-PAUSE-03:** after a pause, one phase resumed and a second pause, **Resume them all** goes on with only the first pause's phases, or isn't there (`resumeAllOffer`, `heldByRunPause`).
- **AC-SESSION-01:**
  - The page of a finished feedback session closes as the session ends, and nothing leads back to it (`shownStage` in `src/engine/run-facts.ts`, `sessionRow` in `view/src/lib/plan.ts`, `phaseScreen` in `App.svelte`).
  - A finished stage's page shows feedback sent after it had ended (`SessionBody.svelte`).
- **AC-SESSION-02** (`SessionPage.svelte`; `waitsFor` in `src/engine/work-cards.ts`):
  - A phase that gave its place back before it started has a tab that reads **Done**.
  - A phase its session split keeps a **Done** tab beside its parts.
  - After a change to one at a time, a phase that waits for this one isn't named.
- **AC-BACK-01:** the address of a phase's session stops working once that phase was split, so the browser's back button can't return to it (`App.svelte`, `sessionRow`). This also completes AC-SESSION-01.
- **AC-MESSAGE-01:**
  - Paused work with a message that may not have arrived has no line saying it can't be messaged (`PausedHold.svelte`, `ProgressCard.svelte`).
  - A refresh that follows feedback, once paused or stopped, has no feedback field in the Review tab. Only a refresh after **Recheck the documents** goes without one, as the amended criterion says (`ReviewTab.svelte`).
  - A phase being prepared says "It can be messaged once its session has started" where its session will take none, as on Linux (`messageOf` in `src/engine/work-cards.ts`; `takesMessages`).
- **AC-SAME-03:** pressing a cut last message from an earlier conversation opens the session at its exit line, below the message (`earlierMessage` in `src/engine/snapshot.ts` passes the count of lines). `run-restart.integration.test.ts` holds today's line.
- **AC-MERGE-01 and AC-MERGE-02, a run that finishes a second time:**
  - **Waiting** counts from the first finish, because `complete` keeps the first `completedAt`.
  - The saved decision about **Merge automatically** is never made again (`afterDelivery` is kept).
  - With a pull request replaced by a new one, the merge never reads as done, because `pullRequestsWait` in `src/engine/run-state.ts` compares counts. Found by searching `src` and `view/src` for where `completedAt` and the readings of pull requests are compared: `run-state.ts`, `merge-card.ts`, `run-words.ts`, `run-view.ts`, `pullRequestTerminal` in `terminal-view.ts`, `finishedStanding` in `engine.ts` and `Delivered.svelte`. Done when no site the search returns takes an earlier finish's pull request or time for the present one's.

## Phase dependencies
1 (phone width and addresses); 3 (the cards, pauses and session pages); 6 (the merge card); 9 (the session page); 11 (pauses and session pages); 15 (the same cards, pauses and pages); 18 (which work has a card, and what a stop's card shows)
