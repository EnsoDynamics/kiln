# Phase 14: Stops, usage limits, their commands and going on without a fix hold in the states still missed

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "A Session's Question", "What a Stop Lacks", "Stops of the Whole Run, and After a Restart", "One Answer for Every Stop", "A New Session's Instructions", "Going On Without a Fix", "Command Line"
**Model tier:** standard

## Summary
Every stop and every wait for a usage limit says what really happened, what goes on by itself and which command goes on from it. Going on without a fix is offered whenever Check again can't settle a stop, and its question names what Kiln really does next.

## Acceptance criteria covered
AC-STOP-01 (completes it; owned by phase 5), AC-STOP-02 (completes it; owned by phase 5), AC-STOP-03 (completes it; owned by phase 5), AC-STOP-04 (completes it; owned by phase 5), AC-WAIVE-01 (completes it; owned by phase 5), AC-WAIVE-02 (completes it; owned by phase 5), AC-SESSION-03 (completes it; owned by phase 5), AC-NOW-02 (completes it; owned by phase 3), AC-CLI-01 (completes it; owned by phase 6)

## What the audit found missing

Unless another file is named, the code is in `src/engine/engine.ts`.

- **AC-STOP-01 and AC-STOP-04, a session that ends while Kiln can't tell whether its last message arrived:** `settleSession` returns before `judgeEndedSession`, and the `finally` of `reconcileTakeover` saves a `done_check` stop with no checks and no question. The card has neither a list nor the agent's question, whose raw block stays in the last message. A usage limit that ended the session is lost too, so the work never waits for it.
- **AC-STOP-02** (`src/engine/terminal-view.ts`):
  - A phase that already ran and whose own workspace can't be made ready reopens its conversation, not a new session told what Kiln found: `settlementOf` has no case for the workspace check (`readyPlace`, `restoreWorkspace`).
  - The same when Kiln's own push of the feature branch is rejected after a finished stage (`ownStep` push in `judgeRequirements`).
  - When a session couldn't be started, the line says the new session already knows the problem, but the file it reads leaves the error out (`goOn`, and `terminalGoOnPrompt` in `src/session/terminal-prompts.ts`). `launchFailure` in `src/engine/stopped-phase.ts` has it.
  - A Cursor CLI conversation's command is withheld as if the account no longer offered its model, because the list holds only the current and the saved choices (`cursorModelGone`; `savedCursorChoices` leaves out what started sessions ran on).
- **AC-STOP-03, AC-STOP-04 and AC-NOW-02, work behind a preflight:** one at a time, a phase that was interrupted or waits for usage has no card while a preflight runs or has stopped ahead of it, and a preflight that runs first while a phase waits has none (`workInProgress` and `piecesInProgress` in `src/engine/run-state.ts`).
- **AC-STOP-03 and AC-STOP-04, what doesn't go on by itself:** `automaticResumeHeldBy` has no case for an unfinished preflight or for the home screen's **Exit after the current step**. The waiting phase says it goes on by itself, its **Resume now** is refused, `runStopLine` (`src/engine/stop-words.ts`) says it carries on, and an interrupted phase says **Resume Kiln** carries it on.
- **AC-STOP-03:**
  - Reopened while the run's **Pause now** stands, the restart card says an interrupted or waiting phase carries on, but **Resume Kiln** leaves it held, and its card then still names a **Resume Kiln** that is gone (`restartView` in `src/engine/work-cards.ts`, `RestartCard.svelte`, `InterruptedHold.svelte`; `laneHold`). `parallel-pausing.integration.test.ts` holds that the phase stays paused, which is right.
  - The card of a whole-run stop leaves out a phase that is still finishing under the run's **Pause now**, because `runStopLine` counts only running and waiting ones. `afterGoingOn` counts the same way.
  - When Kiln only couldn't read the account, the card says "Billing needs a decision" and that nothing starts until the person decides, though Kiln checks again by itself (`runStopHeading` and `RUN_STOP_FIELDS` in `src/engine/snapshot.ts`, `RUN_STOP_WAITS`; `accountCheckFailed`).
- **AC-STOP-04:**
  - Whether a wait is held by a restart is read for the whole run, not for this phase (`waitOf` in `src/engine/work-cards.ts`, `workTerminal`).
  - A limit reached while Kiln prepares a phase's prerequisites (the preparation branch of `judgeEndedSession`), or by a preflight that stops on its safety check (`judgePreflight`), makes a stop with no limit, reset or sign-in command.
  - Work moved to another agent whose limit is also used up says its reset isn't known, though `readingForOtherChoice` has read it (`waitWords` in `view/src/lib/usage-limit.ts`). `usage-limit-copy.test.ts` and `model-tiers-agents-screens.test.ts` hold today's words.
  - A wait that becomes a billing hold loses its limit, its reset and the command for another account (`holdBilling`; `needsYouView` in `src/engine/snapshot.ts` and `stopTerminal` read only the stop's limit).
  - After a change of agent on work its first agent refused, the stop's card offers the new agent's sign-in, not the one whose limit is used up (`stopTerminal`).
- **AC-WAIVE-01, Check again doesn't test what failed:** it clears the stop, Kiln meets the same problem and records a new stop of its own, so the choice to go on never appears (`recheckStop`):
  - a phase that isn't the first open one, whose repository or folder can't be made ready;
  - any phase with that problem once a phase-plan problem was passed over;
  - a requirements stage whose `using-the-enso-method` skill can't be found (`launchRequirementStage`);
  - a Codex launch refused by `prepareCodexLaunch`, saved under another check's name than the one that is tested again.
- **AC-WAIVE-01 and AC-WAIVE-02, a final pull request that was never opened while GitHub can't be read:** the check counts as finished, because `completionRows` drops the reading's error, so the question doesn't say Kiln couldn't finish checking.
- **AC-WAIVE-02, the question names the wrong next step:**
  - After a test audit that changed the implementation a delivery audit follows, and after one that goes on with fixes the fixing session does. A preflight that couldn't start once every phase is built always leads to "the delivery audit" (`forecastNext`).
  - A blocker or business question that is still open holds the run before the final pull request. The question says the pull request opens, also after an audit that couldn't be made ready and after the last phase.
  - A stakeholder review's session: "The review then waits for you", also when the page is missing or out of date, when Kiln doesn't stop at that review, and when the build follows (`afterRequirements`, `driveRequirements`).
  - Feedback at a review that ended without a usable report: "Kiln then starts the build", or that the review waits, though another stage session runs first.
- **AC-WAIVE-02, other sentences:**
  - A phase already done, whose plan entry was opened again, "stays done", but Kiln builds it again (`nextLeaf` in `src/engine/waivers.ts` ignores `doneAt`).
  - For an audit, a stage or the final pull request with work that isn't committed or pushed, nothing says that resuming can finish it. `goingOnWords` in `src/engine/going-on.ts` says it only for a phase.
- **AC-SESSION-03** (`runAtRest` and `finishedTerminals` in `src/engine/terminal-view.ts`): finished work's command is withheld while a phase waits for usage behind a stopped preflight, while the home screen's exit holds the run, and, for a finished phase whose own folder stays, for as long as other phases work.
- **AC-CLI-01:** after a restart with a preflight and a phase both interrupted, `kiln status` gives only the first one's command, and `pause.terminal_command` calls the preflight's "phase 1". A sibling merge's is called "final delivery" (`pausedAnswer` in `src/control/terminal-facts.ts`, `src/control/projection.ts`).

## Phase dependencies
3 (the cards); 5 (stops, their commands and going on); 6 (the terminal's answers); 7 (stops and restarts); 10 (the stops' words and the question); 11 (`kiln status` and the session page's commands)
