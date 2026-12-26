# Phase 11: Pauses, session pages and the terminal say what is running and what will start

**Closed:** 2026-12-23

**Added by delivery audit:** 2026-12-23, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Header Line", "One Card", "Messages", "One Answer for Every Stop", "Pausing", "Resume Them All", "The Session Page", "Command Line"
**Model tier:** demanding — AC-SESSION-03 requires that a command never opens a second session on files Kiln is working on or will go back to by itself, across restarts, usage resets and a preflight ahead of interrupted work (concurrent work; two sessions on the same files can lose uncommitted work)

## Summary
A pause takes hold when it should and says exactly what it waits for. A finished session's page offers its command only while nothing will start by itself, and the header, the home screen and the terminal name the same work in the same words.

## Acceptance criteria covered
AC-JOURNEY-04 (completes it; owned by phase 1), AC-PARALLEL-02 (completes it; owned by phase 3), AC-PAUSE-01 (completes it; owned by phase 3), AC-PAUSE-02 (completes it; owned by phase 3), AC-PAUSE-03 (completes it; owned by phase 3), AC-MESSAGE-01 (completes it; owned by phase 3), AC-SESSION-01 (completes it; owned by phase 3), AC-SESSION-02 (completes it; owned by phase 3), AC-SESSION-03 (completes it; owned by phase 5), AC-CLI-01 (completes it; owned by phase 6)

## What the audit found missing

Two causes sit behind several criteria:

- **A phase whose session isn't running counts as running.** `headerPhaseState` in `src/engine/engine.ts` gives "running" to a phase still being prepared, to one whose session ended while Kiln checks it or merges it back, and to one whose launch a billing decision holds. `run-words.ts` and the caller of `runStopLine` set the last apart with `launchHeldByBilling`; `pauseEach`, `pauseAlone` and `pauseWords` in `src/engine/work-cards.ts` don't.
- **A preflight beside phases** (`engine.preflightBeside`) isn't in what the header line and `kiln status` read.

By criterion:

- **AC-PAUSE-01:** over several phases, **Pause now** promises that every phase stops within seconds and stays open, also for one being prepared or held by billing, which has nothing to stop and gives its place back (`pauseEach`). The later choice says such a phase finishes and merges back (`pauseWords().after`). On a phase's session page, **Pause now** is turned off with no reason while that phase is prepared, checked, merged back or held (`pauseAlone`); `pauseOne` has the words.
- **AC-PAUSE-02:**
  - A pause carried through **Start from the base branch** names the phase it waits for in `record.pause.requestedFor`, which is never published. The band and the header name the work in progress instead (`pauseView` in `src/engine/snapshot.ts`, `pauseWords`, `chosenPause` in `src/engine/run-view.ts`); `src/control/projection.ts` reads it.
  - With 2 or 3 phases at once, that pause never takes hold: `standingHold` in `src/engine/engine.ts` holds the run for any `requestedAt` without testing `pauseDue`, so `goesOn` gives back the place of the very phase the pause waits for.
  - One at a time, when the next phase names a repository Kiln can't add, `drive` records that stop before it tests `pauseDue`. The page then says Kiln pauses when that next phase is done.
  - While the run's **Pause now** takes hold, the page never says that a background process or another obstacle holds a phase up (`runPauseView` in `src/engine/snapshot.ts`, `pauseWords`), as a single session's pause does (`pausingRow`).
- **AC-PAUSE-03:** beside a phase whose launch is held by billing, the band leaves out that nothing is running (`moving` in `pauseWords`).
- **AC-PARALLEL-02** (`workHeading` in `src/engine/work-cards.ts`):
  - With a preflight in progress it names one phase when several start after it (`startsTogether` is read only when nothing is in progress).
  - It can say "Phase 3 waits for phase preflight-9c1".
  - After **Exit after the current step** on the home screen it says the next phase starts, and the next card says Kiln starts it next (`nextCard`), because both read `snapshot.exit.waiting`, which is set only for the run's own exit. `snapshot.exit.holds` is set for both.
- **AC-MESSAGE-01** (`messageOf` in `src/engine/work-cards.ts`):
  - An interrupted phase or audit on Codex, or on an agent that takes no messages here, is said to take them once Kiln has resumed it.
  - A merge that waits, is interrupted or is stopped without **Resume**, and a stage stopped for a step before the PRD, have no line. `work-cards.test.ts` pins the second one's missing reason.
- **AC-JOURNEY-04:**
  - A preflight beside two or more phases: `headerLine` in `src/engine/run-words.ts` reads `parallelHeader.state`, so `kiln status`, `kiln run` and the home screen say "Interrupted · Phases 3 and 4" while the preflight runs or stands stopped.
  - After a restart with several phases all waiting for usage or paused, the state isn't **Interrupted** (`runWords` returns the phases' label before it reads `restartReview`).
  - `formatDecisionLine` in `src/underway-output.ts` prints "Interrupted" over a phase that needs the person.
  - "Home screen exiting" never shows: `src/server/local-server.ts` adds `home` to the snapshot after `withRunView` has worked out the header. `run-view.test.ts` puts `home` in by hand, so it can't notice.
  - The terminal names a requirements stage by its internal key ("Phase req-445e4b44-…") instead of its number: `pauseLabel` in `src/control/projection.ts`, `describeStop` and `emitSessionEvent` in `src/engine/engine.ts` (printed by `src/kiln-command.ts`). In `describeStop` a merge and a plan push fall through to "phase …" the same way, and a pause between stages reads "before the pull request".
  - The next stop leaves out a later phase that will stop because it merges early and **Allow early merges** is off. `nextStop` in `src/engine/run-view.ts` reads only `row.attended`; the Settings tab already works the stop out (`earlyMergeStops`).
- **AC-SESSION-01:**
  - No "Ran for" on the page of a finished stage or review once the build has started, nor on a stage or phase an earlier run finished. `src/engine/snapshot.ts` sets `timing` only on `requirements.rows`, `sessionRow` in `view/src/lib/plan.ts` drops `runningMs`, and `earlierExecutionSession` in `src/engine/engine.ts` gives neither.
  - An earlier run's **Push the plan** page has neither a command nor a line, also AC-SESSION-03: its row in `phasesSection` (`src/engine/run-view.ts`) lacks `execution`.
- **AC-SESSION-02:** `pauseAlone` says a phase carries on when its launch is held by billing, and leaves out the phases that wait with the reason `run_held`.
- **AC-SESSION-03:**
  - Work interrupted in the PRD's folder behind a stopped preflight is offered its conversation as finished work, though Kiln will resume it itself (`finishedTerminals` in `src/engine/terminal-view.ts` doesn't read `doneAt`). This is the one that can open a second session on the same files.
  - Finished work's command shows while Kiln is set to start a phase at an account's reset: with **Resume after a usage limit** off and a phase held as `account_at_limit`, `watchLimitResets` starts it, and neither `runAtRest` nor `anythingStartsSoon` knows.
  - `runAtRest` counts interrupted work under a pause as working, so finished work has no command.
  - On the Folder missing page every session page says Kiln is still working.
  - A phase finishing under the run's pause is said to be stopping (`heldLine`).
  - A session that has ended while Kiln checks it, or hasn't started, says "Pause it first" (`never` in `workTerminal`).
  - The page of the session that wrote a waiting review has neither once a feedback session ran after it (`runFacts` in `src/engine/run-facts.ts`), and neither has the plan push's page while the push is `accepting`.
- **AC-CLI-01, `kiln status` gives no command for:**
  - One piece of work stopped by **Pause now**, with nothing beside it: `statusProjection` in `src/control/projection.ts` asks `stopAnswer` (`src/control/terminal-facts.ts`), which takes only a card at Needs you, and prints "There is nothing to run in a terminal for this."
  - A preflight beside phases that is interrupted or waits after a restart (`pausedAnswer`, `parallelFacts`).
  - A stopped preflight beside phases when the whole run is stopped too (`beside` in `terminalText`).

## What phase 10 hands over

- **After a restart:** the published `restartReview` names a split phase by the part it is on (`restartReviewView` in `src/engine/snapshot.ts`), while the engine's own review keeps the key the session was launched with. Work interrupted or waiting in the PRD's folder behind an unfinished preflight is in that review (`behindPreflight` in `src/engine/engine.ts`), so AC-SESSION-03 can read it there.
- **What goes on after a stop:** `holdAfter`, `resumedAfter` and `startsAfter` in `src/engine/engine.ts` say what holds the run, which interrupted phases Kiln picks up again and which phases start. They word the question before going on.
- **Names:** `heldUpBy(key)` names the step a plan or readiness problem holds up when the stop is saved on finished work. `nameInSentence(key)` names the work itself.

## Phase dependencies
1 (the header); 3 (the cards, pausing and the session page); 5 (commands); 6 (the terminal); 7 (pauses and restarts beside a stop); 10 (the restart review's keys and the work behind a preflight)
