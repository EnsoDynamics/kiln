# Phase 3: Message, pause and take over

**Closed:** 2026-12-18

**Parent PRD:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md
**Technical design:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-technical-design.md — relevant sections: "Live Controls", "Existing Code", "Running a Session" (What the session leaves running; A question; Whether the conversation still exists), "Refused Actions" (Carrying on), "Commands and control API", "Data Models"
**Model tier:** demanding — AC-CTRL-03 requires that Kiln and a person's terminal never drive one conversation at once (concurrent work; lost or corrupted records)

## Summary
On macOS, a person watching an Antigravity session can send it a message, pause it, open the same conversation in their own terminal and hand it back, as they can with Claude Code. Kiln won't resume a conversation it can see is still open in a terminal.

## Acceptance criteria covered
AC-CTRL-01, AC-CTRL-02, AC-CTRL-03, AC-CHOOSE-05 (also applies to this phase's work), AC-CHOOSE-07 (also applies to this phase's work), AC-BILL-01 (also applies to this phase's work), AC-RUN-04 (also applies to this phase's work), AC-RUN-05 (also applies to this phase's work)

## Out of scope for this phase
Proving the controls in packaged Kiln, the validation page and the guides (Phase 4).

## Phase dependencies
1 (Antigravity's first-run screens finished, before a takeover can open); 2 (a running session, its record of actions and processes, its follow-ups after a refusal, and its resume)

## Carried forward from Phase 2

What Phase 2 built that this phase extends, and what it left for it. Verified 2026-12-17.

- **The driver has no live controls yet.** `src/session/antigravity-session.ts` gives the engine a control with `interrupt` (writes `session/cancel`, then closes the program's input), `endTree` and `closed` only. It has no `sendMessage` or `inputOpen`, opens no gate, and keeps no partial text for a cancelled turn. A message, the gate's stop by a cancelled turn and the pause release (technical design, "Live Controls") all start from there.
- **Follow-ups assume no message arrives.** The driver's prompt loop sends the first prompt, then only refusal follow-ups; `followUps` counts one once it is written. The rules for a turn a message replaced, a refusal carried into the message's turn, and a pending Pause now holding a follow-up back ("Refused Actions", "Carrying on") aren't built.
- **The pause release's missing-conversation sentence isn't built.** A stopped session's check is (`conversationGone` and `reopenCheck` in `src/engine/engine.ts`, "Antigravity CLI has no saved conversation for this session."). The pending hold's own reopen check, in the release path of `src/engine/engine.ts`, still chooses between Cursor CLI's and Claude Code's check, so an Antigravity session falls to Claude Code's there.
- **A process Kiln couldn't stop holds the resume.** `run.antigravity.cleanupFailure` is set when an attempt's processes can't be stopped, at the attempt's end or after a restart, and the engine's safety check then stops the resume until Check again stops them (technical design, "After Kiln restarts"). A release that stops the attempt's processes goes through the same record.
- **Tests.** `src/test-support/antigravity-engine.ts` (`antigravityHarness`) gives a real engine with the stand-in `agy`; `test/stand-ins/agy-stand-in.mjs` lists its facts and actions in its header. The stand-in plays one scripted turn for each `session/prompt` and honours `session/cancel` only while a turn waits on a file (`waitForFile`): it doesn't yet model a prompt that arrives while a turn is running, a cancel during a command, or a conversation open in a terminal. Its shapes come from the recordings in `test/fixtures/antigravity-acp/`; `scripts/exploration/record-antigravity-acp-session.mjs` records more from the real program, scrubbed.
