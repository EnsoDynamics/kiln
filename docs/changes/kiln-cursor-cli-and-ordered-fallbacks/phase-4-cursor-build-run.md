# Phase 4: Run the build with Cursor

**Closed:** 2026-11-30

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Cursor execution and controls", "Forecast, dispatch and recovery", "Qualification and decisions before implementation"
**Model tier:** demanding — AC-RUN-02 requires interrupted and delegated Cursor work to be accounted for before another writer can enter the worktree (concurrent work; lost records)

**Cursor CLI account:** Use the PRD’s [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) and its remaining balance. Phase 3’s account check submitted no Cursor turn.

## Summary
Cursor runs the exact selected model through Kiln's build — on a mixed or Cursor-only installation, from preflight to the pull request, with ordinary agent-managed subagents — and keeps the parent session’s model and conversation across resume and mid-work quota recovery. Kiln shows real progress, explains launch refusals, and stops when required work evidence is incomplete or prior work has not settled.

## Acceptance criteria covered
AC-MODEL-02, AC-MODEL-08, AC-USAGE-03, AC-RUN-01, AC-RUN-02, AC-SPEND-01 through AC-SPEND-04 and AC-ROUTE-05 (feedback correction), AC-MODEL-06 (also applies to this phase's work)

## Out of scope for this phase
Sending an instruction, pausing, and handing the terminal back (Phase 5). The published record of a real run (Phase 6).

## Phase dependencies
1 (the exact saved model configuration); 2 (the spending check on a Cursor launch); 3 (the router's recorded dispatch decision and Cursor account and usage checks)

Use the recorded ordered decision when attaching the Cursor adapter. Replace the temporary Cursor execution-readiness block only once the adapter can qualify, dispatch and recover the exact configuration. The passive meter evidence and refusal classification are recorded under “Phase 3 usage qualification” in the technical design.

## Carried forward from stakeholder feedback, 2026-11-29

The native resume investigation is recorded in the technical design under “Phase 4 native resume qualification”. Doug resolved the product decision. The adapter and shared spending changes shipped together on the feature branch.

- Implement the revised AC-MODEL-02 on native resume. Pass the saved chat ID and full named configuration, with no user-installed hook or required pre-submit model confirmation. Demonstrate one continuation of the original conversation, genuine provider errors and ownership checks.
- Correct the shared Phase 2 spending behavior and its Phase 3 routing callers for all three agents (AC-SPEND-01 to AC-SPEND-04, AC-ROUTE-05). A supplied or switched subscription runs under account settings. A missing optional identity or meter alone cannot block subscription resume. Preserve the distinct threshold rules for unknown usage.
- Retain the initial warning and run-scoped choice only for separate API or cloud billing. Remove the subscription acknowledgment, Withdraw button, later uncheck and clearing operations across interfaces. Exercise historical decisions, restart, fallbacks and hand-back against the revised contract before closing this phase.

## Project tests during a build

Under AC-RUN-01 the selected agent runs the project's tests, including any tests the phase calls for after integrating earlier work. This applies to Claude Code, Codex and Cursor. The model tier is a recommendation. A preparation instruction does not require a particular agent or model.

Remove Kiln's separate project-test runner and the Cursor-specific preparation refusal. Keep the shared Git checks for the assigned worktree, branch and integration of the expected commit. Cover all three agents with a preparation case where the agent runs the requested test, handles a failure and reports the passing result before dependent work proceeds. Verify that Kiln never launches the test itself.

## Verification

The macOS native runs recorded in the technical design confirmed the named 300K preset, same-chat continuation without a user-installed hook, shell output and delegate completion. The Cursor-only integration tests exercised both completion audits, pull-request dispatch, quota recovery and interruption. Preparation tests for Claude Code, Codex and Cursor each ran a failing project test and then a passing retry inside the same agent session.

The final `npm run verify` passed in a single run, including the dependency audit, lint, type checks, 1,570 unit tests, 20 release checks and 19 Codex proof checks. The integration suite passed 2,363 tests in its normal parallel configuration. The two Windows-only browser-launch tests were skipped on macOS. All 12 installed-package tests passed separately with `npm run test:package`.

Regression tests confirmed that a refused model choice stays visible across unrelated updates and clears when the model settings change, that hovering over a tier tag displays its explanation, and that an atomic file write during a saved-work lookup preserves the correct diagnostic for an unknown PRD.
