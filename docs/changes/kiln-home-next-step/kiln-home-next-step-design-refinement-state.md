# Design Refinement State — Kiln home next step

Started: 2026-12-08 · Current pass: 1 · Status: In progress
Branch: feature/kiln-home-next-step
Existing code posture: Preserve (technical design, Existing Code)
PRD words: at start 4116 · growth baseline 4116, blob ec8c9af4b585d82b69323e57511635e0179e9ea6
Last updated: 2026-12-08 UTC

## Documents

| Document | Path relative to this directory |
|---|---|
| PRD | kiln-home-next-step-prd.md |
| Technical Design | kiln-home-next-step-technical-design.md |
| Assumptions | kiln-home-next-step-assumptions.md |
| Supporting | mockups/kiln-home-next-step-home-screen.html and ../../../source-material/kiln-home-next-step/ |

## Passes

| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 2 | 2 | 1 | 1 | 0 | 0 | 0 |

## Questions

| ID | Pass | Question | Type | Impact | Confidence start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | What does a merged line show when all phases were cancelled before any build? | Business | High | 66 → 80% | Assumption | PHASE-002; AC-READ-01 and AC-FIN-01; technical design; mockup |
| Q2 | 1 | How are requirements rows grouped if the method omits milestone boundaries? | Technical | Medium | 79 → 97% | Resolved | Technical design, Reading the method and the repository; Verification and delivery |

## Question notes

Q1. An explicit all-cancelled plan is never built whole. Apply ordinary group and audit rules until landed, then show Finished and “0 phases built, N cancelled”. Link the shared landing that removed the final eligible leaf and label it as a cancellation. Mixed plans still link the last real build. Alternative: omit the date/link where there was no build. Low impact, team decision, 80%. Evidence: brief lines 29, 53, 107; prototype; PHASE-001; earlier home AC-DONE-01/02; Oct 31 phase history. No example or ruling about the zero-built link. The original discussion is unavailable. See also scan.ts:588–591.

Q2. Bind each ordinary occurrence to PRD, Technical design or Review & plan in the existing method read. Inclusive milestone ranges settle it where unambiguous; otherwise use the method's account of the occurrence, validated against known boundaries/order. Match recorded occurrences, never skill spelling. Keep known rows/headline, one unknown piece per affected group, skipped only on positive evidence of omission. Add partial-boundary, repeated skill and omitted-design test definitions. Evidence: AC-PATH-02; src/requirements/plan.ts:103–117, plan-read.integration.test.ts:18, stage-fallback.integration.test.ts:126, rows.ts:129–151. No script.

## Exploration scripts

None.

## Conflict check

Pass 1 checked the whole PRD. Nine earlier criteria affected by six added partial-replacement lines. No unintended conflict. Changed after pass 1: AC-READ-01, AC-FIN-01, AC-FIN-02, AC-LINE-01 and AC-LINE-02.

## Register re-sort

Pass 1: 4 open entries, all business. LINE-001 and NEXT-003 stay above the line; READ-002 and TRACK-002 stay below. No entries moved, written up, settled by lookup, moved to technical, or raised. Each contains its alternative, impact and research. Independent second check confirmed all four.

## Noticed, out of scope

None.

## Blockers

None. Source, Git history and fixtures are available locally.

## Next action

Final conformance and conflict recheck, then final readiness verification. Pass 1 conformance and headless Chrome checks passed. PRD 4116 → 4319 words; growth check not triggered. No deferred or blocked questions.
