# Phase 7: Name a Kiln run's steps and audits as its record says

**Closed:** 2026-12-09

**Added by delivery audit:** 2026-12-09, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Phase membership and audit decisions](kiln-home-next-step-technical-design.md#phase-membership-and-audit-decisions) · [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

A line for a Kiln run names its steps the way the run's record and its own page do: the next phase with its title and place in the plan, an audit loop in the page's words, the right occurrence of a skill the plan repeats, and Kiln's own merge as the step it is on. The two audits count as done only once the run will not run them again, an audit turned off shows Skipped on every kind of line, and a source-material line shows its folder and when it last changed.

## Acceptance criteria covered

AC-NEXT-02 (completes it; owned by phase 4), AC-NEXT-04 (completes it; owned by phase 4), AC-PATH-08 (completes it; owned by phase 5), AC-PATH-09 (completes it; owned by phase 3), AC-LINE-02 (completes it; owned by phase 5)

## What the audit found missing

- **AC-NEXT-02:** a live run that is paused, held, or open and not started, with a phase next, reads "Next session runs implement-from-requirements Phase 4", with no title and no "(5 of 7)" or "the only phase". `liveNext` in `src/home/scan.ts` passes `line.following` through, and `runSteps` in `src/engine/run-words.ts` names a phase only by `phaseName`. It should name the phase with `phaseStep(leaves, leaf)`.
- **AC-NEXT-02:** a run stopped by Pause now names the phase after the interrupted one as next. `runSteps` takes `liveControl.pauseNow.activityKey` as the current step, then names the row after it as following, but the interrupted phase is the one the run takes up again.
- **AC-NEXT-02:** a started run whose requirements closed with no phase plan, its PRD not closed, and its home not running leads with the delivery audit instead of "Build the whole PRD". The `buildFrom` branch of `scanRepository` in `src/home/scan.ts` reaches the audit choice with no leaves, and the run's audits are still to come.
- **AC-NEXT-02:** for a Kiln run that isn't live, a plan that repeats a skill names the first occurrence of that skill, whichever occurrence is next. `recordedStep` in `src/home/scan.ts` uses `plan.stages.findIndex(one => one.skill === step.skill)`. It should match by occurrence key (`planKeys` in `src/requirements/plan.ts`).
- **AC-NEXT-04:** a line running a delivery or test audit loop says "Delivery audit" or "Test audit", not the run page's "Delivery audit loop 2 · max 4" or "Fixing tests · batch 1 of 3 from test audit loop 1". The `own` match in `runSteps` (`src/engine/run-words.ts`) accepts only labels starting "Running " or "Implementing ", and `positionText` labels start with neither.
- **AC-PATH-08:** while a Kiln run does its own merge after delivery, the line says Running now · Merging, but the Merge mark's tip says Next. `runSteps` names no current step in the `complete` state, so `liveAt` in `src/home/scan.ts` falls back to `{ at: "frontier", status: "next" }`. The step it is on should carry the line's lead.
- **AC-PATH-09:** a run stopped in its last allowed loop shows that audit done. `runAudits` in `src/home/audits.ts` counts `kindClosed`, which counts a loop when it is allocated, not when it is settled.
- **AC-PATH-09:** a test audit that reports `changedImplementation` sends the run back to the delivery audit (`auditNext` in `src/audit/workflow.ts`), but the home still shows both audits done. It then names the pull request or delivery as next, or offers the merge. `runAudits` does not read that result or the delivery audit's currentness as `auditNext` does.
- **AC-PATH-09 / AC-PATH-05:** a line for a run started from source material always draws both audits to come, even when the run turned one off. The `buildTrack` call in the source-run loop of `scanRepository` (`src/home/scan.ts`) passes fixed `to_come` audits instead of `runAudits`'s answer.
- **AC-LINE-02:** source-material lines (Ready, Not ready yet, Set aside) have no Last changed under More. `addSource` in `src/home/scan.ts` never sets `lastChanged`.
- **AC-LINE-02:** Documents shows a file instead of the folder: a ready brief or intake record gives `${path}/${local}` (the `addSource("ready", …)` call in `scanRepository`), and planned PRD lines give `one.list`, the initiative list file (the `where: one.list` and `where: copy.list` values in `scanRepository`).

## Phase dependencies

3 (the run's audit status), 4 (the live run's step names and the next-step chain), 5 (the track, its tips and the line's facts under More)
