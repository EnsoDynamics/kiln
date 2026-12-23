# Phase 4: A stopped audit's page leads with having Kiln run the audit again

**Closed:** 2026-12-23

**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Existing Code" (the test-fix page and the loop ledger, both kept), "Design Decisions" (where the card's Change is saved, the new session's prompt, command names), "A Stopped Audit's Page" (all of it), "Running the Audit Again" (all of it), "HTTP" (`/api/run-audit-again` and its preview), "Snapshot" (`needsYou.audit`), "Command line" (`run-audit-again`), "Data Models" (Audit `runOn`, `startedAs: run_again`, the journal's `run-audit-again`, the staged choice in the pending launch), "Delivery"
**Model tier:** standard

## Summary
A stopped delivery audit or test audit has one page, whatever stopped it. It leads with Resume when the audit's conversation can be reopened, and otherwise with a card that has Kiln run the audit again in a new session that is told what the earlier one left, on an agent, model and effort the person can change for this audit alone. The terminal steps sit in a closed section, Check again and Mark complete stay as outline buttons, and a bot can run the audit again with a command.

## Acceptance criteria covered
AC-PAGE-01, AC-PAGE-02, AC-PAGE-03, AC-PAGE-04, AC-PAGE-05, AC-PAGE-06, AC-AGAIN-01, AC-AGAIN-02, AC-AGAIN-03

## Out of scope for this phase
Nothing later; this is the last planned phase. A stopped batch of test fixes, which shares the audit's page today, keeps its first card, **Pick it up yourself** and solid **Check again**.

## Phase dependencies
1 (the test for a launch that ended before it began and `launchFailure` with its count; the pending launch that carries a staged choice to confirmed handoff; settling for the new command's receipt); 2 (the restart reconciliation that commits a staged choice after a crash); 3 (the held-instruction refusal and the failed-check list of disabled controls, both of which the new command joins)

## Phase-specific notes
- The page's states are mockups 1 to 5, and the run page after the audit starts again is mockup 6.
- Phase 1 put **What Kiln found** and the tried-again line on today's stopped-audit page for an audit whose launches all ended before they began. This phase moves them into AC-PAGE-01's first card.
- `docs/kiln-command-line-and-bot-control.md` gains `run-audit-again` and its outcomes here.
- Of the Delivery section's real-agent spend, the run-again sessions on Claude Code and Codex (AC-AGAIN-01) fall here.
- "Changes to Earlier Designs": the pointers for the page and the pick (Needs You Handoff §Needs you Layout; Completion Audits §Recovery and Upgrade; Phase Model Tiers; Cursor CLI and Ordered Fallbacks' run-again pick; Accounts and Usage §The Accounts Card; Kiln v1 §HTTP API and §Snapshot for the new routes and the stopped audit's facts; Bot Control's `run-audit-again`).

## Carried forward from Phase 2
- No launch saves a staged audit choice yet, so nothing commits one after a crash. At startup `carrySeriesOn` (`src/engine/engine.ts`) removes the pending launch of any run it doesn't carry on, a confirmed one included. A choice this phase keeps in `pending-launch.json` has to be applied there before the file is removed when the run's `handoff` is `confirmed`, and dropped when the launch never began.
- The card and the page read a stop whose failing check is **Agent process cleanup and dispatch** when Kiln leaves an earlier audit session's process alone. No new session may start for the audit until that check clears, which it does by itself.

## Carried forward from Phase 3
- `run-audit-again` needs its words on the held-instruction card: a case in `instructionWords` (`src/control/held-instruction.ts`), whose label is the button's and whose `whether` says what a person looks for, that a session started.
- Every button and field this phase adds that changes the run takes `instructionLock()` (`view/src/lib/view-context.ts`): `lock.on` in its `disabled`, so it is off both while an instruction is held and while the check after Stop waiting has failed.
- The engine refuses every command after that failed check except the ones in `AFTER_A_FAILED_CHECK` (`src/engine/engine.ts`), so `run-audit-again` is refused there without being listed, and stays off that list.
- The integration tests that already failed before this PRD's code, and still do, are listed under "Carried forward from Phase 1" in [Phase 2](phase-2-working-only-while-alive.md).
