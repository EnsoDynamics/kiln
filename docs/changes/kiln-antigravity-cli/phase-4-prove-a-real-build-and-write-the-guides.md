# Phase 4: Prove a real build and write the guides

**Parent PRD:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md
**Technical design:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-technical-design.md — relevant sections: "Delivery" (Proof; Expected build spend), "Integration Points"
**Model tier:** standard

## Summary
A packaged copy of Kiln finishes a real two-phase build on a Gemini model, moves work to and from Antigravity CLI when a limit is close, and has its live controls tried on real sessions. A published page says what was seen, simulated or not tested, and the guides say how to set Antigravity CLI up and use it.

## Acceptance criteria covered
AC-PROOF-01, AC-PROOF-02, AC-PROOF-03, AC-GUIDE-01

## Out of scope for this phase
Publishing a Kiln release. Runs on accounts, platforms or used-up limits that the design's Proof section leaves to simulation or marks not tested.

## Phase dependencies
1 (the account entry, thresholds and failed checks the page and guides describe); 2 (work running on Antigravity, and fallbacks to and from it); 3 (the live controls)

## Carried forward from Phase 2

For the validation page's observed, simulated and not tested lists (AC-PROOF-03). Verified 2026-12-17.

- **Run on the stand-in only, never against the real program:** every Phase 2 engine test (`src/engine/antigravity-*.integration.test.ts`, `src/session/antigravity-session.integration.test.ts`). The stand-in's shapes come from recordings of agy 1.5.32 on a Google AI Pro account (`test/fixtures/antigravity-acp/`).
- **Not measured, and built on the design's rule alone:** what `session/new` answers when `agy` isn't signed in (measured for `session/resume` only: error -32000); the wording of a refused model, effort or mode, which Kiln shows as the program gives it; and a permission request for an action other than `run_command`.
