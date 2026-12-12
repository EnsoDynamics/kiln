# Phase 10: Let no slow read hold up another line

**Closed:** 2026-12-09

**Added by delivery audit:** 2026-12-09, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Reading the method and the repository](kiln-home-next-step-technical-design.md#reading-the-method-and-the-repository) (Progressive display)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

The home screen shows each repository's lines as soon as its own scan is done, without first waiting for a read of the whole folder, for another repository's plan read, or for run probes. The check that decides whether a Kiln run's audits still cover its work leaves only that run's line Checking.

## Acceptance criteria covered

AC-NEXT-08 (completes it; owned by phase 4)

## What the audit found missing

- **AC-NEXT-08:** a started run's audit check runs inline and holds up every line in its repository. In `scanRepository` (`src/home/scan.ts`), the `begun && work ? await runAudits(…, auditCurrent(…), …)` branch calls `auditCurrent`, which runs `git status` and `git diff HEAD` on each of the run's worktrees and, on a cache miss, `auditCurrentness` → `captureSnapshot` (`src/audit/snapshots.ts`), which reads and hashes every tracked file. It decides the line's audit steps, next step and Ready to merge, so it belongs in `scan.checks` behind Checking, as `auditsPending` defers the hand-run read.
- **AC-NEXT-08:** every repository's first lines wait for a read of the whole folder. `rescan` in `src/home/home.ts`, called by `readPlans` when the home opens, awaits `fingerprint(scope, …)` before `rebuild()` starts any scan. `fingerprint` runs three git reads per repository, one repository after another, and probes every live run (up to 2 s each).
- **AC-NEXT-08:** plan reads run one repository after another. The `for … await readPlanForHome(…)` loop in `readPlans` (`src/home/home.ts`) keeps a repository whose plan is already saved Checking until every repository before it has finished its own read, which can be a paid agent session.
- **AC-NEXT-08:** a repository's lines wait for serial probes after its scan. The tail of `scanForHome` (`src/home/home.ts`) probes each live run the scan placed without asking, one at a time, up to 2 s each, before it returns, so `scanOne` publishes that repository's lines only after them.

## Phase dependencies

9 (the per-repository publish and the deferred Checking queue), 7 (`runAudits`, whose currentness read this phase defers)
