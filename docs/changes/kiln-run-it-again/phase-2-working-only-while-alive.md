# Phase 2: Show a session as working only while it is, in a running Kiln and a restarted one

**Closed:** 2026-12-23

**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Architecture" (item 2), "Design Decisions" (a recorded pid with no start identity at startup, how often the process watch runs), "Showing Working Only While It Is" (all of it; the mask on a step that is starting is Phase 1's), "Settling" ("At startup"), "Snapshot" (`unconfirmed` on `current` and on the rows, and the paragraph under the block on what the view shows for it), "Command line" (`working_sessions`, `unconfirmed_sessions`, the home screen), "Data Models" (Older runs)
**Model tier:** demanding — AC-LIVE-02 and AC-HOLD-04 require a session to be recorded as ended only once its process is gone, and a launch settled at restart to count once and never be carried out again by itself (concurrent and repeated work; a live session taken for ended gets a second session in its worktree, which damages the work there and running it again doesn't put right)

## Summary
The run page, the home screen and `kiln status` show a step as working only while its session is being started or its process is alive, and an open page changes by itself when a process ends without Kiln seeing it end. A Kiln that is started again checks each saved session's process before showing anything as working, records the ones that are gone as ended, settles every instruction it can from the run's records, git and processes, and carries on by today's restart rules.

## Acceptance criteria covered
AC-LIVE-01, AC-LIVE-02, AC-HOLD-04, AC-HOLD-01 (also applies to this phase's work)

## Out of scope for this phase
The card for an instruction that is still held after a restart, Exit against a held instruction, and Stop waiting with its saved review barrier (Phase 3). The stopped audit's page and running an audit again (Phase 4).

## Phase dependencies
1 (the run records with their attempt IDs, try counts and handoff evidence; the test for a launch that ended before it began; the launch series; settling a launch's instruction)

## Phase-specific notes
- An instruction Kiln still can't determine after a restart stays held with today's refusal. Phase 3 gives it the card.
- The Delivery section's schema-35 incident fixture, reopened twice, is this phase's proof of AC-LIVE-02 on the saved state of the 2026-12-18 run, with the missed exit and the crash between tries.
- "Changes to Earlier Designs": the pointers for a restarted Kiln and the unconfirmed session state (Kiln v1 §Interruptions, sleep and resume and §Snapshot's unconfirmed state; Requirements Stages' `RequirementsRow`; After Delivery's `MergeView` and `PlanPushView`; Home Status and Navigation §The Home List; Parallel Phases' `inProgress` and `phases_in_progress`; Bot Control's `unconfirmed_sessions` and a launch's instruction settling once its process is gone).

## Carried forward from Phase 1
- An automatic series cut off between launches (Kiln stopped or crashed) leaves its saved prompt beside its first session, in `pending-launch.json`. Nothing reads or removes it yet: carrying the series on (AC-HOLD-04) starts from `readPendingLaunch` in `src/state/pending-launch.ts`, and this phase removes the file once the series ends.
- While a launch is starting, the stop or wait it is to end is missing from the live record and present in the saved one (`withholdEnd` in `src/state/records.ts`). A restarted Kiln therefore loads it as an ordinary stop or wait, and `dropEndedEnds` in `src/engine/engine.ts` already drops one whose latest launch got further than failing to start.
- `reconcileClaudeHandoff` (`src/session/claude-handoff.ts`) runs when a run ends and on Check again. The startup call the design asks for is this phase's.
- `src/test-support/launch-failures.ts` holds the failure injection: identity reads that fail, scripted agents, and `instruct` for a journal command.
- Three integration tests already failed on this branch before Phase 1 changed any code (checked 2026-12-22, each run alone on the untouched branch): both in `src/kiln-run-exit.integration.test.ts`, and "installs from a run's page while the home screen waits to exit" in `src/home/home-update.integration.test.ts`.
