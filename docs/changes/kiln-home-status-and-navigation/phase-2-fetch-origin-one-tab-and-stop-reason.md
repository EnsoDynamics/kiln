# Phase 2: Fetching origin, runs in one tab, and why Kiln stopped

**Closed:** 2026-12-03

**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Fetching Origin"; "The Home List" (Placing: a PRD the local shared branch doesn't hold yet; What a line says: a line the shared branch can't place yet; Branches); "One Tab"; "Why Kiln Stopped"; "Design Decisions" (how a run's pages learn the home's address and counts, how a line opens in the same tab, which home screen a run's pages lead to, what the fetch asks Git for, how Kiln knows its own step failed); "Interfaces" (`POST /api/home/fetch`; `POST /api/control/v1/home`; `follows_home` and `stop.own_step` in status; `home` and `needsYou.ownStep` in the snapshot); "Data Models" (the stop record); "Compatibility"; "Changes to Earlier Designs"
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
The home screen fetches each repository's origin in the background whenever it is shown, says so in one line at the top of the page, and changes nothing local. Opening a line shows the run in the home screen's own tab, and every page of a listed run leads back with **All work** and counts what needs the person and what is working. When Kiln stops a requirements stage only because its own push was refused, the run's Needs you page is headed by that, and the failing rows show before the session's last message.

## Acceptance criteria covered
AC-BRANCH-01, AC-FETCH-01, AC-FETCH-02, AC-FETCH-03, AC-FETCH-04, AC-NAV-01, AC-NAV-02, AC-NAV-03, AC-NAV-04, AC-NAV-05, AC-NAV-06, AC-WHY-01, AC-WHY-02, AC-GROUP-02 (also applies to this phase's work)

## Out of scope for this phase
Exit Kiln in the header, the exit page, the hold and the stop request, and the `kiln home` commands (Phase 3). The billing cards and the README (Phase 4).

## Phase dependencies
1 (the home list and its fingerprint, the status `line`, and the Needs you line whose sentence gains Kiln's own step).

## Phase-specific notes
- The home's message to a run is built here with `exit: "open"` only, along with the home identity in a started run's environment and both ways a run notices its home is gone. The header gains All work and the counts; Exit Kiln, `waiting`, the hold and `POST /api/control/v1/stop` are Phase 3.
- This phase's share of AC-GROUP-02: a Needs you line's sentence names Kiln's own step when the stop record carries one.
- The lines only origin's copy of the shared branch holds, and a repository whose shared branch Kiln can't tell, are proved here on fixture repositories with a local bare `origin`.
