# Phase 3: What each agent is doing, pausing, and how close the accounts are

**Closed:** 2026-12-23
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "One Card", "What the Agent Said and Is Doing", "Messages", "Pausing and Going On", "The Session Page", "Accounts"; "Layout and Phone Width"; in "Data Models", an output line's `actionId`; in "Interfaces", `POST /api/live/resume-all` and the snapshot's `work`, `workHeading` and `accounts`
**Model tier:** standard

## Summary
Each piece of work in progress has a card with what the agent last said, what it is running now and the agent and model it runs on, for all four agents. A pause says what it does before it is chosen, and one press goes on with every phase it stopped. The session page shows everything a session said and did, in order, and the Accounts card shows how close each account is to its fallback, all without scrolling on an ordinary screen while one or two phases run.

## Acceptance criteria covered
AC-NOW-01, AC-NOW-02, AC-NOW-03, AC-PARALLEL-02, AC-PAUSE-01, AC-PAUSE-02, AC-PAUSE-03, AC-SESSION-01, AC-SESSION-02, AC-MESSAGE-01, AC-ACCOUNTS-01, AC-ACCOUNTS-02, AC-SAME-02 (also applies to this phase's work), AC-SAME-03 (also applies to this phase's work), AC-KEEP-01 (also applies to this phase's work)

## Out of scope for this phase
The same card in the Review tab while feedback is worked in (Phase 4). The card's stopped, waiting-for-usage and after-a-restart states, and when a terminal command shows (Phase 5). The card's merge states (Phase 6).

## Phase dependencies
1 (the run page, its header and the session page's place); 2 (the button over the cards, and the kept choices of rows that are over, which decide the accounts a PRD names)

## Phase-specific notes
- A paused card and **Take it over in a terminal** keep today's command until Phase 5 gives every one its answer.
- From AC-KEEP-01's table, this phase places what stands under a stage's card, on the card of running work, in an account's entry and on the session page, and the Accounts card on the Folder missing page.

## What Phase 2 hands this phase
- The button that names how many phases build at once stands alone above the cards, in `view/src/components/AtOnceOverCards.svelte`, drawn by `RunCards.svelte`. AC-PARALLEL-02's heading takes it onto its own line.
- Which of the PRD's model rows are over, with the choice each one kept, comes from the engine in the snapshot's `modelsTab`; the accounts a PRD names are read from it.
- The full suite passes with `umask 022` and without the `KILN_HOME_PID` and `KILN_HOME_PROCESS_START_TIME` variables that a session Kiln's home screen started inherits (checked 2026-12-23). With those variables set, the two tests of `src/kiln-run-exit.integration.test.ts` fail; with umask 0002, eleven others do.
