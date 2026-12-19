# Phase 4: Complete home location and Ctrl+C confirmation

**Closed:** 2026-12-16

**Added by delivery audit:** 2026-12-16, after every planned phase closed. It builds what Phase 2 left out of the criteria below.
**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant sections: "Where Kiln Is Running" and "Ctrl+C"
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary
Identify where Home runs even at path boundaries. Make Ctrl+C check which runs it would interrupt before acting on a second press, and make stopping and title restoration reliable during startup and shutdown.

## Acceptance criteria covered
AC-WHERE-01 (completes it; owned by phase 2), AC-WHERE-02 (completes it; owned by phase 2), AC-STOP-01 (completes it; owned by phase 2), AC-STOP-02 (completes it; owned by phase 2)

## What the audit found missing
- **AC-WHERE-01** `src/home/home.ts` `shownPath` compares the canonicalized home screen scope with the raw home directory. A symlink or equivalent path alias can prevent `~` on both `/home` and `/home/exit`. Trimming a root home directory also loses that prefix.
- **AC-WHERE-02** `homeScope` supplies an empty folder name to `terminalTitle` at a filesystem root. In `runHome`, browser exit or handover can be accepted during the pending browser opener, before `finishHome` exists. Its scheduled call can be lost, leaving the old Home running and its terminal title set. `refreshTitle` also counts the stale ownership in `composeHomeList` when a mixed-repository scan still contains an exited child.
- **AC-STOP-01** `runHome.interrupt` can accept a second press using cached `exit.stops` after an owned run starts working, or ask again when only an idle child changes or an unrelated repository refreshes first. It needs the actual set the press would interrupt. The successful `wouldInterrupt` rescan can include an already-ended child from another repository because `composeHomeList` leaves `startedHere` on a reused row. `findWork` drops a live child whose saved record is unreadable, and a live child with its own saved line but a controller that has yet to acquire its lock is treated as `not_running` by `probeRun` and omitted from both the scan and probe decision instead of being listed as unreadable.
- **AC-STOP-02** `runHome` serves `/api/home/open` before registering signals while the browser opener is pending. A detached run started in that interval can survive SIGINT, SIGHUP or SIGTERM. An acknowledged browser exit can also lose its completion in that interval. After stop begins, `/api/home/open` and `ensureKiln` can still start a child after the shutdown’s child snapshot, leaving it running.

## Phase dependencies
2 (the Home process, terminal title and stop behavior), 3 (distinct identities for lines in different repositories).
