# Phase 7: Complete the stopped audit's page and what a new session is told

**Closed:** 2026-12-23

**Added by delivery audit:** 2026-12-23, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `02428124`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "A Stopped Audit's Page" (Facts; The main card; Layout), "Running the Audit Again" (The prompt)
**Model tier:** standard

## Summary
A stopped audit's page keeps the audit's listed items, says how its last session ended, and stays right after **Check again**. A session that runs the audit again always gets the person's note and what the earlier session left.

## Acceptance criteria covered
AC-PAGE-01 (completes it; owned by phase 4), AC-PAGE-02 (completes it; owned by phase 4), AC-PAGE-05 (completes it; owned by phase 4), AC-PAGE-06 (completes it; owned by phase 4), AC-AGAIN-01 (completes it; owned by phase 4)

## What the audit found missing
- **AC-PAGE-01, listed items:** `stopItems` in `src/engine/engine.ts` reads only the audit's latest attempt, so the items of its latest valid report disappear once a later attempt's report is missing or refused.
- **AC-PAGE-01, how the session ended:** when items are listed and the latest launch began, `view/src/screens/NeedsYou.svelte` leaves out the line on how the session ended (`{:else if !itemsHeadline}`).
- **AC-PAGE-01, the number of launches:** `launchFailure` in `src/engine/stopped-phase.ts` says 1 when earlier launches in the series ended before they began and the last was interrupted or refused.
- **AC-PAGE-02, Codex:** when a finished audit is stopped only by its development delivery check, **Check again** doesn't recheck whether the conversation can be reopened, so the main card can't change. The already-complete branch of `recheckStop` in `src/engine/engine.ts` returns before `refreshCodexConversations`. Delivery and test audits alike.
- **AC-PAGE-05:** after a finished **Check again**, the passing rows stay under **Also checked when Kiln stopped** (`NeedsYou.svelte`, the stopped audit's side column). Today's behavior, which the criterion keeps, labels them **Completion checks** with their time (`rowsAreCompletionChecks`; AC-STOPCHECK-03 in Kiln Checks at a Stop).
- **AC-PAGE-06:** when a stop recorded because the conversation couldn't be reopened becomes reopenable after **Check again**, the page leads with **Resume** but the folded terminal steps still start a fresh session. The `not_resumable` branch of `needsYouView` in `src/engine/snapshot.ts` never sets `resumeCommand`, and `stopCopy` in `view/src/lib/progress.ts` fixes the first step to a fresh session. Every agent, delivery and test audits alike.
- **AC-AGAIN-01, test audit:** `auditRunAgainPrompt` in `src/session/prompts.ts` leaves the completion phases already added out of a test audit's prompt. A test audit can add one.
- **AC-AGAIN-01, a usage limit before the first response:** when the new session is refused at a usage limit before it did any work, the session that replaces it after the wait gets only the ordinary audit prompt: no note, last message, work so far or instruction to carry on. The audit branch of `launchFresh` in `src/engine/engine.ts`, reached from `resumeSession`, builds it with `auditPrompt` and an empty `work`.

## Phase dependencies
4 (the stopped audit's page, its Check again and the run-again prompt)
