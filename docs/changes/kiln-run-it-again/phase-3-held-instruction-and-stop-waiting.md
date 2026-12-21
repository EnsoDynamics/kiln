# Phase 3: Name a held instruction, keep Exit free of it, and let Kiln stop waiting for it

**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Design Decisions" (Exit against another instruction, what the run shows after Stop waiting, where an instruction came from), "What is held", "Stop waiting and check the run", "HTTP" (`/api/stop-waiting`, run-scope `/api/check-again`, `held_by`, `/api/exit`), "Snapshot" (`heldInstruction`, `restartReviewCheckFailed`, `feature.underlyingState`, and the paragraph on a failed check), "Command line" (`stop-waiting`, `held_instruction`, run-scope `check-again`), "Data Models" (Command journal: `stop-waiting`, `origin`, the release's binding, `restartReviewBarrier`)
**Model tier:** standard

## Summary
When Kiln can't tell whether an instruction finished and nothing is running for it, the run's page shows a card above everything else naming the instruction, where it came from and when, and saying what its one button does. **Stop waiting and check the run**, also a command, records the instruction as not finished, reads the run again and shows where it stands without starting a session. Exit Kiln works whatever is held, and every button or command refused meanwhile says which instruction holds it back.

## Acceptance criteria covered
AC-HOLD-02, AC-HOLD-03

## Out of scope for this phase
The stopped audit's page and running an audit again (Phase 4).

## Phase dependencies
1 (settled launch instructions, so only a result Kiln truly can't determine is held; schema 36); 2 (the confirmed-working and unconfirmed states of a session, which the release leaves alone; the restart path the saved review barrier joins)

## Phase-specific notes
- The card is mockup state 8.
- `docs/kiln-command-line-and-bot-control.md` gains `stop-waiting`, run-scope `kiln check-again`, `held_instruction`, `held_by` and `check_unavailable` here.
- The design's list of controls disabled while the fresh read has failed names `run-audit-again`, which doesn't exist yet. Phase 4 adds it to that list with the command.
- "Changes to Earlier Designs": the pointers for the held instruction and Stop waiting (Kiln v1 §HTTP API and §Snapshot, and `restartReviewBarrier` under §Interruptions, sleep and resume; Requirements Stages' `restartReviewCheckFailed` ahead of `requirements.beforePrd`; After Delivery's `start_merge` and `start_plan_push` in the restart review; Bot Control's command grammar and durable data; Home Status and Navigation §A run's own Exit Kiln; Parallel Phases' run-scope `check-again` and failed-review card; Live Session Control §Uncertainty recovery).
