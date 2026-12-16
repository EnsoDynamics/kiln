# Phase 1: Find work on the home screen's list page

**Closed:** 2026-12-16

**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant sections: "Existing Code"; "Design Decisions" (where search, Recently changed and the reading counts are worked out; how many rows Recently changed holds; Finished's and Set aside's headings during a search; which lines carry a track); "The List Page"; "Interfaces" (`kiln home list`); "Verification" (The scan and the command; The page's rules; The real page, apart from the header's path and time)
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary
The home screen's list page becomes easier to find work on. A search field narrows the whole list as the person types, the lines changed most recently are listed again near the top with their own buttons, and one progress line stays in view until Kiln has finished reading. Every unfinished line shows its branch, documents folder and last change without pressing More, source material no longer carries an empty track on the page or in the list command, a Finished line is one row, and the top of the page is shorter.

## Acceptance criteria covered
AC-READING-01, AC-READING-02, AC-READING-03, AC-READING-04, AC-SEARCH-01, AC-SEARCH-02, AC-SEARCH-03, AC-RECENT-01, AC-RECENT-02, AC-RECENT-03, AC-FACTS-01, AC-FACTS-02, AC-FACTS-03, AC-TRACK-01, AC-FINISHED-01, AC-TOP-01, AC-TOP-02, AC-CLI-01

## Out of scope for this phase
Where the home screen runs from in the header, the terminal tab's title, home screens in `kiln status`, the Ctrl+C question, and the README, the command-line guide and the changelog (Phase 2).

## Phase dependencies
None.

## Phase-specific notes
- The design reference is [the home screen mockup](mockups/kiln-home-find-your-work-home-screen.html). Its header draws where the home screen runs from, which is Phase 2's; every other part of the PRD's design list is this phase's.
