# Phase 2: Run work on Antigravity

**Parent PRD:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md
**Technical design:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-technical-design.md — relevant sections: "Existing Code", "Choosing a Model" (A computer without Claude Code or Codex; Running the pick), "Limits", "How the account pays", "Running a Session", "Refused Actions", "Reaching a Limit During Work", "Antigravity over ACP", "Data Models"
**Model tier:** demanding — AC-BILL-01 requires a started conversation to carry on through a failed reading or a switched account, yet stop before any request a Gemini API key or Cloud project would pay for (rules that interact; money)

## Summary
Every kind of work Kiln gives an agent can run on the Antigravity model the person picked, with nobody there, and counts as done only when Kiln's own checks agree. Kiln asks before using billing with no plan behind it, looks only at the limits the chosen model uses, and keeps the conversation when one runs out.

## Acceptance criteria covered
AC-CHOOSE-05, AC-CHOOSE-06, AC-LIMIT-02, AC-LIMIT-04, AC-BILL-01, AC-BILL-02, AC-RUN-01, AC-RUN-02, AC-RUN-03, AC-RUN-05, AC-CHOOSE-07 (also applies to this phase's work), AC-RUN-04 (also applies to this phase's work)

## Out of scope for this phase
Messages to a running session, Pause now, takeover, hand-back, and the check for a conversation open in a terminal (Phase 3). The real build, the validation page and the guides (Phase 4).

## Phase dependencies
1 (the saved choice and where a new one starts; the account reading, with each limit's group of models and how the account pays; the checks before Start)
