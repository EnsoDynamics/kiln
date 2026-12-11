# Design Refinement State — kiln-pick-up-work-built-by-hand

Started: 2026-12-11   Current pass: 2   Status: In progress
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
| Q13 | 1 | Where exactly does Start record counted audits so a crash can't lose them? Proposed: inside finishSetup, in the save that sets setupCompletedAt; failed capture fails setup. (engine.ts:12003-12038, 3809, 6936) | Technical | HIGH | 88 → 95 | Answered, not folded | |
| Q14 | 1 | Do counted audits owe development-delivery evidence? Proposed: skip them in ownerDeliveryCheck routing and acceptAuditDocuments, as phases closed before the run (AC-DEV-03). (engine.ts:8671-8678; development-delivery.ts:760-779) | Technical | HIGH | 90 → 90 | Deferred | |
| Q15 | 1 | Which record is the Continue snapshot captured against? Proposed: a provisional record built from the acceptance; delivery then test, round 1, usual report path, no file. (snapshots.ts captureSnapshot; engine.ts:8806-8832) | Technical | MEDIUM | 88 → 96 | Answered, not folded | |
| Q16 | 1 | Adopted folders when a worktree isn't <folder>/<repo> or only some repos have one. Proposed: adopted keep their path; new entries beside them get checkWorktreePath only; whole-folder check only when nothing adopted. (engine.ts:3741-3764, 12130-12150; continuation-setup.ts:43) | Technical | MEDIUM | 88 → 95 | Answered, not folded | |
| Q17 | 1 | Which tip is used when origin moved or dropped the branch since the last fetch? Proposed: after selection the preview's tip everywhere; absent in the PRD's repo makes the choice unavailable. (start-from.ts:46, 107-120) | Technical | MEDIUM | 85 → 92 | Answered, not folded | |
| Q18 | 1 | Prerequisite status of a closed_on_branch phase; does the earlier-delivery check run with no phase left? Proposed: ready, evidence <branch>@<tip>; carried check for every branch offer; a repo without the branch checked at its base. (continuation-readiness.ts) | Technical | MEDIUM | 90 → 90 | Deferred | |
| Q19 | 1 | Uncommitted edit to a linked document outside the PRD folder blocks activation (digest reads worktree files). Proposed: compare the plan read from Git at runStartCommit. (engine.ts:5706-5708; plan-reconciliation.ts:296) | Technical | MEDIUM | 90 → 90 | Resolved | TD §Continue on a Branch |
| Q20 | 1 | Start from changed while a check runs. Proposed: save the choice, wait for that reading, check again; refuse while preparing. (engine.ts:6380, 5793-5805) | Technical | MEDIUM | 90 → 90 | Deferred | |
| Q21 | 1 | Which checkouts does the other-repositories audit check read; alsoRepositories undefined. Proposed: pass repository names; move checkoutBeside and the shared-branch lookup into handRunStanding. (home/scan.ts:826-833, 1171, 197) | Technical | MEDIUM | 90 → 90 | Deferred | |
| Q22 | 1 | PR text and the finished page's Closing audits line for a counted audit (loop count 0 reads as never ran). Proposed: "Delivery audit: run by hand" in both. (audit-names.ts:105; AC-HAND-02) | Business | LOW | 75 → 95 | Answered, not folded | |
| Q23 | 1 | A phase the run completed whose document has no Closed line (waived, or line removed): home names it next, Continue treats it as finished; should completed leaves count as closed in both, including the design's 'every eligible leaf is Closed' test? (found by Q6; completed-plan-accounting.ts carried_completed; AC-BACK-01) | Technical | MEDIUM | 75 → 93 | Answered, not folded | |
| Q24 | 2 | A finished run's own branch gains only non-phase commits after its merge (such as an audit record) while another branch holds later work: the home reads the run's branch (scan.ts:752-755), the page selects the other; AC-PICKUP-06's table has no row, and the Later work paragraph and RULE-001 imply the home reads the base. Should the home skip that branch? (pass 1 conformance) | Technical | MEDIUM | 70 → 70 | Pending | |

## Question notes

### Q16
Replace the first two sentences after "`prepareWorkspaces` runs…": "**Folders match Start's.** One repository: its adopted worktree stays where it is, unchecked. Several: existing worktrees must each be `<W>/<repository>` in one folder W; otherwise the branch is unavailable, naming the folders. W is then the workspace folder, and neither the empty-folder nor the placement check runs on it. Each repository without a worktree gets `<W>/<repository>`, after `checkWorktreePath` alone. The plan check runs this, so an occupied path makes Continue unavailable, naming it, before anything is accepted. With nothing adopted, today's whole-folder checks run at setup, whether entries are cut new or only lack a worktree."
Likely collision: the finished run's old worktree still holds <W>/<repo>: the reason says to check the branch out there or move the folder.
Evidence: start-from.ts:396-403; engine.ts:3742-3747,3759,12139-12149; continuation-setup.ts:47,50-54; AC-FROM-05.

### Q17
"**When origin has moved.** Documents found and the finished page ask origin before calling `lineCopy`. They leave out remote-tracking branches origin no longer has, and add the base tip just read to the shared tips. That is what the home reads after its next fetch. A branch gone from origin with no local copy is therefore never offered or selected; one with a local copy is read there, and Kiln's push restores it on origin.
After selection, the preview's tip is the only one used: plan, later-work test, audits, acceptance, and each other repository's audit check. An origin-only branch that moved is fetched and read at its new tip; if it no longer holds later work, it leaves the finished page's list and the default is worked out again. A local copy behind or diverged stays listed, unavailable with Run Restart's reason. A branch that goes after the page was drawn pauses the press. If origin can't be read, nothing is left out, and Start or Continue stays unavailable with that reason.
Home and run can differ only by what origin gained since the home's last fetch."
Correct: remoteBase fetches the base commit by SHA and updates no tracking ref, so "calls lineCopy after the base fetch" needs the base tip passed in (completed-plan-sources.ts:11-18). unchangedElsewhere also reads stale refs (audits.ts:211-212): fold with Q21.
Evidence: start-from.ts:46-60,107-120,143-152,483; branches.ts:54-63; home/fetch.ts:55; engine.ts:12188-12206.

### Q23
Out of scope as behaviour. Keep the "every eligible leaf is Closed" test.
PRD, append to AC-HAND-03: "Nor does a line naming a phase the finished run completed whose document has no Closed line: Continue never rebuilds it (AC-BACK-01), and the line moves on once the document is closed."
Design, §Agreement with the home: "Such a phase leaves the audits uncounted, so Kiln runs them."
Evidence: audits.ts:165; waivers.ts:251-266; completed-plan-accounting.ts:101-106; AC-DONE-02; Home Status design line 117.

### Q13
Replaces the Start sentences in the snapshot row: "On Start, `finishSetup` counts the audits after every repository is set up. It reads each worktree's HEAD once. `handRunStanding` and the snapshots both use those commits, and nothing counts unless every eligible leaf is Closed there. Every snapshot is stored before the record changes. One save then adds the activities, their `doneAt` facts and `setupCompletedAt`. It sets neither `nextActivityKey` nor a loop.
An interruption before that save repeats the step; after it, the step never runs again. Unreferenced snapshot files are harmless. The due mark is saved earlier, with Start, but no preflight launches until `finishSetup` succeeds. Counted rows therefore precede Preflight.
If Kiln is stopping, the record is kept. Any other failure clears Start as a failed setup does, but undoes no repository. Existing-branch entries are previewed again; a new branch already set up is reused. Runs starting from requirements skip this step."
Evidence: engine.ts:3793,3800-3815,6935-6943,12006-12038,12182-12190,12201; storage.ts:54-60.

### Q15
"Capture runs after the last workspace check and before the acceptance is written `active`. It uses a provisional record: the finished record with the acceptance's `newExecutionId`, settings and repositories, and empty phases, activities and audit state. It reads each repository at `runStartCommit`, or `baseCommit` where the branch was cut new.
Delivery then test are allocated there, sequences 1 and 2, each round 1, continuation 1. `activateExecution` writes them, their history and `doneAt` facts in its one save. A crash before that save leaves the record's row `preparing`, so preparation repeats with new activity ids. A failure blocks the acceptance.
`reportPath` takes its usual form, though no file exists. `submitAudit` refuses a report for a counted audit, as for a waived one." (Today it tests accepted and waived results directly: add to the direct readers.)
Evidence: admission.ts:120-139,195-198; snapshots.ts:103-176,238; engine.ts:1733,1764,5684-5688,5734-5741,5761.

### Q22
Wording: PR text, finished page, finished kiln status: "Delivery audit: run by hand." With later loops: "run by hand, then 1 loop (max 4)". kiln status during a run: "Audit loops: delivery run by hand · test 1 (max 4)"; later loops "run by hand, then 1 (max 4)". Status JSON: `used` unchanged, add `byHand: true`. Audit's detail page: replace "See the saved session output…" with the row's run-by-hand line. auditDoneCheck: "Counted from work done by hand: “<subject>” (<short sha>)." No path. Limit 0 still reads "skipped (max 0)". No change to terminal events, notifications, position line, For you, audit prompts.
PRD, AC-HAND-02: "The pull request's description, the finished page and `kiln status` say it was run by hand where they give its loops." Replaces in part: AC-LEFT-01, AC-LEFT-02 (kiln-deliver-when-audit-loops-run-out) and AC-MAX-01 (kiln-planned-test-fix-batches).
Evidence: audit-names.ts:102-111; audit-loops.ts:102-107; for-you.ts:79; ClosingAudits.svelte:16-17; delivered-facts.ts:114; loop-view.ts:79; projection.ts:455; PhaseDetail.svelte:148; engine.ts:8885.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2026-12-11 · 7 Replaces lines written (AC-AUDIT-01/AC-TEST-01, AC-CONTINUE-01, AC-OFFER-03, AC-PATH-09, AC-FIND-03, AC-NEUTRAL-07, AC-NEUTRAL-02) · 2 existing lines fixed (AC-FROM-01 removed, AC-BEGIN-08 reworded) · 2 raised as questions (Q4, Q5); a third merged into Q1
Changed after pass 1 (recheck at completion): AC-PICKUP-01, AC-PICKUP-06 (new AC-DONE-02 Replaces line), AC-HAND-01, AC-HAND-02, AC-HAND-03, "Later work" definition (AC-PICKUP-06, 07)

## Register re-sort
Not applicable: no assumptions document before this run.

## Noticed, out of scope
- Development installs: unreleased builds saved Documents found's `start` automatically (kiln-command.ts:346, 361); those never-started records keep it as if chosen. Change Start from once by hand; no migration.
- `kiln run --branch` is ignored when the checkout already holds the phase documents (src/start-checks.ts:189); behaves as today, stated in the design.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Pass 2: a writer folds Q13, Q15, Q16, Q17, Q22, Q23 (Question notes) and Q14, Q18, Q20, Q21 (proposed answers in the table, 90%). Q24 investigating. Then pass 2 discovery, conformance, checkpoint.
