# Phase 3: Message, pause and take over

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
