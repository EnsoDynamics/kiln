# Phase 2: Run work on Antigravity

**Closed:** 2026-12-17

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

## Carried forward from Phase 1
- **The launch stop to replace.** Until this phase, every launch path refuses Antigravity CLI with `ANTIGRAVITY_LAUNCH_UNAVAILABLE` (`src/agents/antigravity-models.ts`): the engine's billing `inspect` returns it as `readinessError` (so Start is refused, pointing at the Antigravity CLI account card), `launchSessionNow` throws it, `home-plan.ts` reports it for a home plan read, and `runPlanRead` refuses with it. `src/engine/antigravity-launch.integration.test.ts` proves the stop; this phase replaces each with the real session and rewrites that test.
- **Billing is read only for a run that names Antigravity.** `accountBillingTargets` and `readAccount` in `engine.ts` skip Antigravity's billing while no choice needs it; the inspect branch is a placeholder summary (route `subscription`, plan and email from the reading) that AC-BILL-01 and AC-BILL-02 replace.
- **Limits already carry their group.** Each Antigravity limit is scoped `{ by: "group", name, models }`, and `countedFor` (`src/models/counted-limits.ts`) counts it only for the models in its group, so AC-LIMIT-02's launch decision can use the existing rule.
- **`kiln model-defaults` still waits on Antigravity's full reading** when `agy` is installed (`readAgents` in `model-defaults-command.ts`); the home plan read skips it unless a choice names it. AC-CHOOSE-07 for this phase's run paths: a run that names Antigravity nowhere must not wait on it.

