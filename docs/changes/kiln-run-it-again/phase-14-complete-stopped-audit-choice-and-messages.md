# Phase 14: Complete the stopped audit's choice, work and last message

**Closed:** 2026-12-24
**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `7fe84e66`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "A Stopped Audit's Page" (Facts; Change), "Running the Audit Again" (The prompt)
**Model tier:** standard

## Summary
A model picked for running an audit again is the one it runs on, whatever goes wrong on the way. The page and the new session get the earlier session's real last message, from the right agent, and all of the audit's work.

## Acceptance criteria covered
AC-PAGE-01 (completes it; owned by phase 4), AC-PAGE-03 (completes it; owned by phase 4), AC-PAGE-04 (completes it; owned by phase 4), AC-AGAIN-01 (completes it; owned by phase 4)

## What the audit found missing
Delivery and test audits alike. In `src/engine/engine.ts` unless a file is named. Found and confirmed by reading the code; none was reproduced by running it.

- **AC-PAGE-01, a Resume cut off because Kiln itself was killed:** `settleGoneRun` in `src/engine/saved-sessions.ts` sets `interruptedBy` only when the prompt is confirmed. A person's Resume cut off earlier therefore records no interruption, and the page never says it was interrupted.
  - Claude Code, after `send_intent` (`unconfirmed_cleared`): the page shows neither row of the criterion's table, only that Kiln couldn't resume the session.
  - Any agent, before anything was sent (`not_started`): the page shows the line for a launch that never began.
  - Kiln's own reopening, stopped by `stopInterrupted`: `NeedsYou.svelte` tests `launchFailure` before `interrupted`, which hides the line.

  Kiln's own reopenings still count as launches (AC-HOLD-04), so what `failedUnsent` answers for them must not change.
- **AC-PAGE-01, the wrong agent named:** after **Change**, when the new agent's launches never begin, `NeedsYou.svelte` heads `stop.audit.earlierMessage` "Last message from" with the latest session's agent (`ranOn`). `StoppedAuditView` in `src/engine/stopped-audit.ts` carries no agent for that message.
- **AC-PAGE-01 and AC-AGAIN-01, Cursor CLI and Antigravity CLI, Kiln's own failure text taken for the agent's last message:** when a session that had its prompt then fails, `runCursorSession` and `runAntigravitySession` save Kiln's sentence, such as "Antigravity CLI exited before answering.", as `run.result`. `lastMessageLeft` and `lastRecordedRun` in `src/engine/stopped-phase.ts`, and `finalMessage` in `src/engine/snapshot.ts`, then give it as the agent's, and the real last message is dropped. An error the provider itself answered with stays the result.
- **AC-PAGE-03 and AC-AGAIN-01, completion phases left out of the audit's work:** `readAuditWork` in `src/engine/stopped-audit.ts` ignores `readPhasePlan`'s `problems`. A phase document the plan can't place (an unreadable or repeated ID, or a child its parent doesn't list) is missing from the card with nothing said. The new delivery audit is told no completion phase was added, and isn't told not to add one twice.
- **AC-PAGE-04 and AC-AGAIN-01, a pick that starts nothing:** once a pick is staged, `startedSession` in `src/engine/activity-models.ts` finds no started session. `launchSessionNow` then calls `readStart`, which answers "unknown" when a later session that never responded has a history that can't be read (Claude Code, Codex). `stopOnUnknownStart` replaces the audit's stop with a `selection` stop, so its page, the pick and the note are lost. By reading, **Check again** then launches the audit on the old choice; confirm that with a test first.
- **AC-PAGE-04, Codex answers the prompt with an error:** `execute` in `src/session/codex-session.ts` has already saved `send_intent`, and nothing settles the run when `turn/start` is refused with no turn begun. `latestSentAttempt` and `retainsAttempt` (`src/models/start-line.ts`) then count it, so a pick whose session never began replaces the audit's own choice.
- **AC-PAGE-04, Cursor CLI, a picked configuration lost between launches:** `savedCursorChoices`, in the engine's constructor, leaves out the audit's pick, both staged (`auditLaunches`) and saved (`runOn`). A catalog read during the launches drops it, and `runProcessOnce` holds the launch saying Cursor no longer offers it.
- **AC-PAGE-04, Claude Code, a pick not taken on after a restart:** when Kiln is killed between the prompt and Claude Code's start, `observeRecoveredLive` confirms the run once its process ends but never calls `takeSettledAuditLaunch`. The audit shows **Running on** the old choice, and a later session can start on it.

## Carried forward from Phase 12
What it changed in the code this phase edits:

- **`retainsAttempt`** (`src/models/start-line.ts`) judges the latest run that isn't an ended launch with `handoff: "not_started"`. A run left at `send_intent`, as when Codex answers `turn/start` with an error, still counts.
- **`launchSessionNow`** keeps a session's `ended_before_began` link when a usage wait launches it again, and takes a provider's refusal from before a restart as `decided.relaunchOf`. `stopOnUnknownStart` and every other check that ends a launch now also put what they found on the instruction (`tellInstruction`).
- **`runCodexProcess`** gives a run `CODEX_PREFLIGHT` only for what Codex answered: `LaunchFailed` and `localFailure` (`src/session/launch-end.ts`) are failed launches, made again.
- **Cursor CLI and Antigravity CLI** save `launchError` on every launch that ended before its prompt was sent, `LAUNCH_STOPPED_FIRST` when nothing else was found. `run.result` after a sent prompt is unchanged.

## Phase dependencies
4 (the stopped audit's page and the run-again launch); 11 (the page's facts and the choice it keeps); 12 (its changes to `launchSessionNow`, `runCodexProcess` and the end of a Cursor CLI or Antigravity CLI session)
