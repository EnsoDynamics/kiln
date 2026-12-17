# Phase 6: Fall back earlier with several phases on one account

**Closed:** 2026-12-17

**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "Design Decisions" (An account, for the threshold), "Thresholds", "The Schedule" (the forecast), "Interfaces" (Snapshot: each `accounts` entry)
**Model tier:** standard

## Summary
With In parallel chosen and fallbacks used at a threshold, an account's threshold comes down 5 points for each other phase of the PRD on it, so a session starting beside others hands over to its fallback sooner. The Accounts card on a run's page marks the threshold in force, says how it comes down, tags each account with how many phases are on it, lists those accounts first, and says where the next activity will start.

## Acceptance criteria covered
AC-THRESH-01, AC-THRESH-02, AC-CARD-01

## Out of scope for this phase
The Fallback line in the settings (built in Phase 1). The rest of the run's page (Phase 7).

## Phase dependencies
1 (the threshold rule behind the Fallback line); 3 (the phases holding a place, each on an account); 4 (the forecast of where a phase's launch would land)

## Carried forward from Phase 4
- The forecast that holds a phase back for an account at its limit (`forecastAgent` in `src/engine/engine.ts`) reads each agent's own threshold. It must count the phases holding a place, and those the same pass has already decided to start (design, "At a launch").
