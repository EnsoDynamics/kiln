# Design Refinement State — kiln-fast-track

Started: 2027-01-02   Current pass: 8   Status: Consolidating
Branch: feature/kiln-fast-track
Existing code posture: Preserve (source: TD)
PRD words: at start 5322 · growth baseline 5322, blob fcba4c296b2ce2b5facbb49b1ebbfe66df7f51e9
Last updated: 2027-01-02 06:54 UTC

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-fast-track/kiln-fast-track-prd.md |
| Technical Design | docs/changes/kiln-fast-track/kiln-fast-track-technical-design.md |
| Assumptions | docs/changes/kiln-fast-track/kiln-fast-track-assumptions.md |
| Supporting | docs/changes/kiln-fast-track/mockups/kiln-fast-track.html; source-material/kiln-fast-track/kiln-fast-track-brief.md; source-material/kiln-fast-track/kiln-fast-track-prototype.html |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| D1 | 8 | Pre-Start `billing` `fast_support` hold suppression: when `planWaitsForBilling` is true and a non-waiting `models` hold exists (with no non-waiting `billing` hold), should `fast_support` be suppressed (TD §Learning Both Tracks) or emitted (TD §Start Card)? | Technical | MEDIUM | 75 → 75 | Pending | — |

## Question notes

### D1
Proposed answer: Check `src/engine/start-card.ts` (`startHolds`) to verify whether a non-waiting `models` hold already suppresses `billing`-related holds or whether `billing` `fast_support` should suppress only on a non-waiting `billing` hold vs both `models` and `billing`. Evidence: TD §Learning Both Tracks (`billing` bullet) vs TD §Start Card (`fast_support` `billing` bullet). Checked: Phase 8 consolidation.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2027-01-02 · 37 earlier criteria changed · 11 Replaces lines written · 1 raised as question (Q1)
Changed after pass 1: AC-TRACK-05, AC-LIVE-01, AC-HOME-02, AC-FAST-02, AC-FAST-03, AC-METHOD-04, AC-HOME-01, AC-CARD-02, AC-PLAN-01, AC-PLAN-02
Completion: 2027-01-02 · 10 criteria re-checked · 1 missing Replaces in part added on AC-TRACK-05, 0 unintended conflicts

## Register re-sort
Pass 1: 2027-01-02 · 3 open entries · 1 moved to design (UI-001) · 0 written up · 1 settled by lookup (SWITCH-001) · 0 moved to technical · 0 raised as Technical questions · 1 stay business (DEFAULTS-001)

## Noticed, out of scope

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Run Phase 8 consolidation check against completion commit `8654ac31`, commit consolidation, then run Phase 9 to settle D1.
