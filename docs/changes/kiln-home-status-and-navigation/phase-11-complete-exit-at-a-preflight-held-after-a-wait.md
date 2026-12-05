# Phase 11: Exit a run held before a preflight that came due at the end of a wait

**Closed:** 2026-12-04

**Added by test audit:** 2026-12-04, after every planned phase and completion phases 5 to 10 closed. It builds what phases 3 and 5 left out of the criterion below.
**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Exit after the current step" (What is not held; Keep Kiln open: "on exit, its wait stays saved"); "Stopping a run"
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** demanding

## Summary
When the home screen exits after the current step and one of its runs is held before a build preflight that came due as its usage-limit wait ended, the run stops when the home screen asks it to, and the next time it runs it runs the preflight and then resumes its waiting session.

## Acceptance criteria covered
AC-EXIT-04 (completes it; owned by phase 3)

## What the audit found missing
- **AC-EXIT-04:** Kiln's own resume at the end of a usage-limit wait (`resumeWait(…, "limit_resume")` in `src/engine/engine.ts`) submits an automatic `resume` command. Its dispatch (`applyControl`, `case "reply": case "resume"`) waits while `controlDispatch === receipt && (driving || checking)`, and when the run holds before the due preflight (the engine loop's `holdsHere()` setting `requestedResume.atPreflight`), `checking` stays set, so that command stays `in_progress`. Two failures follow, both seen in a test built from `exit-hold.integration.test.ts::holds before the preflight due at the end of a usage-limit wait…`: (1) `stopForHome` (the home's `POST /api/control/v1/stop`) calls `announceExit`, which waits on `commands.settled()`, so `onExit` never fires and the run never stops; the home's `stopChild` got a 202, sends no signal, and waits on the child's exit, so the home screen never exits either. (2) A run stopped there anyway (`engine.stop("sigterm")`, then `reopenFromDisk()`) reloads that command as `indeterminate` ("Controller stopped during an effect"), so `commands.blocked` holds, `decide({ resume: true })` returns `needs_you` with `again: true`, and neither the preflight nor the session's resume runs. The same parking may apply when the person's Resume now, pressed on the page or as `kiln resume`, ends the wait: a `resume` command dispatched the same way; check it with the same test.

## Phase dependencies
3 (the exit hold and the home's stop request); 5 (the hold before a due preflight at the end of a wait).
