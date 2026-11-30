# Phase 5: Steer, pause, and hand back

**Closed:** 2026-11-30

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Cursor execution and controls", "Delivering a literal instruction", "Phase 5 control qualification", "Qualification and decisions before implementation"
**Model tier:** demanding — AC-RUN-06 requires serialization of Kiln controllers and checks for known active work and visible terminals during takeover and hand-back, and AC-RUN-05 requires single delivery across retries (concurrent and repeated work; lost records)

**Cursor CLI account:** Use the PRD’s [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) and its remaining balance.

## Summary
While Cursor is running a phase or an audit, the person can send one instruction, pause and later release the same conversation, or take over the terminal and hand it back on the exact selected model. Kiln says “Exit Cursor, then press Resume.” A matching open terminal holds hand-back when Kiln can detect it. Those actions follow the limits Kiln already uses for its other agents, and a repeated send does not deliver the instruction twice.

## Acceptance criteria covered
AC-RUN-03, AC-RUN-05, AC-RUN-06, AC-SPEND-04 (also applies to this phase's work), AC-MODEL-02 (also applies to this phase's work)

## Out of scope for this phase
The published record of a real run (Phase 6).

## Phase dependencies
4 (a running Cursor attempt, saved chat and revised subscription and metered billing behavior). Hand-back requests the saved named configuration. A subscription switch, missing optional account reading or absent model hook signal alone never blocks Resume. On that same resumed chat, with no user-installed hook, exercise a live instruction, Pause now, cancellation and hand-back. Verify the receipt and tool settlement. Record any demonstrated provider limitation under CONTROL-001.

## Verification

The macOS runs recorded under “Phase 5 control qualification” in the technical design exercised the built adapter on one resumed chat with the CLI denied the user hooks file: two literal instructions during commands, Pause now with its cancellation, Pause now to release, a visible second terminal, and Resume on the saved model. No provider limitation was demonstrated on those controls. One difference from Claude Code, a single message in Cursor at a time, is declared as CONTROL-003.

The integration tests in `src/live/cursor-live-control.integration.test.ts` drive the same controls through the controller, journal, HTTP surface and `kiln` commands against the controlled terminal, whose tools pass through the real attempt hook. They cover the receipt states (submitted, received, not sent, uncertain at the write and at the attempt's end), a repeated send, a second instruction while the first is at work, a restart that reads the receipt from the saved conversation, a new separate billing route, a switched subscription, a terminal that holds Resume and Verify, Verify advancing once the checks pass, a hold kept over a Kiln restart, and the CLI's refusal of a model at hand-back. A Cursor delivery audit is steered and paused in `src/engine/audit-workflow.integration.test.ts`. `src/server/cursor-live-control-browser.integration.test.ts` checks the wording a person sees, including “Exit Cursor, then press Resume.”

The final checks passed: the dependency audit, lint, type checks, 1,580 unit tests, 20 release checks, 19 Codex proof checks, the integration suite's 2,380 tests with the two Windows-only browser-launch tests skipped on macOS, and all 12 installed-package tests.
