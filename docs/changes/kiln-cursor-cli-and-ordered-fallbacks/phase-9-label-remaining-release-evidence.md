# Phase 9: Label the remaining release evidence and correct the Claude cloud route

**Closed:** 2026-12-01

**Added by delivery audit:** 2026-11-30, after every planned phase closed. It builds what earlier phases left out of the criterion below.
**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Delivery and evidence", "Spending authority"
**Model tier:** standard

## Summary
The published Cursor validation note stops claiming that Claude Code cloud credentials get a warning and a choice, and labels every remaining billing route and test-plan case as documented, observed live, simulated or missing.

## Acceptance criteria covered
AC-RUN-07 (completes it; owned by phase 6)

## What the audit found missing
- **AC-RUN-07, Claude Code cloud route:** `docs/release/kiln-cursor-macos-validation.md`, "What has been proven" → "By provider and billing route", row "Claude Code, API key or cloud provider", labels as simulated an up-front warning and choice for cloud providers. `providerTerms` (`src/billing/provider-terms.ts`) accepts only an identified Anthropic API organization and marks every Bedrock, Vertex, Foundry or other cloud route unavailable ("Kiln cannot identify the billing organization and contract for this API or cloud credential"), as `src/engine/billing.integration.test.ts` "refuses an unidentified cloud payer…" shows. The cloud route needs its own row saying it is unavailable, as the Cursor external-billing row does.
- **AC-RUN-07, subscription use for Claude Code and Codex:** the same table's "Claude Code, personal or Max subscription" and "Codex, personal ChatGPT" rows give no label for the [test plan](kiln-cursor-cli-and-ordered-fallbacks-provider-comparison.md#test-plan)'s "Subscription use across all three agents" cases: resume with the optional account reading hidden, including after a restart (built in phase 8), switching signed-in subscriptions on Codex, and actual authentication, access and quota failures for each agent. Only Cursor's part of that row is labelled.
- **AC-RUN-07, optional ordered routing:** "Ordered choices" labels only the cases it lists. These test-plan cases have no label, not even missing: removing the first fallback, legacy settings, cross-scope atomicity, the Never policy, an unknown first-choice reading, every candidate skipped, a refused fallback, an ambiguous exit, a refused first choice not relaunched, and a started turn never moving providers.
- **AC-RUN-07, up-front API or cloud warning:** the Claude Code API-key row gives no label for the test plan's cases of zero model calls on review or decline, an unreadable limit, and loading historical records that include withdrawn grants.

Search: compare each case in the test plan's seven rows, and each route `providerTerms`, `inspectCursor` and `inspectCursorContinuation` accept or refuse, against "What has been proven". Done when no case or route the search returns lacks a documented / observed live / simulated / missing label, and no row claims support for a route the code refuses.

## Phase dependencies
6 (the published evidence); 8 (Claude Code and Codex resume without optional readings)
