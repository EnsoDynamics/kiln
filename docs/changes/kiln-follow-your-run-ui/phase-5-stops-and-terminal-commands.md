# Phase 5: What a stop needs, and a terminal command that goes on from it

**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "A Session's Question", "What a Stop Lacks", "Stops of the Whole Run, and After a Restart", "Terminal Commands", "Going On Without a Fix"; in "Data Models", a stop's `question` and a check run's `askedBy`; in "Interfaces", the snapshot's `runStops` and `restart`, and `kiln waive-and-advance` without `--confirm`; in "Verification", the live proof
**Model tier:** demanding — AC-SESSION-03 requires that a command never opens a second session on files Kiln is working on or will go back to by itself, across pauses, usage waits, restarts and shared folders (concurrent work; two sessions on the same files can lose uncommitted work)

## Summary
Work that stops keeps its card, which says what is missing, or the question the agent asked, and how to go on. Every stop, pause and review that a session can go on from has a terminal command, which opens the same conversation or a new session that is told where things stand, and it shows only once Kiln has let go of the work. Going on without a fix is offered only when it should be, and says exactly what will happen first.

## Acceptance criteria covered
AC-STOP-01, AC-STOP-02, AC-STOP-03, AC-STOP-04, AC-STOP-05, AC-WAIVE-01, AC-WAIVE-02, AC-SESSION-03, AC-SAME-02 (also applies to this phase's work), AC-SAME-03 (also applies to this phase's work), AC-KEEP-01 (also applies to this phase's work)

## Out of scope for this phase
The card of a pull request that waits, merges or is merged, and giving each stop's command in `kiln status` (Phase 6).

## Phase dependencies
1 (the run page, the marker and the plan's rows, which a stop changes); 3 (the card of work in progress, and the agent's last message); 4 (the Review tab, where a review's command and a stop during feedback stand)

## Phase-specific notes
- From AC-KEEP-01's table, this phase places what stands on the card of stopped work.

## What Phase 3 hands this phase
- Work that has stopped, waits for usage or was interrupted still has the card of the earlier pages (`WorkCard.svelte`, and `PhaseCards.svelte` beside other phases). The new card (`ProgressCard.svelte`) covers running, pausing, paused and next. `inProgressCard` in `view/src/lib/phases-in-progress.ts` decides between them.
- `TerminalCommand.svelte` is the one box a command stands in, with its copy button and what shows in its place while Kiln is lost. A paused card's command comes from `stop.resumeCommand`, or the new session's command when its conversation is gone.
- What an agent said last is read by `src/session/agent-activity.ts` for all four agents, live and from a saved session, and stands on `work[].said`.
- `kiln-parallel-phases-technical-design.md`, §The Run's Page, carries this design's line for the page's arrangement only. The card for a plan that can't be read or a feature branch that isn't current is this phase's to add to that line.
- Pausing works only on macOS, so the tests that pause a session are skipped elsewhere. `src/engine/resume-all.integration.test.ts` and `src/server/run-pause-browser.integration.test.ts` show how a paused run is set up on any system.
