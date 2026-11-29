# Phase 4: Run the build with Cursor

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Cursor execution and controls", "Qualification and decisions before implementation"
**Model tier:** standard

## Summary
Cursor runs the selected model through Kiln's build, from the checks before the work to the pull request, including work handed off inside the same run, and resuming keeps that model and conversation. Kiln shows the run's real progress and stops when the evidence is incomplete.

## Acceptance criteria covered
AC-MODEL-02, AC-RUN-01, AC-RUN-02, AC-SPEND-04 (also applies to this phase's work)

## Out of scope for this phase
Sending an instruction, pausing, and handing the terminal back (Phase 5). The published record of a real run (Phase 6).

## Phase dependencies
1 (the exact saved model configuration); 2 (the spending check on a Cursor launch); 3 (the agent, model and conversation the router recorded)
