# Kiln Cursor CLI and Ordered Fallbacks design refinement state

Started 2026-11-28. Pass 2 paused on feature/kiln-cursor-cli pending live test authority and product review.
Existing code posture: Preserve (technical design, Existing Code).
PRD words at start and growth baseline: 2,982. Blob: 8064fe3aa36716cd32cae6c124e4751d776b5198.

## Documents

The PRD, technical design, assumptions, provider comparison and mockups share this directory.

## Passes

Pass 1: 5 new questions, 5 taken, 1 resolved, 4 awaiting provider evidence or a reserved product decision. No deferred, dropped or assumption entries.

Pass 2: no new questions, 5 tracked repeats, no deferred questions. The PRD, design, resolver and release matrix agree on missing-Claude routing. No additional question resolved. The skill pauses after two low-yield passes.

## Questions

| ID | Pass | Question | Type | Impact | Confidence | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | Evidence of exact effective configuration on launch and resume? | Technical | High | 30% | Blocked on live qualification | TD, Qualification and decisions before implementation |
| Q2 | 1 | How can a single owner and named child be verified through hand-back? | Technical | High | 25% | Blocked on live qualification | TD, Qualification and decisions before implementation |
| Q3 | 1 | Which managed billing routes can be identified? | Technical / scope | High | 40% → 98% for evidence inventory | Blocked on release scope | TD, Account evidence and its limits |
| Q4 | 1 | How should verified context combinations be selected? | Business | Medium | 75% | Awaiting picker review | — |
| Q5 | 1 | Threshold on an inherited missing-Claude primary? | Technical | High | 80% → 99% on existing behavior | Resolved | PRD AC-ROUTE-01 and TD Forecast, dispatch and recovery |

## Question notes

Q1: Native /context displays the server allocation after a turn. Use a fresh breakdown on launch and after same-chat resume. A badge or prior-turn reading is insufficient. SDK model presets can identify complete combinations only when bound to the applicable account and transport. Current Opus 4.8 qualification is still open.

Q3: The installed Codex 0.172.0 protocol can match routed account and usage but does not determine member terms. No live managed seat is qualified; Doug's release-scope decision is pending.

Q2: Two separately resumed native processes both reached pre-submit. The named child produced Task events without lifecycle callbacks. Native persist attach only changes PTY attachment. Challenge ordinary launches without explicit plugin flags and prove child identity and exit. Current interface remains unqualified.

Q5: The existing resolver substitutes the inherited Codex choice before applying policy; an unknown Codex reading can still start a migrated one-slot row. Under Threshold, check any unused configured alternative exactly once in stored order when Codex reaches its limit. Preserve the actual slot for history.

## Conflict check

Pass 1 cross-check found six additional intentional partial replacements and one existing pointer to expand. No unintended changes. Added pointers under AC-MODEL-04, AC-ROUTE-05, AC-SPEND-01 and AC-SPEND-03; expanded AC-ROUTE-01. Changed after pass 1: none.

## Register re-sort

Zero open entries. SETUP-001, USAGE-001 and CONTROL-001 already have stakeholder rulings.

## Conformance

Pass 1: checked placement and reconciled the provider comparison and qualification section with the native preset source and routing contract. All 27 criteria retain design coverage. PRD grew from 2,982 to 3,129 words, below the growth-check threshold.

Pass 2: conformance clean. Verified 27 unique criteria, all local Markdown file targets and eight local anchors. No requirements edits this pass.

## Exploration scripts

None.

## Noticed, out of scope

None.

## Blockers

Q1–Q2 need a verified test allowance or authorization covering the named-model prompts. The SDK alternative also needs separate personal-key authorization if pursued. Q3 needs Doug’s release scope for managed seats whose payer or base entitlement cannot be proven. Q4 needs his picker review before the mockup changes.

## Next action

Resume from Doug’s qualification decisions. Fold his picker choice into AC-MODEL-01 and the affected prototype states, record the required managed routes, and run the authorized launch, resume and competing-owner tests. Final verification and consolidation follow once the blockers clear.
