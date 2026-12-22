# Phase 11: Report each phase in kiln status as today's report for one phase, and let a command resolve a pending billing approval without naming a phase

**Closed:** 2026-12-18

**Added by delivery audit:** 2026-12-18, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "Interfaces" (Command line; Snapshot), "The Schedule" (What holds the run, A pending billing approval; The order of stops), "Phases in Progress"
**Model tier:** standard

## Summary
Give every phase in progress in `kiln status` each fact today's report gives for one phase, whatever its state and whether or not the controller is running. Print each stopped phase's own repository question in text mode. Let a stop-resolving command given no phase act on a pending billing approval when that is the run's only stop.

## Acceptance criteria covered
AC-CLI-01 (completes it; owned by phase 7)

## What the audit found missing
- **AC-CLI-01, each phase's report:** `src/control/projection.ts` `parallelFacts` builds each `phases_in_progress` entry with less than `statusProjection` gives for one phase.
  - It has no `requested_model` or `effective_model`, read today from the phase's latest session: Cursor's `confirmedModel`, Codex's `effective`, Claude's `initModel`.
  - An interrupted phase's `activity` has agent, model, effort, session_id and started_at all null, because `current`, `needsYou` and `waiting` are empty in that state. Today's report falls back to the row's choice (`reportedRow` / `reportedChoice`) and the latest session.
  - With the controller disconnected, `controls` is `[]`; today's report lists each of `PLANNED_CONTROLS` as unavailable with "Controller is disconnected; no executable controls."
  - With the controller disconnected, `live_control` is not marked unavailable with a reason, and its input is not marked unavailable either, as today's is.
  - `last_activity` lacks the `state` (current, stale or unavailable) today's carries.

  Search: each per-phase field `statusProjection` sets for its one phase. Done when no field that search returns is missing from, or differently filled in, a `phases_in_progress` entry in any state, connected or disconnected.
- **AC-CLI-01, text mode:** in `src/control/client.ts` `statusLead`, `locateText` is built only from the single `answer.stop`. `progressText` (`src/control/waiver-facts.ts`) then prints those lines under every row whose state is `needs_you`. With two phases stopped, the second phase's repository question and its `locate-repository` line are missing, and the first phase's question appears under the second row too. Render each phase's own lines from its `phases_in_progress[i].stop.locate`, under its own row.
- **AC-CLI-01, a pending billing approval as the run's only stop:** while a billing hold is the only stop of the whole run and two or more phases hold a place, `kiln check-again <prd>` given no phase is refused. `phaseRequired` in `src/engine/engine.ts` lets it through, but admission reads `controlView(undefined)` in the run lane, where `stoppedPhaseKey` skips the hold because `laneHas(hold.phaseKey)` is false. The same holds for `waive-and-advance`'s recheck, which `src/control/server.ts` `waiveAndAdvance` turns into `verify-and-advance` when the held phase has a recovery target, and `phaseRequired` doesn't exempt that action. Given no phase, these should act on the billing hold, as `primaryLane` / `laneForInstruction` already route it.

## Phase dependencies
10 (the state of a phase held back by another's billing approval, and of the phase the approval is pending on, which each phase's report reads)

## Carried forward from Phase 10

The run card's **Check again** uses the unscoped `check-again` instruction when billing is the only stop of the whole run. Phase 10 verifies it through HTTP with two phases holding places. Verify the terminal entry point here, along with the remaining status and waiver work. The snapshot's `inProgress` entries carry the phase's own stop or wait and `launchHeldByBilling` when its launch waits for approval. The approval itself is in `runStops`.
