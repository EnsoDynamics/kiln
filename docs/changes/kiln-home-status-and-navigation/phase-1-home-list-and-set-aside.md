# Phase 1: The home screen's list, steps and Set aside

**Closed:** 2026-12-03

**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "The Home List" (Placing; Steps; What a line says; Branches); "Set Aside"; "Design Decisions" (what a working line says, what comes next on a live run, where set aside is kept and when it ends, when work counts as merged, the date on a Finished line, which milestones the steps read); "Interfaces" (the status `line` and What working means; The home list; the set-aside routes); "Data Models" (the set-aside file); "Compatibility"; "Changes to Earlier Designs"
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
The home screen lists every piece of work in groups ordered by what the person does next: Needs you, Working now, Idle, Ready to start and Not ready yet, then Finished and Set aside folded shut. Each line shows the same five steps, a sentence naming the stage reached and what comes next, its state and the branch its documents are on. Work that is built and merged moves to Finished by itself, and a quiet line can be set aside and put back.

## Acceptance criteria covered
AC-TRACK-01, AC-TRACK-02, AC-TRACK-03, AC-TRACK-04, AC-GROUP-01, AC-GROUP-02, AC-GROUP-03, AC-GROUP-04, AC-GROUP-05, AC-DONE-01, AC-DONE-02, AC-BRANCH-02, AC-ASIDE-01, AC-ASIDE-02, AC-ASIDE-03, AC-ASIDE-04

## Out of scope for this phase
Fetching origin and the line at the top of the page, a run opening in the home screen's tab with All work and the counts, and the Needs you heading for a step of Kiln's own (Phase 2). Exit Kiln and the `kiln home` commands (Phase 3). The billing cards and the README (Phase 4).

## Phase dependencies
None.

## Phase-specific notes
- This phase's share of "Interfaces": a run's status `line` (`working`, `paused`, `doing`, `next`, `limit`), the home list with its fingerprint, and the set-aside routes. `line.held` is always false and no line has the state `held` until Phase 3 builds the exit hold; `follows_home`, the home's message to a run and the list's `fetch` and `exit` fields come with Phases 2 and 3.
- A Needs you line after a stop names the checks that failed. Naming Kiln's own step there comes with the stop record's own step in Phase 2.
- **Open** and **Review and start** open the run as they do today; the same tab is Phase 2.
