# Phase 12: Judge the requirements review's terminal resume by billing, show the pull request's choices before Start, and label the remaining release evidence

**Closed:** 2026-12-10

**Added by delivery audit:** 2026-12-10, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Spending authority", "Forecast, dispatch and recovery", "Phase 10 session driver on Cursor CLI 2.x", "Delivery and evidence"
**Model tier:** standard

## Summary
The terminal resume command a requirements stage's review offers is withheld on the same billing terms as the one a stopped or paused phase offers. Before Start, the plan shows the pull request session's row with where each of its choices stands, as it does for phases and audits. The published Cursor release evidence credits the second-fallback launch the CLI 2.x packaged run recorded and labels three test-plan cases that have no label.

## Acceptance criteria covered
AC-SPEND-04 (completes it; owned by phase 2), AC-ROUTE-05 (completes it; owned by phase 3), AC-RUN-04 (completes it; owned by phase 6), AC-RUN-07 (completes it; owned by phase 6)

## What the audit found missing
- **AC-SPEND-04, the requirements review's terminal hand-back:** `requirementsView` in `src/engine/snapshot.ts` (the `view.review` construction, `resumeCommand`, rendered by `view/src/screens/Requirements.svelte`) offers the command whenever `engine.reopenCheck(latest)` is available, with no billing judgment. A detected separate API route (an Anthropic API credential now in effect) or an actual sign-out doesn't withhold it, where the stopped-phase facts in the same file judge it with `engine.resumeBillingTarget(recovery)`, `billing.forTarget(...).canLaunch` and, for Codex, `reviewedCodexHome(..., subscriptionContinuation)`. A failed optional account reading must still not withhold it.
- **AC-ROUTE-05, the pull request session before Start:** `plannedAuditRows` in `src/engine/snapshot.ts` returns only the audit rows while the run is `not_started`, so no row shows the pull request (or Finalize delivery) session's choices and their standings. `Engine.spendingTargets` and `spendingHold` already evaluate that session, and can hold Start on it, from its own Pull request row of Model defaults. The row exists only once the run is underway (the `final_delivery` row in the same function).
- **AC-RUN-04 and AC-RUN-07, the second-fallback launch on CLI 2.x:** `docs/release/kiln-cursor-macos-validation.md` labels it **Missing** on CLI 2.x in the "Cursor CLI, installed package, multi-phase build" row, the "Every launch surface" row, the "Packaged second fallback" row and the Regressions paragraph, and the 2.0.15 "Packaged run" paragraph omits it. The 2026-12-09 run on CLI `2.0.15` (`kiln-temp-cursor-proof-ph10-20261209b`) recorded it: phase 1's Codex stand-in refused before any turn (`preWorkRefusal: selection`, zero `turn/start` calls), and the Cursor session launched with attempted slots `[1, 2]` on Fallback 2, which `scripts/proof-run/cursor-packaged-workflow-proof.mjs` asserts before it reports a pass. The test-fixing batch, restart and real usage limit remain Missing on 2.x.
- **AC-RUN-07, the test plan's "Full run and regression" case:** "Tools, skills and output" in "Packaged run" names only CLI `2026.11.22-e9042b2`; real tool and skill execution and session and output evidence carry no CLI 2.x label, observed or missing.
- **AC-RUN-07, the test plan's "Up-front API or cloud warning" case:** "newly configured metered routes", a separate route configured during a run and warned about before its first use, has no label in "Metered spending review" or elsewhere.
- **AC-RUN-07, the test plan's "Model selection and identity" case:** "new named variants" has no label in the "Model selection and identity" row of "Cursor model selection and launch coverage".

## Phase dependencies
None: every earlier phase is closed.
