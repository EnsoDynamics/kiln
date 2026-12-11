# Design Refinement State — kiln-pick-up-work-built-by-hand

Started: 2026-12-11   Current pass: 3   Status: In progress
Branch: develop (shared checkout; documents-only; commit locally, never push)
Existing code posture: Preserve (source: TD §Existing Code)
PRD words: at start 1810 · growth baseline 2316, blob 19ac1df2560f263d92a2e88b9af669b00c150030 (growth check after pass 1, read by the orchestrator: no new obligation, no history, no code-level decision)
Last updated: 2026-12-11T22:03Z

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md |
| Technical Design | docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-technical-design.md |
| Assumptions | docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-assumptions.md |
| Supporting | docs/changes/kiln-pick-up-work-built-by-hand/mockups/kiln-pick-up-work-built-by-hand.html |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 23 | 13 | 12 | 1 | 10 | 0 | 0 |
| 2 | 6 | 16 | 16 | 0 | 0 | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | A branch holding later work with zero phases added since the run: show the panel (count zero, what wording) or narrow AC-PICKUP-01? (TD Open Questions) | Business | HIGH | – → 90 | Assumption | RULE-001; PRD Later work, AC-PICKUP-01; mockup state 5 |
| Q2 | 1 | Finished run whose PR was squash- or rebase-merged: lineCopy returns run_branch, so the later-work branch isn't selected; should a confirmed merged PR count as merged in runMergedIn? (TD Open Questions) | Technical | HIGH | – → 93 | Resolved | TD §Choosing the Branch, Data Models |
| Q3 | 1 | An adopted worktree's uncommitted implementation edits are captured in a counted audit's snapshot and so treated as audited: right? (review commit 0be4b21c, question for the owner) | Business | HIGH | – → 96 | Resolved | AC-HAND-01; TD §Design Decisions, §Counting Audits |
| Q4 | 1 | An audit whose loop limit is 0 (AC-ZERO-02/03): does it stay skipped under AC-HAND-02/03? (conflict check) | Business | MEDIUM | 95 → 95 | Resolved | AC-HAND-02, AC-HAND-03; TD §Counting Audits |
| Q5 | 1 | Run's branch gone but its PR not merged: does AC-WAIT-01 still win over AC-PICKUP-01? (conflict check) | Business | MEDIUM | 95 → 95 | Resolved | AC-PICKUP-01, Out of Scope |
| Q6 | 1 | Phases added on the run's own branch after its merge and audited by hand: home reads the run's record (audits to come) while Continue counts them, breaking AC-HAND-03; should the home call handRunStanding when that branch has a phase the run never planned? (found by Q2) | Technical | HIGH | 70 → 95 | Resolved | TD §Counting Audits (Agreement with the home); AC-HAND-03 |
| Q7 | 1 | Branch continuation: what replaces the same-proposal-id check while preparing, retrying or superseding an acceptance? | Technical | HIGH | 80 → 94 | Resolved | TD §Continue on a Branch |
| Q8 | 1 | Which readAcceptance identity rules apply to a branch source (-continue-<id> name, baseCommit, path)? | Technical | HIGH | 88 → 96 | Resolved | TD §Continue on a Branch |
| Q9 | 1 | What later proves that phases closed on the branch reached the base (integration stamps, executionFinished)? | Technical | HIGH | 75 → 93 | Resolved | TD §The Plan Check, §Continue on a Branch |
| Q10 | 1 | How is a press found again when a fresher offer is accepted, or the CLI sent no id (409s, replay)? | Technical | HIGH | 88 → 95 | Resolved | TD §Continue on a Branch, §Data Models |
| Q11 | 1 | Which preview fields does the offer store and hash (scopeDigest, id, early-merge grants)? | Technical | HIGH | 80 → 95 | Resolved | TD §The Plan Check, §Data Models |
| Q12 | 1 | Is an automatic Start from selection on Documents found recomputed at each open until Start? | Technical | HIGH | 70 → 92 | Resolved | TD §Choosing the Branch |
| Q13 | 1 | Where exactly does Start record counted audits so a crash can't lose them? Proposed: inside finishSetup, in the save that sets setupCompletedAt; failed capture fails setup. (engine.ts:12003-12038, 3809, 6936) | Technical | HIGH | 88 → 95 | Resolved | TD §Counting Audits |
| Q14 | 1 | Do counted audits owe development-delivery evidence? Proposed: skip them in ownerDeliveryCheck routing and acceptAuditDocuments, as phases closed before the run (AC-DEV-03). (engine.ts:8671-8678; development-delivery.ts:760-779) | Technical | HIGH | 90 → 90 | Resolved | TD §Counting Audits, Routing |
| Q15 | 1 | Which record is the Continue snapshot captured against? Proposed: a provisional record built from the acceptance; delivery then test, round 1, usual report path, no file. (snapshots.ts captureSnapshot; engine.ts:8806-8832) | Technical | MEDIUM | 88 → 96 | Resolved | TD §Counting Audits |
| Q16 | 1 | Adopted folders when a worktree isn't <folder>/<repo> or only some repos have one. Proposed: adopted keep their path; new entries beside them get checkWorktreePath only; whole-folder check only when nothing adopted. (engine.ts:3741-3764, 12130-12150; continuation-setup.ts:43) | Technical | MEDIUM | 88 → 95 | Resolved | TD §Continue on a Branch, Setup |
| Q17 | 1 | Which tip is used when origin moved or dropped the branch since the last fetch? Proposed: after selection the preview's tip everywhere; absent in the PRD's repo makes the choice unavailable. (start-from.ts:46, 107-120) | Technical | MEDIUM | 85 → 92 | Resolved | TD §Choosing the Branch |
| Q18 | 1 | Prerequisite status of a closed_on_branch phase; does the earlier-delivery check run with no phase left? Proposed: ready, evidence <branch>@<tip>; carried check for every branch offer; a repo without the branch checked at its base. (continuation-readiness.ts) | Technical | MEDIUM | 90 → 90 | Resolved | TD §The Plan Check |
| Q19 | 1 | Uncommitted edit to a linked document outside the PRD folder blocks activation (digest reads worktree files). Proposed: compare the plan read from Git at runStartCommit. (engine.ts:5706-5708; plan-reconciliation.ts:296) | Technical | MEDIUM | 90 → 90 | Resolved | TD §Continue on a Branch |
| Q20 | 1 | Start from changed while a check runs. Proposed: save the choice, wait for that reading, check again; refuse while preparing. (engine.ts:6380, 5793-5805) | Technical | MEDIUM | 90 → 90 | Resolved | TD §Interfaces |
| Q21 | 1 | Which checkouts does the other-repositories audit check read; alsoRepositories undefined. Proposed: pass repository names; move checkoutBeside and the shared-branch lookup into handRunStanding. (home/scan.ts:826-833, 1171, 197) | Technical | MEDIUM | 90 → 90 | Resolved | TD §Counting Audits |
| Q22 | 1 | PR text and the finished page's Closing audits line for a counted audit (loop count 0 reads as never ran). Proposed: "Delivery audit: run by hand" in both. (audit-names.ts:105; AC-HAND-02) | Business | LOW | 75 → 95 | Resolved | AC-HAND-02; TD §Interfaces |
| Q23 | 1 | A phase the run completed whose document has no Closed line (waived, or line removed): home names it next, Continue treats it as finished; should completed leaves count as closed in both, including the design's 'every eligible leaf is Closed' test? (found by Q6; completed-plan-accounting.ts carried_completed; AC-BACK-01) | Technical | MEDIUM | 75 → 93 | Resolved | AC-HAND-03; TD §Counting Audits |
| Q24 | 2 | A finished run's own branch gains only non-phase commits after its merge (such as an audit record) while another branch holds later work: the home reads the run's branch (scan.ts:752-755), the page selects the other; AC-PICKUP-06's table has no row, and the Later work paragraph and RULE-001 imply the home reads the base. Should the home skip that branch? (pass 1 conformance) | Technical | MEDIUM | 70 → 93 | Resolved | TD §Choosing the Branch; AC-PICKUP-06 |
| Q25 | 2 | Branch offer: a repository named by a phase closed on the branch can't be found on this machine. Proposed: a readiness problem in readinessProblem's words, Continue unavailable; one only unfinished phases name is left to the stop as today. (continuation-readiness.ts repository loop; stop-questions.ts; engine.ts ~13143) | Technical | HIGH | 85 → 96 | Resolved | TD §The Plan Check |
| Q26 | 2 | Re-checks of an accepted or pushed offer read that offer's own source, the base included; pressing Continue on a base offer and its Retry save { newFromBase: true }. (engine.ts ~5696-5704, ~6349-6371) | Technical | MEDIUM | 90 → 90 | Resolved | TD §Continue on a Branch |
| Q27 | 2 | The one extra read of a merged reading without mergedHead fails: keep the merged reading, no readError, never fail the check, use pushedSha, try again next check; archived executions never re-read. (delivery-reading.ts; engine.ts ~5815-5840) | Technical | MEDIUM | 90 → 90 | Resolved | TD §Data Models |
| Q28 | 2 | Which base does lineCopy compare against for a run whose base isn't the repository's shared branch? Proposed: every caller passes the started run's settings.baseBranch; with no run, the shared branch. (scan.ts:197-202, 729, 1005-1008; worktree-setup.ts:49) | Technical | MEDIUM | 65 → 90 | Resolved | TD §Choosing the Branch, "The base" |
| Q29 | 2 | addedSentence's origin words for a branch source: leave origin unset, end with "on <branch>". (new-phases-wording.ts; completed-plan-discovery.ts:234-240) | Technical | LOW | 90 → 90 | Resolved | TD §The Plan Check |

## Question notes

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2026-12-11 · 7 Replaces lines written (AC-AUDIT-01/AC-TEST-01, AC-CONTINUE-01, AC-OFFER-03, AC-PATH-09, AC-FIND-03, AC-NEUTRAL-07, AC-NEUTRAL-02) · 2 existing lines fixed (AC-FROM-01 removed, AC-BEGIN-08 reworded) · 2 raised as questions (Q4, Q5); a third merged into Q1
Changed after pass 1 (recheck at completion): AC-PICKUP-01, AC-PICKUP-06 (new AC-GROUP-01 and AC-DONE-02 Replaces line), AC-HAND-01, AC-HAND-02, AC-HAND-03, "Later work" definition (AC-PICKUP-06, 07)

## Register re-sort
Not applicable: no assumptions document before this run.

## Noticed, out of scope
- Development installs: unreleased builds saved Documents found's `start` automatically (kiln-command.ts:346, 361); those never-started records keep it as if chosen. Change Start from once by hand; no migration.
- `kiln run --branch` is ignored when the checkout already holds the phase documents (src/start-checks.ts:189); behaves as today, stated in the design.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Pass 2 committed. Pass 3 discovery running (small; yield stop is fewer than 3 new questions).
