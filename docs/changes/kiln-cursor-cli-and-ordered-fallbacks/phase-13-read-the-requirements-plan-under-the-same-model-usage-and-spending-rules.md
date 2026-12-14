# Phase 13: Read the requirements plan under the same model, usage and spending rules

**Closed:** 2026-12-10

**Added by delivery audit:** 2026-12-10, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Delivery and evidence" (its first paragraph extends the same contracts to the plan reader and authorizes it before its first model request), "Forecast, dispatch and recovery", "Spending authority", "Phase 10 session driver on Cursor CLI 2.x"
**Model tier:** standard

## Summary
The requirements plan reader, both the home page's read and the read inside a run, follows the rules every other Kiln session follows. It runs on the Requirements stages row's choice as one-model mode and the fallback policy resolve it, including Cursor, it launches only on a permitted route, and it says which choice it used and why. The PRD's Scope boundary applies these rules to the plan reader once Requirements Stages has landed, which it has. The Requirements Stages design's "no resume and no fallback" for the plan read still holds for resume; the choice of route is this PRD's.

## Acceptance criteria covered
AC-MODEL-02 (completes it; owned by phase 4), AC-MODEL-06 (completes it; owned by phase 3), AC-MODEL-08 (completes it; owned by phase 4), AC-CHOICE-01 (completes it; owned by phase 1), AC-ROUTE-01 (completes it; owned by phase 3), AC-ROUTE-02 (completes it; owned by phase 3), AC-SPEND-02 (completes it; owned by phase 2)

## What the audit found missing
- **AC-MODEL-08, AC-MODEL-02, the plan reader on Cursor:** `runPlanRead` in `src/requirements/plan-read.ts` (line 41) refuses `agentId === "cursor"` ("Kiln reads the requirements plan with Claude Code or Codex, not Cursor CLI."). So on a Cursor-only installation the plan read always fails, both in a run (`Engine.refreshRequirementsPlan` → `startPlanRead` in `src/engine/engine.ts`) and on the home page (`readPlan` in `src/home/home-plan.ts`, which also has no Cursor tool and, with Codex absent, reports the read unavailable). The read must launch Cursor on the saved launch spec through the Cursor session driver (`runCursorSession`), as stages do.
- **AC-CHOICE-01, one-model mode on the home page:** `readPlan` in `src/home/home-plan.ts` (lines 44–89) reads `defaults.rows.requirements` directly and ignores one-model mode, so with one model chosen for everything the home read still runs on the row's Claude Code or Codex choice. The in-run read resolves through `notStartedChoice(PLAN_READ_KEY)` and is correct apart from the Cursor refusal above.
- **AC-ROUTE-01, AC-ROUTE-02, the fallback policy:** neither read goes through `routesFor`/`chooseRoute`. The in-run read (`startPlanRead`, `planChoiceSignature`) launches `notStartedChoice(PLAN_READ_KEY)`: it never reads usage under Threshold, and under Always it takes Fallback 1 with no move to Fallback 2 and no stop when every configured candidate is unready. The home read ignores Never, Threshold and Always. With Claude Code missing it takes `row.fallbacks.find(f => f.agentId !== "claude_code")`, which can be Cursor rather than the row's Codex choice, and it does this under Always too.
- **AC-MODEL-06, the plan reader's fallback is unexplained:** when `readPlan` substitutes a fallback, the home screen (`view/src/screens/Home.svelte`, around lines 256–258) shows only reading, failed with a reason, or waiting for billing. It never says the read ran on a fallback or why. The in-run read records no launch decision a person can inspect.
- **AC-SPEND-02, unqualified routes:** `startPlanRead` in `src/engine/engine.ts` (around line 7803) holds only when `route === "metered" && !approved` or on `readinessError`, and never checks `summary.spending.permitted`. So it launches on a route `providerTerms` (`src/billing/provider-terms.ts`, line 23) marks `unavailable` without a readiness error: a Claude Team seat, a settings route, or Codex without the Plus/Pro check. `readPlan` in `src/home/home-plan.ts` likewise waits only on `route === "metered"` and fails only on `readinessError`. Both must refuse a route that is unavailable or not permitted, as `runProcessOnce` does with `spending.permitted`.

## Phase dependencies
None: every earlier phase is closed.
