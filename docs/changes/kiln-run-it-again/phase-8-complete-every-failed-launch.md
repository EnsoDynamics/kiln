# Phase 8: Complete launching again after every failed launch

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `f8c527fa`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Launching Again" (all of it), "Held Instructions" (Settling)
**Model tier:** demanding — AC-RETRY-01 requires Kiln to launch a session again only when its prompt never reached the agent and the earlier process is gone (repeated work; a prompt handed over twice puts two sessions in one worktree, which damages the work there and running it again doesn't put right)

## Summary
Kiln launches a session again in the failed-launch cases where it still stops, launches needlessly or loses track. The step's page, its session's details and the instruction that started it all say what Kiln found.

## Acceptance criteria covered
AC-RETRY-01 (completes it; owned by phase 1), AC-RETRY-02 (completes it; owned by phase 1), AC-RETRY-03 (completes it; owned by phase 1), AC-RETRY-04 (completes it; owned by phase 1), AC-HOLD-01 (completes it; owned by phase 1)

## What the audit found missing
All in `src/engine/engine.ts` unless a file is named.

- **AC-RETRY-01, the computer slept before the prompt was sent:** `failedUnsent` in `src/engine/launch-again.ts` leaves out any run with `interruptedBy`, and every agent's runner sets that to `"sleep"` even when nothing was sent. `settleEndedSession` then goes through `checkInterrupted` to `resumeSession`, and the step stops, or the preflight ends as **No report**, after one launch. A reopened conversation starts a new series without its note. Every agent and every step. A person's or Kiln's own interruption stays left out. "Ended before it began" in the design ("First preserve explicit interruptions") and `launch-again.test.ts` need the same distinction.
- **AC-RETRY-01, checks before a launch that got no answer are taken as refusals.** Search: `grep -rn "resolveSkill(\|readCodexAvailability(\|unanswered" src --include='*.ts'`. Failing sites:
  - `resolveSkill` in `src/audit/workflow.ts` gives no different answer when the agent didn't answer (Codex, Antigravity CLI, Claude Code). Its callers record a stop, or end the preflight: `launchRequirementStage`, `auditsSkill`, `skillForDecision`, `drivePreflight` and `runPreflightSession`.
  - `readCodexAvailability` marks the conversation unavailable on any error, including its server not starting or timing out, so `resumeSession` stops the step as not resumable with no launch made.
  - Cursor CLI's and Antigravity CLI's readiness reads (`refresh` and `refreshAntigravity` in `src/agents/metadata.ts`) never set `unanswered`, so `launchReadinessNow` records a `selection` stop. The fallback branch of `decideLaunch` allows for Codex alone.

  Done when no site the search returns records a stop, or ends the preflight, for a check that got no answer while a launch is left.
- **AC-RETRY-01, Codex, any error before the prompt:** `execute` in `src/session/codex-session.ts` saves every answered error and every local failure between `initialize` and `turn/start` as `launchRefusal`. Only a refusal of the model, its settings or account access is one.
- **AC-RETRY-01, Cursor CLI, new session:** `confirmModel` in `src/session/cursor-session.ts` throws `LaunchRefused("selection")` when Cursor has recorded no model within `MODEL_RECORD_MS`. No answer isn't a refusal.
- **AC-RETRY-01, Codex and Antigravity CLI, a process that has already ended:** `execute` in `src/session/codex-session.ts` and `runAntigravitySession` in `src/session/antigravity-session.ts` save `send_intent` without first looking at the child's `exitCode` and `signalCode`, as `src/session/claude-session.ts` does. A launch that ended before the prompt then counts as sent.
- **AC-RETRY-01, Codex uninstalled while Kiln runs:** the missing program reads as an unanswered check with no `spawnError`, so `mayLaunchAgain` skips its `executableAvailable` check and Kiln launches three times. An agent that isn't installed keeps its own handling.
- **AC-RETRY-01, Claude Code, a session a restarted Kiln adopted:** when the adopted process ends and `settleGoneRun` finds it was sent nothing (`handoff: "not_started"`), `observeRecoveredLive` still records a `done_check` stop with launches left.
- **AC-RETRY-02, a billing hold between tries:** when a hold interrupts the series, `launchSessionNow` deletes `relaunchOf` as it reuses the empty session record, and for a reopened conversation `launchesBefore` in `src/engine/launch-again.ts` drops runs of the earlier `seriesId`. The session that then begins lists none of the launches before the hold, on its Session card or in `kiln status --detail full`.
- **AC-RETRY-02, a finished requirements stage:** its row in `requirementsView` (`src/engine/snapshot.ts`) has no `details`, and `phaseScreen` in `view/src/App.svelte` redirects away from its page, so its earlier launches can't be seen once it is done. The pull request row in `phaseViews` shows the pattern.
- **AC-RETRY-03, the preflight:** when its third launch leaves a process running, it stops on the safety check. Once that clears, `recheckPreflight` and `applyPreflightReport` finish it as **No report** without what Kiln found, that it tried again, or how many launches ended.
- **AC-RETRY-03 (and so AC-PAGE-01 and AC-AGAIN-01), Kiln's own failure text shown as the agent's last message:** `src/session/cursor-session.ts` and `src/session/antigravity-session.ts` save it as `run.result` on a run that was never sent its prompt, and `lastRecordedRun` in `src/engine/stopped-phase.ts` returns it to the stopped phase's and audit's pages, to `auditAgainOptions` and to the carry-on prompts (`launchRequirementStage`, `launchFresh`). `runCursorSession` also overwrites a response the session had already saved.
- **AC-RETRY-04 and AC-HOLD-01, Kiln stopped during Codex's check:** `runCodexProcess` returns without saving a run, so the launch has no end and its instruction settles without a reason. By reading, the next start then reuses the same event ID, which `beginAutomatic` in `src/control/commands.ts` refuses with an error `drive` doesn't catch. Confirm that with a test first.
- **AC-HOLD-01, what Kiln found is lost:** for a reply or Resume, `applyControl` replaces the outcome and reason already on the receipt with one general sentence (`dispatchStarting` keeps them). `holdBilling`, when the billing hold is the step's own, and a failed `requireTakeoverReturn` (in `runProcessOnce` and `resumeSession`) give a person's or bot's receipt no reason.
- **AC-HOLD-01 (and so AC-HOLD-02), a Resume that never ends:** after `resume` leaves `checking` set for the launch to clear, `drive` returns without clearing it when the run's folder is missing (both the `folderMissing` return and the failed `folderGuard`) and when `resumeSession` adds no run without clearing it itself, as `launchRequirementStage` does when the skill isn't found. The instruction then stays in progress, and every later one, Exit Kiln included, is refused as busy.

## Phase dependencies
1 (the launch series and how an instruction is settled); 5 (its handling of checks with no answer and of saved ends, which this extends)
