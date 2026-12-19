# Phase 6: Complete Antigravity CLI runs, limit recovery, live controls and guides

**Closed:** 2026-12-19

**Added by delivery audit:** 2026-12-18, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md
**Technical design:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-technical-design.md — relevant sections: "Running a Session", "Refused Actions", "Reaching a Limit During Work", "Live Controls", "Integration Points", "Delivery"
**Model tier:** standard

## Summary
Let a phase with prerequisite preparation run on Antigravity CLI, make its usage-limit screens and refused-again handling match Claude Code's, show refused actions on the phase hand-back page, name Antigravity CLI wherever the live controls name their agents, and finish the validation page and command-line guide.

## Acceptance criteria covered
AC-LIMIT-04 (completes it; owned by phase 2), AC-RUN-01 (completes it; owned by phase 2), AC-RUN-03 (completes it; owned by phase 2), AC-RUN-05 (completes it; owned by phase 2), AC-CTRL-02 (completes it; owned by phase 3), AC-PROOF-03 (completes it; owned by phase 4), AC-GUIDE-01 (completes it; owned by phase 4)

## What the audit found missing
- **AC-LIMIT-04:** `limitView` in `src/engine/snapshot.ts`, Antigravity branch, never sets `account.percent` or `account.atLimitUntil`, so the amber "at 100% until" line beside Resume (Needs you) and Resume now (Waiting) never appears for Antigravity CLI.
- **AC-LIMIT-04:** The same branch never sets `blockingLimit` and fixes `automaticResume.at` to the refusal's reset plus 60 s, where the engine schedules from the latest reading (`resetReadingAt`), so the countdown and "the other limit is at 100%" line go wrong when the other counted limit fills or a reset moves during the wait.
- **AC-LIMIT-04:** `refusedAgain` and `refusedAgainAcross` in `src/engine/engine.ts` compare `run.account`, which is set only for Claude Code (`readAccountBeforeResume` is skipped for other agents), so an Antigravity resume refused on a newly signed-in account goes to Needs you instead of starting a new wait; the resumed run's `limitRefusal.account` is unused.
- **AC-RUN-01:** `requirePreparationRelease` in `src/engine/engine.ts` sends Antigravity down the Claude Code branch, where its live `configRoot` (`antigravityFolder`) never equals `claudeConfigFolder`, so on macOS every prerequisite-preparation phase stops with "Restore the preparation attempt's process gate and Claude profile…" (reached from `advancePreparation` and `recheckPreparationAdmission`); it should take the branch Codex and Cursor take (`codexSafetyProblems`).
- **AC-RUN-03:** `view/src/screens/PhaseHandoff.svelte`, the page `view/src/App.svelte` routes a phase's done-check, not-resumable and billing stops to, never renders `stop.refusedActions`; only `NeedsYou.svelte` does.
- **AC-RUN-05 and AC-CTRL-02:** Live-control wording names only Claude and Cursor. Search: `grep -rn "Claude and Cursor\|Claude or Cursor" src view/src` (non-test files). Failing sites: `src/engine/engine.ts:919`, `src/engine/engine.ts:920`, `src/control/server.ts:228`, `view/src/components/PausePanel.svelte:82`, `view/src/screens/Running.svelte:39`, `view/src/screens/PhaseDetail.svelte:117`, `view/src/screens/PhaseDetail.svelte:120`. Done when no site the search returns fails.
- **AC-PROOF-03:** `docs/release/kiln-antigravity-macos-validation.md` labels only "Pause after the activity, cancelled" for Antigravity CLI; whether Pause after this phase taking effect was observed live, simulated or not tested is not stated.
- **AC-GUIDE-01:** `docs/kiln-command-line-and-bot-control.md` does not give Antigravity CLI's required version (1.5.32 or later), the skill folders it reads (`.agents/skills`, `~/.agents/skills`, `~/.gemini/config/skills`), or when Google charges outside the plan.

## Carried from Phase 5
- **AC-PROOF-03:** Since Phase 5 a Google Cloud sign-in with a project is a Cloud project only when its plan read answers with no license tier (technical design, "How the account pays"). That read on a Cloud sign-in is simulated, never observed live (ACCT-001), so the validation page's Google Cloud project row must say so.

## Phase dependencies
2 (sessions, preparation, limit recovery and refused actions); 3 (live controls); 4 (the validation page and the guides)
