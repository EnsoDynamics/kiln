# Phase 11: Offer the terminal resume without optional readings, show each Cursor result's context, and correct the release evidence for CLI 2.x

**Closed:** 2026-12-09

**Added by delivery audit:** 2026-12-09, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Spending authority", "Choosing and saving a model", "Cursor CLI 2.x (Grok Build), measured 2026-12-07", "Phase 10 session driver on Cursor CLI 2.x", "Delivery and evidence"
**Model tier:** standard

## Summary
A stopped or paused conversation's terminal resume command stays available when Kiln can't take an optional account reading, as Kiln's own Resume already does. Cursor results that share a model ID show their context window. The published Cursor release evidence says which CLI version each live observation came from, marks what has no live evidence on CLI 2.x as missing, and stops making claims the code and tests no longer support.

## Acceptance criteria covered
AC-SPEND-04 (completes it; owned by phase 2), AC-MODEL-01 (completes it; owned by phase 1), AC-RUN-07 (completes it; owned by phase 6)

## What the audit found missing
- **AC-SPEND-04, terminal hand-back:** the resume command offered for a person's own terminal is withheld when an optional account reading fails. `src/engine/snapshot.ts` (stopped-phase facts, `resumeBilling = engine.billing.forTarget(engine.billingTarget(...))`) and `terminalSpending` in `src/control/projection.ts` judge the existing conversation with the strict launch target, not the subscription-continuation scoping `sessionBillingTarget` / `BillingAuthority.forDispatch` give Kiln's own Resume. A failed Claude `auth status`, a failed Codex `account/read` (`readinessError` in the engine's `inspect`) or a failed Cursor identity read (`CURSOR_UNIDENTIFIED` from `inspectCursor`) sets `canLaunch` false, so `resumeCommand` is dropped and `terminalSpendingReason` shows instead, on the browser's stopped and paused pages and in `kiln handoff`. A metered route and an actual sign-out must still withhold it.
- **AC-MODEL-01, results that share a model ID:** they show their distinguishing settings but not their context. `entryFor` and `wellFormed` in `src/agents/cursor-catalog.ts` drop the context window that `cursor/list_available_models` still carries as metadata on CLI 2.x, so no result's display name gives it. (Built 2026-12-09: measured on CLI `2.0.15`, `cursor/list_available_models` carries no context window; the context comes from the CLI's model cache, as the technical design's "Choosing and saving a model" records.)
- **AC-RUN-07, observed-live claims on a CLI Kiln now refuses:** `docs/release/kiln-cursor-macos-validation.md` rests live evidence for the supported route on CLI `2026.11.22-e9042b2` or the Opus 4.8 presets, which `cursorSessionsSupported` and `cursorParent` no longer launch, without naming the version or labelling the 2.x case:
  - "By provider and billing route", row "Cursor CLI, personal Pro subscription, on-demand disabled": launch, resume, delegation, steering, both pause controls and hand-back cite only `2026.11.22-e9042b2`. Delegation through Kiln on 2.x has no label anywhere.
  - Same table, row "Cursor CLI, installed package, multi-phase build": the Opus 4.8 restart, audit resume and real usage limit carry no version.
  - "Subscription continuity and refusals", Cursor row: "Observed live for restart" and "an Opus quota refusal during resume" give no version; the 2.x packaged run covers neither.
  - "Cursor model selection and launch coverage": "Model selection and identity" (the two Opus contexts, a rejected substitution, agent-managed delegates), "Blocking questions and permission prompts" (the delete confirmation) and "Blocked commands, outstanding delegates and competing owners" (refusal of the next tool, a pause cutting off a delegate, the detected second terminal) give no version.
  Each observed-live claim names the CLI version it came from; a test-plan case with no live evidence on 2.x is labelled missing for 2.x.
- **AC-RUN-07, the pre-Start plan reader:** the "Every launch surface" row says "There is no integrated pre-Start requirements-stage model reader to exercise." Requirements Stages is merged; its plan reader (`runPlanRead` in `src/requirements/plan-read.ts`, gated in `src/home/home-plan.ts`, which waits on a metered Claude route) makes a model request. The test plan's case "for any integrated pre-Start plan reader, check authority before it submits a model request" needs its label.
- **AC-RUN-07, on-demand caps:** the row "Cursor CLI, personal Pro subscription, on-demand enabled" says "Parser fixtures cover capped and uncapped spending". The 2.x parser (`onDemandOf` / `onDemandSpending` in `src/billing/cursor-usage.ts`) reads no cap, and `src/billing/cursor-usage.test.ts` has no capped fixture.
- **AC-RUN-07, the model-pool row:** "Ordered choices", row "Cursor model-pool forecast and dispatch", says the forecast and launch use "the 97% Other Models reading" and that repeatable proof is missing because "the forecast can still have no meter". The cited test ("uses the same dated, account-bound Cursor limit in the forecast and dispatch", `src/engine/usage-fallback.integration.test.ts`) uses the "Cursor models" pool and waits for the billing inspection before asserting.

## Phase dependencies
None: every earlier phase is closed.
