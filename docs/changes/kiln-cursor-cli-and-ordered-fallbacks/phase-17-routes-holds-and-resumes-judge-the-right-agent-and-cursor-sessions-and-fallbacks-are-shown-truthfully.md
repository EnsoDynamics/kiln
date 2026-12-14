# Phase 17: Routes, holds and resumes judge the right agent, and Cursor sessions and fallback decisions are shown truthfully

**Closed:** 2026-12-13

**Added by delivery audit:** 2026-12-12, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Forecast, dispatch and recovery", "Spending authority", "Cursor execution and controls"
**Model tier:** standard

## Summary
Some of a run's checks and pages still act as if Claude Code were the agent, or look at a choice that no longer applies. This phase makes the billing check before Start the build, holds, usage-limit waits, restarts, resumes and live messages judge the agent and choice that will run. It also makes the pages tell the truth about Cursor sessions and show the recorded fallback decision everywhere the criteria promise it.

## Acceptance criteria covered
AC-MODEL-06 (completes it; owned by phase 3), AC-CHOICE-01 (completes it; owned by phase 1), AC-ROUTE-01 (completes it; owned by phase 3), AC-ROUTE-02 (completes it; owned by phase 3), AC-ROUTE-03 (completes it; owned by phase 3), AC-ROUTE-04 (completes it; owned by phase 3), AC-ROUTE-05 (completes it; owned by phase 3), AC-SPEND-01 (completes it; owned by phase 2), AC-SPEND-02 (completes it; owned by phase 2), AC-SPEND-04 (completes it; owned by phase 2), AC-RUN-02 (completes it; owned by phase 4), AC-RUN-03 (completes it; owned by phase 5)

## What the audit found missing
Line numbers are at e5841790, in `src/engine/engine.ts` unless another file is named.

### Routes, holds and waits
- **AC-ROUTE-05, AC-SPEND-02, billing isn't read when a route becomes known:** `driveRequirements` (around line 8104) enters the final review and calls only `readFinalStartChecks`, not `refreshBilling`. A build row on a Cursor configuration (or a Claude `[1m]` model) no stage used has no reading, so `buildRouteHold` disables Start the build with "Kiln is still checking how Cursor CLI is billed." The button can't be pressed, so the refresh inside `startRequirementsBuild` (line 7608) never runs, and no separate-charge warning shows. It clears only by Refresh, a model change or a restart. The same is missing where rows arrive later: `adoptPlan`, the preflight row once the skill list loads (`modelsChanged`, around line 3397), and `rerunStartChecks` after a tier line changes (around line 4902). The test around line 234 of `src/requirements/requirements.integration.test.ts` calls `startRequirementsBuild` directly, so it misses this.
- **AC-SPEND-01, AC-SPEND-04, a requirements stage's launch hold is rechecked on Claude Code:** `recheckRequirementsHold` (around line 10728) refreshes and judges billing with the default `claude_code` target when the stage never ran. For a held Cursor or Codex stage, the hold clears or stays on Claude's state, and when Claude can't launch and the worktree is clean, `judgeRequirements(key, true)` marks the stage done without a session. Its siblings use `recheckHeldSpending(hold)`. Moving on by hand at a hold that is still refused is intended (`src/requirements/run-controls.integration.test.ts`, around line 311).
- **AC-CHOICE-01, a hold or wait on an activity that hasn't started ignores its new choice:** `recheckHeldSpending` (line 2060) reads the held session's old agent and model, and Start again isn't offered there (`stoppedPhase`, around line 11327). A usage wait whose choice becomes Cursor never ends: `askReading` (line 11661) returns at once for Cursor, and `cursorReadingArrived` only tries `fallbackEndsWait`. Claude Code and Codex have `claudeReadingForOtherChoice` and `codexReadingBeforeStart`.
- **AC-ROUTE-01, AC-ROUTE-02, AC-ROUTE-05, a usage wait under Always, before the activity starts:**
  - `fallbackEndsWait` (line 11782) asks `forecastDecision`, which ignores usage under Always, so the fallback just refused at its limit is reported as usable. A Claude Code fallback is launched again at once, refused again, and stops at Needs you instead of waiting for its reset.
  - A Codex fallback never resumes: `decideLaunch(key, true)` reads Codex's account only under Threshold, so `fallbackReadyProblem` says the reading names no stable account, and `codexReadingBeforeStart` is never reached.
  - `waitAgent`, `stopWaitOnUnusableChoice`, `sameAsRefused`, `claudeReadingForOtherChoice` and `codexReadingBeforeStart` use `notStartedChoice`, which is Fallback 1. When Fallback 1 was skipped and Fallback 2 was refused, the wait watches, or stops over, Fallback 1. The fresh-session command at the stop has the same cause (`src/engine/snapshot.ts`, line 1392; `src/control/projection.ts`, lines 586 and 639).
- **AC-ROUTE-03, merge and plan push after a restart:** `decideAfterDelivery` (around line 6215) only judges or resumes an existing session, so `ensureDecision`'s continuation after a settled pre-work refusal (line 2534, phase 14) is never reached and the remaining fallbacks aren't tried.

### Resuming and messaging
- **AC-SPEND-04, the browser disables Resume after a failed optional reading:** `billingHolds` (`view/src/lib/agents.ts`, line 34) uses Claude Code's strict launch billing, not `resumeBillingTarget`. One failed `claude auth status` greys out Resume on `NeedsYou`, `PhaseHandoff`, `PausedHold`, `Waiting` and `Paused`, while `kiln resume` works.
- **AC-SPEND-04, a live message to Claude Code is refused the same way:** `acceptLiveMessage` (around line 1340) reads with the strict target, so a failed optional reading answers "The running conversation's billing changed."
- **AC-SPEND-02, AC-SPEND-04, live feedback has no billing check:** `deliverFeedback` (line 8202) writes to the running stage without the check `acceptLiveMessage` makes, so a switch to a separately billed route isn't caught before further work.
- **AC-SPEND-04, Cursor's last check on a resume is strict:** the Cursor branch of `runProcessOnce` (around line 9933) builds its target with `billingTarget`; Claude Code and Codex use `sessionBillingTarget(session, cause)`. A failed optional reading while Cursor reopens ends the resume.
- **AC-SPEND-04, Cursor's terminal resume command is withheld:** `inspectCursor` (`src/billing/cursor.ts`) returns no continuation terms when `agent bedrock status` fails to run or no version is reported, so the browser and `kiln handoff` drop the command. `inspectCursorContinuation`, which Kiln's own Resume uses, tolerates both.

### What a Cursor session shows and does
- **AC-RUN-02, AC-RUN-03, a Cursor usage limit shows Claude's account:** `limitView` (`src/engine/snapshot.ts`, line 1623) has only a Codex branch, so a Cursor refusal shows the Claude account, its allowances and its resume time. `waitingCopy` (`view/src/lib/usage-limit.ts`) then promises readings every 5 minutes and an early resume after switching accounts; Cursor resumes only at its reset (`armResetReading`). `kiln status` carries the same facts.
- **AC-RUN-03, the resume message names the wrong account:** `resumePrompt` (`src/session/prompts.ts`, line 322) tells a Cursor session it was resumed "on the Claude account signed in now."
- **AC-RUN-02, AC-RUN-03, sleep isn't recognized:** `sleepInterruption` is applied to Claude Code (`src/session/claude-session.ts`, line 498) and Codex (line 10218), never Cursor. A Cursor session that doesn't survive the computer sleeping stops as an ordinary failure instead of being resumed (Kiln v1 AC-KEEP-04).
- **AC-RUN-02, progress is wrong or missing:** `runLastOutputAt` (`src/session/claude-session.ts`, line 196) reads only `events.jsonl`, which Cursor never writes, so the last output is always the run's start (callers: lines 9706, 10443 and 13142; `src/engine/snapshot.ts`, lines 1423, 1566 and 1613). Cursor's tool line is only the tool's name (`src/session/cursor-session.ts`, line 569), so every command shows as "Shell" and `observedDeliveryActivity` (`src/engine/snapshot.ts`, line 2214) never recognizes merging, deploying or verifying.
- **AC-RUN-02, Cursor is called Codex:** `detailRows` (`view/src/lib/progress.ts`, line 342) labels Cursor's chat "Codex conversation", and `startAgainControl` (line 4659) calls an unsettled Cursor launch "a Codex safety problem".
- **AC-RUN-03, no reason a Cursor conversation can't be reopened:** lines 1629 and 13112 return reason `cursor` with no `detail`, and `view/src/components/CarryOnCard.svelte` (line 39) prints only `detail`. The sentence exists in `reopenSentence` (`src/engine/reopen-check.ts`).

### The recorded fallback decision
- **AC-ROUTE-04, merge and plan push:** before launch, `mergeAgent` and `afterDeliveryView` (`src/engine/snapshot.ts`, lines 956 and 1964) give only the forecast agent's name, with no sign it is a forecast, no first choice, position or reason. After launch, `mergeRow` and `pushRowFor` carry no fallback facts, and `Complete.svelte` shows only agent and model. Once the build a push led to starts, that push's details lose the decision, because `detailsLaunchRoute` (line 2731) looks only in the current execution.
- **AC-ROUTE-04, requirements stages:** a stage's details never show the Codex stand-in (`PhaseDetail.svelte`, line 80, reads `row.details`, which a stage lacks; `stoppedFallback` copies only `fallback`). `stoppedFallback` (`src/engine/snapshot.ts`, line 800) is set only for a stop or wait, so a stage held by billing, or interrupted before its first response, shows no decision. A finished stage's row shows "Fallback N" but not why.
- **AC-ROUTE-04, held, unlaunched and earlier work:** any activity held by billing before its first run has no `details`, so no decision shows. The decision of one stopped before its session was created lives in memory (`unlaunchedRoutes`, line 2376) and is lost on restart. A phase finished in an earlier execution shows its position with no reason in the browser.
- **AC-MODEL-06, AC-ROUTE-04, the wrong source is named:** `launchSource` (`src/engine/activity-models.ts`, line 244) returns the Codex stand-in sentence before checking whether a fallback was used, so a stop on a Cursor fallback is explained as Codex becoming the first choice.

## Carried forward from Phase 16
- Line numbers above are at e5841790; phase 16 moved much of `src/engine/engine.ts`, so find each place by its function name.
- After a refusal, `decideLaunch` gets the positions still open from `passedOver` (`src/models/ordered-route.ts`). `fallbackReadyProblem` and `fallbackLaunchChecks` treat a fallback without the method as unready for requirements stages and the plan read.
- `spendingTargets`, `plannedChoices` and `plannedRoutes` take `planRead`: passing `true` adds the waiting plan read to the billing cards and refresh, and it stays out of Start's own hold.

## Phase dependencies
16 (it settles how a missing method makes a fallback unready, which the route checks here share). Failures that predate this PRD's work are in phase 14's "Known failures, not this PRD's".
