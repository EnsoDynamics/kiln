# Phase 7: Complete the home lines' branch marks, stops and times

**Closed:** 2026-12-04

**Added by delivery audit:** 2026-12-04, after every planned phase and completion phases 5 and 6 closed. It builds what phases 1, 2 and 5 left out of the criteria below.
**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Placing" (a stop in the record, a run this home is starting, Pause now); "What a line says" (the branch and its marks, the sentence); "Interfaces" (the status `line`, "What working means")
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
Every home line marks On origin only wherever what it shows is only on origin, and marks Not committed only where something isn't committed. A stop Kiln recorded after the run completed, at the merge or a push of the plan, keeps its line under Needs you once Kiln isn't running, and every stop is named as the run's own page names it. A working line gives the run page's words and a true time while the run prepares a continuation or a Pause now hasn't released, and a waiting run from an older Kiln shows nothing moving. A line whose run this home is still starting offers no Set aside.

## Acceptance criteria covered
AC-ASIDE-01 (completes it; owned by phase 1), AC-GROUP-01 (completes it; owned by phase 1), AC-GROUP-02 (completes it; owned by phase 1), AC-TRACK-03 (completes it; owned by phase 1), AC-GROUP-03 (completes it; owned by phase 1), AC-BRANCH-02 (completes it; owned by phase 1), AC-FETCH-03 (completes it; owned by phase 2)

## What the audit found missing
- **AC-ASIDE-01:** a line whose run this home is still starting is offered Set aside, though its run's state can't be read yet (`src/home/home.ts` `homeExit` counts it as unreadable): `src/home/scan.ts` `scanRepository` sets `canSetAside` in the PRD loop and in the loop for runs from source material without excluding `placed.starting`. The same eligibility reaches `POST /api/home/set-aside` and `kiln home list` / `kiln home set-aside` (`src/home/home-commands.ts`).
- **AC-GROUP-02, AC-GROUP-01:** a stop recorded after the run completed is ignored once the run's Kiln isn't running. `src/engine/engine.ts` `driveAfterDelivery` and `judgeAfterDelivery` record merge and plan-push stops with `completedAt` set, but `src/home/scan.ts` `facts()` computes `stoppedAtNeedsYou` only when `!record.completedAt`. An unmerged run then reads Ready to merge with no word of where it stopped or which check failed, and a merged run whose plan push stopped goes to Finished.
- **AC-GROUP-02, AC-TRACK-03:** a Needs you line names a stop at the merge or a plan push "This audit", and an audit stop "This audit" instead of the audit's name: `src/home/scan.ts` `activityName` calls `src/engine/run-words.ts` `phaseName(key)` with no snapshot, which falls back to "This audit" for every named activity but the preflight. Name each as the run's page names its row (`src/audit/audit-names.ts` `recordedAuditName` for an audit).
- **AC-GROUP-03:** while a run prepares a continuation, its line says "Setting up the worktree…" with the finished run's original start as its time ("3 days on this step"), where the run's page says "Preparing additional work": `src/control/run-line.ts` `runLine` takes the setup words and `engine.record.startedAt` whenever `engine.settingUp`, which `src/engine/engine.ts` `prepareContinuation` sets, and `src/engine/run-words.ts` `runWords` doesn't give the preparation words (`view/src/components/StateHeader.svelte` does). The line needs the page's words and the time preparation began.
- **AC-GROUP-03:** a "Pausing {activity}" line shows no time once the session's process has ended while the Pause now hold isn't released: `src/control/run-line.ts` `runLine` takes `since` from `engine.current`, which is cleared then, with no fallback to the start of the paused activity's latest session run in the record.
- **AC-GROUP-03:** a run from a Kiln without the status `line` that waits for a usage limit shows the moving mark and the moving step: `src/home/scan.ts` `facts()` sets `moving = working && !live?.line?.limit`, which is true when such a run's `feature` is `waiting`.
- **AC-BRANCH-02, AC-FETCH-03:** search: every place `src/home/scan.ts` `scanRepository` sets a line's branch marks (`readRemoteOnly` and `marks` in the PRD loop, the run-from-source-material line's `branch`, and each `addSource(..., mark)` draft). Failing sites:
  - With no local copy of the shared branch (only `origin/<shared>` exists), PRD lines read from origin's copy carry no On origin only: `sharedRead` falls back to `sharedRemote`, so `onShared` holds the directory and `behindOnly` is false.
  - Where Kiln can't tell the shared branch, a PRD found only on an origin branch carries no On origin only: `readRemoteOnly` never checks whether the `firstFound` tip exists only under `refs/remotes/`.
  - A merged line that isn't Finished (working, stopped or mid-round) whose `mergedCopy` is `sharedRemote` gets `marks: []`, with no On origin only.
  - With the shared branch known, source material found only on an origin-only branch (`elsewhere`, the `checkout` case), an intake record only such a branch holds (`branchHolding`) and an initiative list committed only on one (`copy.on`, both `addSource` calls) are marked Not committed and never On origin only; a draft carries one mark, so it can't carry both.
  - A folder with `received/` and no intake record is marked Not committed even when `received/` is committed on the local shared branch and nothing is uncommitted, and Not committed instead of On origin only when `received/` is only on origin's copy of the shared branch (the `received && !found.local.includes(intake)` branch).
  - Done when no site the search returns fails.

## Phase dependencies
1 (the home list, its placing and Set aside); 2 (the fetch and what it shows); 5 (the line completions this builds on).
