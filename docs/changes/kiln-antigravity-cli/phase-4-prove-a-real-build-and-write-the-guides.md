# Phase 4: Prove a real build and write the guides

**Closed:** 2026-12-18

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

## Carried forward from Phase 3

For the live controls tried on real sessions (AC-PROOF-02) and the validation page's lists (AC-PROOF-03). Verified 2026-12-18.

- **Run on the stand-in only, never against the real program:** every Phase 3 test of a message, Pause now, Cancel pause, takeover and hand-back (`src/session/antigravity-live.integration.test.ts`, `src/live/antigravity-live-control.integration.test.ts`). What is real in them: the gate, the process scan (`ps`), the lock check (`lsof`) and the commands, which the stand-in runs as processes that lead their own session on a terminal (`test/stand-ins/pty-command.py`, python3). They run on macOS only, and skip without python3.
- **Simulated in those tests:** a conversation open in a terminal is another process holding the presence lock file, or one whose arguments name the conversation; no real `agy` terminal session held it. The stand-in ends a turn `end_turn` when a later prompt arrives and `cancelled` on `session/cancel`, as the design's measurements say the program does.
- **Not tried by Phase 3, and left to the design's Proof list:** a second message written at the first one's Received, a message written while a question's turn is open, and a takeover in Antigravity's full-screen terminal followed by Resume.
