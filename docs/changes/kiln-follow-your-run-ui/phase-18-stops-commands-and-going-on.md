# Phase 18: Every stop says what holds it, has the right command, and can be passed over

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "A Session's Question", "What a Stop Lacks", "Stops of the Whole Run, and After a Restart", "Terminal Commands", "Going On Without a Fix"
**Model tier:** standard

## Summary
A stop shows the question or the missing work it is about, on the right card. Its command goes to the right session. The choice to go on without a fix appears every time it should, and says what really happens next.

## Acceptance criteria covered
AC-STOP-01 (completes it; owned by phase 5), AC-STOP-02 (completes it; owned by phase 5), AC-STOP-03 (completes it; owned by phase 5), AC-STOP-04 (completes it; owned by phase 5), AC-WAIVE-01 (completes it; owned by phase 5), AC-WAIVE-02 (completes it; owned by phase 5)

## What the audit found missing
Functions are in `src/engine/engine.ts` unless another file is named.

- **AC-STOP-01:**
  - A question from the session that prepares a phase's prerequisites is lost: `judgeEndedSession` returns `advancePreparation()` without waiting for it, so its `finally` clears `lane.endedRun` before the stop is recorded. The same after a restart, where the call in `drive` sets no `endedRun`.
  - A stage's or preflight's usage wait that becomes a stop after a restart lists nothing missing, because `recheckWait` saves an empty list (then `waitToStop`, from `applySettings` or the end of the wait).
  - A preflight stopped on what it found loses its card when the wait of the phase behind it becomes a stop (`behindPreflight` returns nothing once that phase has a stop).
  - A finished phase that stops again while other phases run, as when only the layout of its document changed, has no card and no command (`findUnresolvedDelivery`; `phasesInProgress`; `workInProgress` in `src/engine/run-state.ts`). This also completes AC-STOP-02.
- **AC-STOP-02** (`settlementOf` and `stopTerminal` in `src/engine/terminal-view.ts`). Problems Kiln itself found, whose command still reopens the work's conversation without a word of them, instead of starting a new session told what Kiln found. Found by comparing the check names Kiln records for its own findings (`recordStop(` in `engine.ts`) with the cases in `settlementOf`:
  - "Agent selection and readiness", when a session had been refused before it began.
  - "Codex launch settings".
  - "Main checkout", at the push of new phases' plan (`planPushFolderProblem`).
  - "<repository> worktree", at the merge (`mergeFolderProblem`).
  - A finished phase that stops again after its folder was removed: the new session is told of the missing folder, not of the problem.
  - Done when no problem Kiln records as its own finding reopens a conversation that was never told of it.
- **AC-STOP-03, stops of the whole run:**
  - A phase plan that can't be read, found while a session resumes (`resumeSession`) or as one ends (`doneCheck`, `judgeEndedSession`), stands on that work's card instead of the card above the others. `planReadStop` in `src/engine/stopped-phase.ts` accepts only stops of the kind `plan`.
  - The reverse: a phase whose repository Kiln can't add, with no checkout to choose, is shown as an unreadable phase plan. One at a time it has no card at all (`planReadStop`; recorded in `driveLane` and `drive` after `addNamedRepositories`).
- **AC-STOP-03, the card after a restart** (`restartView` in `src/engine/work-cards.ts`, `RestartCard.svelte`, `InterruptedHold.svelte`):
  - It says work carries its conversation on when the saved conversation is gone, so it will stop instead (`checkInterrupted` tests that only for stages and the preflight).
  - It says so too when a stopped preflight still holds that work, and doesn't say that a billing decision holds a waiting phase.
  - One at a time, with a preflight ahead of a phase waiting for usage, it says the preflight carries on, but `drive` returns at the wait before it reaches `drivePreflight`.
- **AC-STOP-04:**
  - In that same state, turning **Resume after a usage limit** off leaves the phase's wait card (`applySettings`), and the card says the phase goes on after the preflight though it goes on when its own wait ends (`goesOnHeldBy`).
  - Waiting work that was moved to another agent doesn't name the limit that is used up, though Kiln knows it (`waitWords` in `view/src/lib/usage-limit.ts`). `usage-limit-copy.test.ts` and `model-tiers-agents-screens.test.ts` hold today's words.
- **AC-WAIVE-01, the choice never comes, or comes once and never again** (`recheckStop`, `markCompleteOffer`, `stopRun`):
  - A phase or audit that already ran and then stopped at "Agent selection and readiness": **Check again** runs no completion check, so the offered choice is always refused (`waiveStopped`, `completeWaivedAudit`).
  - A phase whose fallback, used for everything, can't start: `selectionIssue` ignores the problem, so **Check again** clears the stop and Kiln records it anew as its own.
  - A finished audit stopped by a failed activation check (`findUnresolvedDelivery`): **Check again** tests only the audit's own delivery.
  - An audit that can't be made ready, once the problem was passed over and the snapshot of the work fails again (`completeAuditAtOnce`, `nextActivity`): each **Check again** finds it already passed over, clears the stop, and Kiln records it anew.
  - A requirements stage that stopped under a billing hold: the person's check is saved on the stage's stop, and `stopRun` reads the hold's.
  - After a question about an audit whose new phase documents don't read, the press itself fails: `assignAuditObligations` in `src/engine/development-owners.ts` reads the plan from before them.
- **AC-WAIVE-02, what the question says** (`goingOn`, `afterRequirements`, `afterGoingOn`, `holdAfter`, `mergesItself`; `src/engine/going-on.ts`):
  - When the phase plan check is what is passed over, the next step and the phases that start come from the plan as it last read, not from the documents Kiln will build from (`forecastNext`, `startsAfter`).
  - After an ordinary stage it always says Kiln goes on with the requirements, though a stakeholder review that is due and current stops the run, or the build is next.
  - A stage whose push failed doesn't say its work isn't pushed, or that resuming would finish it (`stageWork` counts only uncommitted files).
  - At a final pull request stopped before its session ran, it doesn't say there is no pull request.
  - It names phases that still wait for another unfinished one as starting now (`phasesWaitingFor` in `src/engine/phase-schedule.ts`), and leaves out a phase that still waits for the person.
  - It says the run pauses before a review, though reaching the review drops the pause.
  - It promises that phases start or resume while an unfinished preflight holds them, and that Kiln merges by itself while the home screen's exit holds the run.

## Phase dependencies
3 (the cards); 5 (stops, their commands and going on); 6 (the terminal's answers); 7 (stops and restarts); 10 (the stops' words and the question); 14 (the same stops, commands and questions)
