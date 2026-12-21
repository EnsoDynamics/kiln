# Phase 13: Report a billing-held phase in kiln status, and give each phase only commands it takes

**Closed:** 2026-12-19

**Added by delivery audit:** 2026-12-19, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "Interfaces" (Command line; Snapshot), "The Schedule" (What holds the run, A pending billing approval)
**Model tier:** standard

## Summary
Have `kiln status` say when a phase's launch waits on the run's billing approval, and which phase the approval is pending on. Give each phase's controls a runnable invocation, and have `kiln waive-and-advance` with no phase list the phases its recheck can act on.

## Acceptance criteria covered
AC-CLI-01 (completes it; owned by phase 7)

## What the audit found missing
- **AC-CLI-01, a phase whose launch waits on the billing approval:** the snapshot's `inProgress` entry carries `launchHeldByBilling` with `state: "working"`, but `src/control/projection.ts` `parallelFacts` never projects it. That phase's `phases_in_progress` entry reads `header_state: "running"` and says nothing about the approval, and `src/control/client.ts` `parallelStatusText` prints the row as running. The `run_stops` mapping also drops which phase the approval is pending on. Today's report and the run's page both say the launch waits on the approval.
- **AC-CLI-01, each phase's controls:** `parallelFacts` builds every control's `invocation` as `["kiln", name, prd, "--phase", id]`. Run-level controls in that list (`request-pause`, `cancel-pause`, `continue`, `start-build`, `feedback`, `settings`, `reset`, `merge`, `exit`, `cancel-exit` and others) take no `--phase` in `prompts/kiln-command-contracts.json`, so `src/control/help.ts` `parseCommand` refuses the invocation with "Unknown or duplicate flag --phase", where today's report gives a runnable one. Add `--phase` only where the command's contract takes it.
  Search: each control name `controlView(key).controls` can return. Done when no invocation the search returns is refused by `parseCommand`.
- **AC-CLI-01, `kiln waive-and-advance <prd>` with no phase and no `--confirm`:** `src/control/server.ts` throws `phase_required` before `waiveAndAdvance` turns the command into its recheck, and `withPhases` and `src/engine/engine.ts` `phaseRequired` list `phasesTakingAction("waive-and-advance")`, the phases where Mark complete is offered. Mark complete is offered only after a finished recheck, so with two phases just stopped the refusal lists no phase, though the recheck could act on both. Without `--confirm`, list the phases where its recheck (`check-again` or `verify-and-advance`) is available.

## Phase dependencies
11 (each phase's report and the billing-stop commands); 12 (each phase's state, which the report reads)
