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
