# Phase 11: Complete the stopped audit's page and its run-again choice

**Closed:** 2026-12-24
**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `f8c527fa`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "A Stopped Audit's Page" (Facts; The main card; Change), "Running the Audit Again" (The prompt)
**Model tier:** standard

## Summary
A stopped audit's page describes the right session, always offers a way on that works, and keeps the audit's model choice until a new session really begins.

## Acceptance criteria covered
AC-PAGE-01 (completes it; owned by phase 4), AC-PAGE-02 (completes it; owned by phase 4), AC-PAGE-04 (completes it; owned by phase 4), AC-PAGE-06 (completes it; owned by phase 4), AC-AGAIN-01 (completes it; owned by phase 4)

## What the audit found missing
Delivery and test audits alike.

- **AC-PAGE-01, the wrong session described:** the `not_resumable` branch of `needsYouView` in `src/engine/snapshot.ts` takes the run before the last as the interrupted one, but `resumeSession` in `src/engine/engine.ts` records that stop without adding a run. The page then describes an older run and quotes its message. With one run, a usage limit reads as "Kiln was interrupted". Cursor CLI and Antigravity CLI after an interruption; every agent after a usage-limit wait.
- **AC-PAGE-01, a person's Resume interrupted before its prompt:** neither `recheckStop` nor `updateStop` sets `stop.interrupted`, so the page shows the general line on how the session ended instead of how it was interrupted.
- **AC-PAGE-01 and AC-PAGE-02, Cursor CLI after a restart:** `runBegan` in `src/engine/stopped-phase.ts` reads only `control.submitted`. A run whose prompt Kiln proved from Cursor's history (`settleSentRun` in `src/engine/saved-sessions.ts`) reads as never begun, and the page offers to run the audit again instead of **Resume**.
- **AC-PAGE-02, a button that can never be pressed:** `auditAgainBlocked` in `src/engine/engine.ts` refuses while a session's start is unknown, and two answers stay unknown for good. One is a Cursor attempt settled without `terminal` (`readStart`). The other is Codex's "missing source rollout", which `MISSING_THREAD` in `src/models/history-start.ts` leaves out though the engine reads it as a conversation that has gone.
- **AC-PAGE-02, Check again:** on these stops `recheckStop` never reads an unknown start again, so the button stays unavailable until Kiln is restarted.
- **AC-PAGE-04, a choice whose session never began is kept:** `latestSentAttempt` in `src/engine/engine.ts` counts a run marked `unconfirmed_cleared`, so a picked choice replaces the audit's own (Claude Code and Antigravity CLI, on an audit that hasn't started).
- **AC-PAGE-04, Codex refuses the picked choice's settings:** `judgeEndedSession` in `src/engine/engine.ts` records a `selection` stop for `verificationFailure`, which `stoppedAudit` leaves out, so the audit loses its page and its earlier conversation. After **Check again**, `runAuditSession` launches on the old choice without the button being pressed.
- **AC-PAGE-06, Codex and Antigravity CLI:** when no conversation began, the `done_check` branch of `needsYouView` still gives a `resumeCommand` from the saved thread or conversation ID, so the folded terminal steps reopen a conversation that doesn't exist while the main card runs the audit again.
- **AC-AGAIN-01, the earlier session's message lost:** `auditAgainOptions` in `src/engine/engine.ts` skips a session refused at a usage limit before it did any work only when that refusal is Claude Code's and is the session's last run. One from Codex, Cursor CLI or Antigravity CLI, or one Claude Code session reopened after the limit and failed again, is taken as the earlier session, and the message the audit really left is dropped. `earlierMessage` in `stoppedAuditView` (`src/engine/snapshot.ts`) reads the same wrong session for the page.

## Phase dependencies
4 (the stopped audit's page and the run-again launch); 7 (the parts of the page it completed); 8 (failure text no longer saved as an agent's message, and the changed `resumeSession`)
