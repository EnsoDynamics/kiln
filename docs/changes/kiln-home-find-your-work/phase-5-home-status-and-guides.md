# Phase 5: Complete home status and the guides

**Closed:** 2026-12-16

**Added by delivery audit:** 2026-12-16, after every planned phase closed. It builds what Phase 2 left out of the criteria below.
**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant sections: "Where Kiln Is Running", "Interfaces" and "Delivery"
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary
Have `kiln status` keep what it knows about older home screens and report unreadable answers alongside healthy screens. Make the current guides describe search, Recently changed, Finished rows and Ctrl+C accurately.

## Acceptance criteria covered
AC-WHERE-03 (completes it; owned by phase 2), AC-GUIDE-01 (completes it; owned by phase 2)

## What the audit found missing
- **AC-WHERE-03** Unscoped `kiln status` calls `homeScreen` in `src/home/home-screens.ts` for each live screen. It rejects real older list responses without `exit`, discarding the known scope and process start along with the unknown interrupt list. Parsed `null` or malformed `scope`, `exit.stops`, stop entries or `runsFrom` can throw in `homeScreen` or `homeScreensLead`, dropping the responding home’s address and reason and losing healthy rows in either output mode.
- **AC-GUIDE-01** Search the current Home text in `README.md`, `docs/kiln-command-line-and-bot-control.md` and `CHANGELOG.md` Unreleased for Recently changed, search, Finished, Ctrl+C and `interrupts: []`. README Quick start and the Unreleased highlights and entries overstate when a recent row has a button. The Unreleased search entry omits the repository-filter condition, and the README’s Finished heading and row description omit a fully cancelled plan. README Quick start, its upgrade instructions and Unreleased omit the unchanged interruption set on a second press or say nothing working is sufficient to stop, overlooking unreadable runs. The status guide’s empty `interrupts` description makes the same unreadable-run omission. Done when no current guide site the search returns fails.

## Phase dependencies
2 (home status inventory and guide coverage), 3 (the completed home list), 4 (the completed stop and terminal behavior).

## What Phase 5 hands the closing audits

- `src/home/home-status.integration.test.ts` covers the pre-exit list and unreadable replies in both status formats. `src/readme-requirements.test.ts` checks the current guide wording.
- When running the standalone exit tests from a session started by Kiln Home, unset `KILN_HOME_PID` and `KILN_HOME_PROCESS_START_TIME` for the test command. Both tests inherited the live home identity on the full run and passed with those variables unset.
