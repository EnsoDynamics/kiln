# Phase 6: Complete Home list facts, filtering and progress

**Closed:** 2026-12-16

**Added by delivery audit:** 2026-12-16, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant section "The List Page"
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary

Show the document facts Home can establish, keep search and Recently changed aligned with the visible repository filters, and report plan completion and failure on the list page.

## Acceptance criteria covered

AC-READING-02 (completes it; owned by phase 1), AC-READING-03 (completes it; owned by phase 1), AC-SEARCH-01 (completes it; owned by phase 1), AC-RECENT-01 (completes it; owned by phase 1), AC-FACTS-01 (completes it; owned by phase 1), AC-FINISHED-01 (completes it; owned by phase 1)

## What the audit found missing

- **AC-READING-02** On `/home`, `runHome.recheckPlans` in `src/home/home.ts` skips all observation while Home waits to exit after the current step. When another Kiln finishes a plan read that this Home reported as in progress, the list can still say it is reading after the repositories and line checks have settled. Home must observe that read's completion while preserving the exit wait's restriction on starting new reads.
- **AC-READING-03** The Home list's **Read again** button posts to `/api/requirements-plan/read`. In `runHome.readPlans` in `src/home/home.ts`, a write failure while clearing the cached plan failures escapes before a plan notice is published. The direct request acknowledges success and leaves the rejection unhandled. The queued retry catches and discards the same failure.
- **AC-SEARCH-01** On `/home`, `shownLines` in `view/src/lib/home-find.ts` can match the virtual initiative row selector as the documents path of a started run before its PRD exists. Also, after an event removes the selected repository's last line, `repositoryFilters` in `view/src/lib/home.ts` drops its chip while `Home.svelte` continues applying that invisible checkout filter, excluding matches in the repositories still shown.
- **AC-RECENT-01** `recentlyChanged` in `view/src/lib/home-find.ts` can omit the newest eligible work when the scanner omits its known document date, or rank it below older work when the scanner dates the wrong copy. After `repositoryFilters` removes the selected repository's last chip, `Home.svelte` still limits Recently changed to that now-invisible selection.
- **AC-FACTS-01** Search `rg -n 'addSource\(|sourceChanged|lastChange\(git, cwd, changedAt|LineDetails' src/home/scan.ts view/src/screens/Home.svelte` for source and unfinished-line facts. In `scanRepository`, `sourceChanged` can use a stale local ref for a same-named origin topic that actually contains the material, and can miss the committed copy in a named linked worktree when another branch first supplied the folder. Before a started initiative run has a PRD directory, the started-source loop uses the virtual row selector for both Documents and its Git timestamp lookup. A folder holding only `received/` also lacks a first fact identifying its unfinished intake, with or without a known shared branch and when set aside. The same `LineDetails` renderer receives these facts in the open groups and Set aside. Done when no site the search returns fails.
- **AC-FINISHED-01** In the opened or searched Finished group, `FinishedLine.svelte` calls `landedWords` in `view/src/lib/home.ts`. A known fully cancelled plan that built no phase loses its cancellation label if the settled Git landing lookup returns no reference. Its `finished` facts already identify it as fully cancelled.

## Phase dependencies

1 (the Home list and Finished rows) and 3 (source facts, search and plan progress).

## Verification for the closing audits

- On 2026-12-16, `npm run verify` passed the development checks and reached the two-hour limit during integration. The planned-PRD and requirements-feedback cases reported before the cutoff both passed in isolation. All 105 tests across the 11 Home integration files covering this phase passed on the targeted run. The PRD's pull request still needs its full CI run.
