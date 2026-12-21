# Phase 3: Complete progress, search and facts on the home list

**Closed:** 2026-12-16

**Added by delivery audit:** 2026-12-16, after every planned phase closed. It builds what Phase 1 left out of the criteria below.
**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant sections: "The List Page" and "Design Decisions"
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary
Keep progress and search available through the end of reading. Give each repository and line its own identity in the list, and make each line’s facts and summary controls reflect the work they describe.

## Acceptance criteria covered
AC-READING-01 (completes it; owned by phase 1), AC-READING-02 (completes it; owned by phase 1), AC-READING-03 (completes it; owned by phase 1), AC-SEARCH-01 (completes it; owned by phase 1), AC-SEARCH-03 (completes it; owned by phase 1), AC-RECENT-01 (completes it; owned by phase 1), AC-RECENT-02 (completes it; owned by phase 1), AC-RECENT-03 (completes it; owned by phase 1), AC-FACTS-01 (completes it; owned by phase 1), AC-FACTS-02 (completes it; owned by phase 1), AC-FACTS-03 (completes it; owned by phase 1)

## What the audit found missing
- **AC-READING-01** On `/home`, `runHome.readPlans` and `planLine` in `src/home/home.ts` lose the live plan-reading state when another Kiln holds the read (`src/home/home-plan.ts`, `lookup` and `readPlanForHome`). `Home.svelte` counts checks from `/home/exit` before progress was visible. `nextReadingRecord` and `readingProgress` in `view/src/lib/home-find.ts` collapse distinct checking lines when the repository name and document path are the same, including source material.
- **AC-READING-02** `runHome.readPlans` can hide plan-only progress while another Kiln is reading the plan or miss its return when that read starts after a billing wait. When Home’s own plan read settles, it publishes the finished state via a repository rescan, so an already-read repository can delay removal of the progress line despite zero remaining checks. If the refresh fails, the served list can stay in the reading state until a later scan succeeds.
- **AC-READING-03** The same `runHome.readPlans` rescan dependency can swallow a plan-read failure or billing-wait update. `Home.svelte` has both notices, but the fresh plan status does not reach the list when the repository refresh rejects.
- **AC-SEARCH-01** `Home.svelte` hides search in either scope if there are zero lines and only the plan is reading. `home-find.ts` `searchText` and `matchesSearch` miss case-insensitive substrings such as `Σ` in `ΤΑΞΙΣ`. `homeScope` and `composeHomeList` in `src/home/home.ts` can supply two different checkouts with the same display name, which `repositoryFilters` in `view/src/lib/home.ts`, the filter chips in `Home.svelte`, and `shownLines` in `home-find.ts` treat as one search scope.
- **AC-SEARCH-03** `Home.svelte` switches to the ordinary empty branch when the final repository returns zero lines or a live update removes the last line, hiding the no-match message and Clear search while the query is still active.
- **AC-RECENT-01** `home-find.ts` `recentlyChanged` uses the filter’s display name as identity, so selecting one of two same-named repositories can include the other repository’s rows.
- **AC-RECENT-02** `Home.svelte` `recentRow` omits Branch on a dated detached source line. It also omits a known branch when an Idle line comes from a previously completed run whose recorded base holds a new open phase and the remote shared branch is unknown. `scanRepository` drops the branch returned by `lineCopy` in that case.
- **AC-RECENT-03** Recent actions in `Home.svelte` share IDs assembled as repository name plus path by `scanRepository`. A Ready row can direct Review and start to a different repository’s earlier-listed Idle row when their IDs match, since `/api/home/open` in `runHome` uses the first match. Check the corresponding See what to fix state and both render sites that use the same identity.
- **AC-FACTS-01** Search `rg -n 'addSource\(|branchName|lastChanged|data-fact|data-kind' src/home/scan.ts view/src/components/LineDetails.svelte` for source facts and the shared renderer. The unknown-shared and received-material drafts drop known brief or intake kinds, and unreadable initiative-list drafts lack their kind. Detached source drops Branch and known marks or falls back to an unrelated checkout’s branch. The recorded-base case above also loses Branch on the full line. A source folder committed only on detached HEAD has a document commit, but `sourceChanged` considers named refs and dirty-file times, so Last changed is missing on that line. Done when no site the search returns fails.
- **AC-FACTS-02** `LineDetails.svelte` bypasses the one-line summary and More/Less controls for an unrecognized folder whose summary cannot fit. The same component measures ordinary collapsed text in the space left after More uses some of it and stops measuring while expanded. More or Less can remain after a resize or text update makes the summary fit. Its overflow check also skips More when the measured text overflows by exactly one CSS pixel.
- **AC-FACTS-03** `home-find.ts` `changedRecently` accepts negative ages, so a future Git or file timestamp receives the emphasis for the preceding 24 hours.

The audit report records the existing shared-destination branch convention for source material as a documentation item.

## Phase dependencies
1 (the home list, scanner and browser entry points).
