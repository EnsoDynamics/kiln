# Phase 10: Every stop has its card, the right facts and a way on

**Closed:** 2026-12-23

**Added by delivery audit:** 2026-12-23, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "One Card", "What the Agent Said and Is Doing", "A Session's Question", "What a Stop Lacks", "Stops of the Whole Run, and After a Restart", "One Answer for Every Stop", "Going On Without a Fix", "The Card" (the merge)
**Model tier:** standard

## Summary
Whatever stops, and whenever Kiln is reopened, the stopped work keeps a card with its own words, its limit and a command that works. Going on without a fix is offered whenever a check can't finish, and its question says what Kiln really does next.

## Acceptance criteria covered
AC-NOW-01 (completes it; owned by phase 3), AC-STOP-01 (completes it; owned by phase 5), AC-STOP-02 (completes it; owned by phase 5), AC-STOP-03 (completes it; owned by phase 5), AC-STOP-04 (completes it; owned by phase 5), AC-STOP-05 (completes it; owned by phase 5), AC-WAIVE-01 (completes it; owned by phase 5), AC-WAIVE-02 (completes it; owned by phase 5), AC-MERGE-02 (completes it; owned by phase 6), AC-SAME-02 (completes it; owned by phase 6)

## What the audit found missing

- **AC-NOW-01 and AC-STOP-01, Kiln's own sentence shown as the agent's:** a Cursor CLI or Antigravity CLI session that ends in an error saves Kiln's failure sentence as its result (`cursor_stop` in `src/session/cursor-session.ts`; `antigravity_stop` and `error_during_execution` in `src/session/antigravity-session.ts`). `needsYouView` in `src/engine/snapshot.ts` takes it as `finalMessage` without reading `isError`, and `cardOf` in `src/engine/work-cards.ts` shows it as "Cursor said last".
  - With no message from the agent, the session's last lines of output are never shown. At a usage limit the card shows neither.
  - When Cursor CLI asks a question before writing any text, the card shows the question, then the same question again in Kiln's words. The design rules this out ("nor is the sentence Kiln writes for Cursor CLI").
- **AC-NOW-01, a Cursor message saved late:** `finishTurn` in `src/session/cursor-session.ts` puts final text that trails the Stop hook in the result only, never in the output, and `cardOf` prefers the last message in the output. The card then shows an earlier message as the last one.
- **AC-STOP-01 and AC-STOP-05, no card after the run completed:** once `completedAt` is set, `workCards` in `src/engine/work-cards.ts` returns only the push's and the merge's cards. A stop reopened on the pull request, an audit or a phase then has no card.
- **AC-STOP-01, a refused Resume keeps the question alone:** when **Resume** is refused because a preflight comes first (`preflightFirst` in `controlsNow`, `src/engine/engine.ts`, refused in `submitValidated`, `src/control/commands.ts`), `questionPassed` isn't called, so the list never takes the question's place. The same is missing at the early refusals in `recoverPhase` and `resume`.
- **AC-STOP-01, the last message is lost:** when a new session launched from a stopped requirements stage or pull request can't start, the card has no last message. `restartFacts` in `src/engine/snapshot.ts` and `messageRun` look for the earlier conversation only through `stoppedPhase()`.
- **AC-STOP-02 and AC-STOP-05, a Cursor CLI model the account no longer offers:** once work has started or has a conversation, its card still gives a command naming that model. `reopeningStanding` and `freshOf` in `src/engine/terminal-view.ts` don't judge the model for such work (`freshOf` drops `choice.problem` once started). The command is withheld only when the account's model list was read and lacks the model, never when the list couldn't be read (AC-SPEND-04 of the earlier PRD).
- **AC-STOP-03 and AC-STOP-04, a phase its session split:** after a restart, `restartReview` is published under the key the session was launched with ("3"), while the plan and the work's facts use the part it is on ("3a") (`src/engine/snapshot.ts`, where it sets `restartReview`; `workInProgress`, `pressedWork` and `pressedItems` in `src/engine/run-state.ts`; `restartView` and `cardOf` in `src/engine/work-cards.ts`; `InterruptedHold.svelte`). The bar's marker (which completes AC-JOURNEY-03 for this state) and the cards name the split heading. A waiting part's card has no limit, reset, sign-in command or last message, and its row on the restart card has no limit.
- **AC-STOP-03, work behind an unfinished preflight:** `decide` in `src/engine/engine.ts` sets `review = { single: reviewedPreflight ?? single }`, so work interrupted or waiting in the PRD's own folder behind an interrupted preflight has no row on the restart card and no card of its own.
- **AC-STOP-04, a limit with a check that couldn't be read:** `judgeEndedSession` and `judgeAfterDelivery` in `src/engine/engine.ts` record the stop without the usage limit when the check after the session couldn't be read. The card then has no limit, no reset and no command for another account.
- **AC-WAIVE-01, a check that can't finish without the choice being offered:**
  - A billing hold on a phase that already ran, one phase at a time: **Check again** goes through `recoverPhase` to `updateStop`, which updates the stop's run, while `stopRun` returns the hold's, so the choice never appears.
  - Work that is held (Pause now, or a message whose delivery is uncertain): `recoverPhase` reads `takeoverMaterial` before and outside `askedCheck`. When a repository can't be read, the card gives no reason and no choice, and a choice already offered fails when it is confirmed. `finalTakeoverCheck`, which `recordDone` calls, reads it again, so going on has to work without it too.
  - `recheckAfterDeliveryHold` records a check that couldn't be read as one that finished.
- **AC-WAIVE-01 and AC-WAIVE-02, the next audit can't be got ready, or the plan can't be read once every phase is closed:** the stop is recorded on the last audit, which is done (`nextActivity`'s catch and `recordPlanStop` in `src/engine/engine.ts`). `offerWording` and `goingOn` then offer "Mark the delivery audit done anyway" and say Kiln goes on with the run, though it counts the test audit as passed without running it. The label is **Carry on without fixing it**, and the question says what is skipped. `settlementOf` in `src/engine/terminal-view.ts` reads the same stop.
- **AC-WAIVE-02, what the question says** (`goingOn`, `afterGoingOn`, `afterRequirements`, `forecastNext` and `planInQuestion` in `src/engine/engine.ts`; `goingOnWords` in `src/engine/going-on.ts`):
  - A plan problem found by a phase's or an audit's own check names no document used or left out, because `planInQuestion` is called only when `continueInOrder` is set.
  - With two plan problems only one is mentioned (`if (!rows.size)` in `planInQuestion`).
  - A phase that is already closed is said to be built.
  - With **Merge automatically** on, it says "The run then completes." and not that Kiln merges.
  - A pause already set ("Pause after …"), an exit after the current step, a billing hold or a stop of the whole run is left out, so it says the next phase or audit starts when nothing does (`standingHold`).
  - "The other phases in progress carry on." is said also when those phases are stopped, paused or held. `runStopLine` in `src/engine/stop-words.ts` already tells them apart.
  - A phase that waits only for a free place starts when this one is let go, and isn't named.
  - A preflight's question names one phase when several start together.
  - A preflight stopped by its process-safety check, whose report also lists items, is said to let the work start, though `waivePreflightCheck` applies the report and stops again on those items.
  - A phase whose folder and branch are gone, or that never started, is said to have its work in its own folder (`apart`).
  - Commits of other phases, brought in with the feature branch, are counted as this phase's (`partMerged`, `readPhaseWork` in `src/engine/stopped-phase.ts`).
  - After going on, `workspaceNote` in `view/src/lib/workspace.ts` says the run went on "without its work" also when that work was merged back.
- **AC-MERGE-02:** when the merge's session ended by itself and Kiln closed before it had confirmed the merge, reopening shows the session's summary. `decideAfterDelivery` goes through `judgeEndedSession` to `judgeAfterDelivery`, which passes `mergeSummary()`. A merge confirmed by reopening Kiln shows none.
- **AC-SAME-02:** two commands a person is told to run aren't in the shared control with its copy icon: the permissions fix in `CarryOnCard.svelte` (`reopen.fixCommand`) and the local base branch's in `Delivered.svelte` (`said.command`). `TerminalCommand.svelte` is that control. `merge-with-agent-screens.test.ts` expects the second one's markup.

## Phase dependencies
3 (the cards); 5 (stops, their commands and going on without a fix); 6 (the merge's card); 7 (restarts beside a stop, and the question's words)
