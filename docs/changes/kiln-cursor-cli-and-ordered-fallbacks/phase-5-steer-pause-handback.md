# Phase 5: Steer, pause, and hand back

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Cursor execution and controls", "Delivering a literal instruction", "Qualification and decisions before implementation"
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
