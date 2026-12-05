# Design Refinement State — Kiln Optional Implementation Steps

Started: 2026-12-05   Current pass: 3   Status: In progress
Branch: develop (shared checkout, documents only; do not push)
Existing code posture: Preserve (source: TD)
PRD words: at start 3818 · growth baseline 3818, blob 69d5c942ca84e7e8e68fe90b2d5411998c0a7c9b
Last updated: 2026-12-05

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md |
| Technical Design | docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-technical-design.md |
| Assumptions | docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-assumptions.md |
| Supporting | docs/changes/kiln-optional-implementation-steps/mockups/ (six HTML screens); Kiln Accounts and Usage PRD and design (designed, not built) |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 6 | 5 | 5 | 0 | 0 | 0 | 0 |
| 2 | 3 | 4 (incl. Q6) | 4 | 0 | 0 | 0 | 0 |
| 3 | 2 (+1 from conformance) | 3 | 3 | 0 | 0 | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | In a phase asked to skip a step, does opening that step's skill set `lastSkill` (card's "Seen in the session", status activity, Needs you)? | Technical (follows AC-SHOW-05) | MEDIUM | 55 → 90 | Resolved | TD §Seeing a Step Run Anyway; decision row; Changes to Earlier Designs |
| Q2 | 1 | Codex: time given to a ran-anyway step found only in history read after the turn | Technical | LOW | 60 → 90 | Resolved | TD §Seeing a Step Run Anyway, The sign's time on Codex |
| Q3 | 1 | Refactor pass off: keep the prompt's refactor authorization line; where the skip sentence goes | Technical | LOW | 75 → 90 | Resolved | TD §The Request, Where it sits / Where it goes |
| Q4 | 1 | Where the phase's `steps` is written given `recordStartCommits` precedes billing/stop checks | Technical | MEDIUM | 85 → 95 | Resolved | TD decision row; §Data Models |
| Q6 | 1 | `underWay` misses a phase launched before this change and relaunched after the upgrade (no request on record): count it, or accept the line hidden in that one-time case? (from conformance) | Technical | LOW | 70 → 90 | Resolved | TD §Data Models, §The Setting |
| Q7 | 2 | One "Kiln has started this phase" predicate (`steps` present or a session) for row `when`, `underWay` and the PR's "of N" | Technical | MEDIUM | 80 → 90 | Resolved | TD §Data Models, plan row, pull request |
| Q8 | 2 | Step line before the request is fixed (phase on the card, launch checks pending): steps off in settings show skipped | Technical | LOW | 75 → 90 | Resolved | TD §Showing a Skipped Step |
| Q9 | 2 | `kiln settings --deliverable-review off` help with the question's two variants | Technical | LOW | 90 | Resolved | TD §Command line |
| Q10 | 3 | Continuation plan: does a phase finished in an earlier execution say what it skipped? | Technical | MEDIUM | 60 → 90 | Resolved | TD §Showing a Skipped Step, The plan row |
| Q11 | 3 | Pending-feedback amendment inside a phase runs deliverable-review's reviewer, firing the sign (new evidence vs STEPS-004) | Technical | MEDIUM | 65 → 90 | Resolved by decision | TD §Where the sign fails; STEPS-004 |
| Q12 | 3 | Documents found after Folder missing: closed leaves finished in an earlier execution name their skips before Start? (from conformance) | Technical | LOW | 70 → 95 | Resolved | TD §Showing a Skipped Step, The plan row |
| Q5 | 1 | Documents found: do closed rows and split parents say "Will skip"? | Technical | LOW | 85 → 90 | Resolved | TD §Showing a Skipped Step, The plan row |

## Question notes

### Q12
Verified: `documentsModel` (snapshot.ts ~2268, origin/develop) already reads `earlierExecutionModel` for a closed leaf with no phase in this execution's record; rows follow the same read.

### Q10
Verified: `earlierExecutionModel` (engine.ts:2156-2189, origin/develop) reads each retained execution's archived record (`readExecution`), matching launched keys to plan phases via `judgedPhase`; later execution wins. Answer: a finished row from an earlier execution reads that archived phase's `steps` by the same read; latest execution that started it wins; an archived record without `steps` or an unreadable one names nothing; pull request count stays this execution's.

### Q11
Verified: implement-from-requirements SKILL.md:139 applies `{name}-pending-feedback-changes.md` via assumptions-document-feedback first, whose Step 5a (SKILL.md ~372-378) runs deliverable-review with its reviewer subagent on the amended PRD. Decision: accept the over-report (rare: a feedback round mid-build); telling them apart would need Kiln to know the method's file names, breaking "Kiln holds no list of what the method's skills do". Record in TD §Where the sign fails and STEPS-004 evidence; live proof fixture need not include it.

### Q4
Answer: write `steps` in `recordStartCommits` only while absent AND the phase has no session (guard keeps pre-change phases "asked nothing" on relaunch, launchAtStop 8552); after route/decision/agent checks (launchReadiness/ensureDecision run first: engine.ts 6950, 6844-6847, 9001), before billing (9241-9256). Billing hold / Kiln stopping keep the request; relaunch reuses it. Save regardless of start-commit `changed` flag (9721); only for implementation phase keys (activity-keys.ts:36). Split: facts keyed by launched leaf (factsKeyOf 2678). Preparation turn fixes it. Replacement decision row and Data Models wording in the investigator's report (folding).

### Q2
Proposed answer (fold into TD §Seeing a Step Run Anyway): "On Codex, the sign's time is the time Codex recorded on the child's command (`startedAtMs`), else the start of the child's turn, else the time Kiln read the history. If the sign first arrives live, its arrival time stands. Either way the step can show late, but its start time is when the reviewer read the skill, so it falls after Build and in plan order with the other steps." Build note: `CodexOutputReader.read` takes one `at` per turn; the history loops must time per item; child-command path is new (codex-output.ts:49 skips child commands). Evidence: src/models/history-start.ts:46-69 (codexHistoryStart already orders item → turn → read time); engine.ts:9617-9624; codex-recovery-output.ts:31-35; codex-session.ts:262-282; snapshot.ts:1188; control/activity.ts:31 (origin/develop); Codex app-server ThreadItem.startedAtMs.

### Q3
Placement settled (before "Nobody is watching", inserted in `phaseSessionPrompt` before `authorizedPhase`; resume after carry-on paragraph). Investigator put overall confidence at 85% only because the live proof doesn't cover a phase that starts with preparation, whose turn opens "continue … for the remaining implementation, reviews, test hardening"; method's "Steps the User Can Skip" (SKILL.md:107-109) accepts a skip anywhere in the starting prompt, so the line stays. Evidence: prompts/phase-session.txt:7,9; preparation-implementation.txt:1; src/session/prompts.ts:105-115,183-189,294-316,400-405 (origin/develop).

Pass 1 conformance: 9 fixes (design pointer/contradiction fixes, code-narration trims, STEPS-005 technical detail moved to TD Open Questions 2, register edit narratives removed, PRD Changes header). No criteria changed.

Pass 2 conformance: 3 fixes in TD (step-line rule keyed to the started definition; Progress list wording; reviewer-tag narration trimmed). No criteria changed.

Pass 3 / final conformance: 6 fixes (Overview STEPS-004 wording, sign exception pointer, plan-row clause merge, started definition for earlier executions, AC-SHOW-05 narrowed, STEPS-004 wording).

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2026-12-05 · 10 earlier criteria changed but unnamed (AUDIT-01, TEST-01, PICK-02, WATCH-04 start rule, Codex VIEW-03 start rule, LOOK-01, multi-repo SHOW-01, STOP-06, Codex RECOVER-02, LEFT-01) · 6 Replaces lines written (A–F), Changes header extended · 0 raised as questions. Optional G (completion audits AC-LOOP-02) not written: it holds as worded. Existing 11 lines all correct.
Changed after pass 1: AC-PASS-03 (fresh-session prompt sentence, from the conflict-check fold); AC-SHOW-05 (narrowed: a deliverable review checking a PRD amended by stakeholder feedback mid-phase shows as run anyway, final conformance)

## Register re-sort
Pass 1: 2026-12-05 · 3 open entries · 0 moved to design · 1 written up (STEPS-003) · 0 settled by lookup · 0 moved to technical · 0 raised as Technical questions · 1 stays business (STEPS-005, above the line); STEPS-004 stays technical, confidence lowered 90 → 85 (negative half unobserved). Folded (register: STEPS-003 to Validated, project-team section removed, STEPS-004 at 85%; TD Open Question 2 now STEPS-005 only).

## Noticed, out of scope
- Pre-existing: in a phase running every step, opening `deliverable-review` during Build for mockup guidance starts the Deliverable review step early (Claude Code and a Codex parent read).
- Pre-existing: steps recovered from Codex history are stamped with the turn's start time.
- Pre-existing: Codex history loops stamp every item with its turn's start, not the item's own time (all saved Codex output lines).
- Pre-existing: a settings change on a finished run while a continuation is being prepared is lost (changeSettings doesn't refuse, engine.ts:4530).
- A long phase session that compacts on its own may lose the skip request (method/agent behaviour; the page shows a step run anyway on Claude Code and Codex).
- Local `develop` and origin/develop have diverged (14 local docs commits, 54 origin commits); code checked against origin/develop.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|
| No session has run the method asked to skip a step (STEPS-004 negative half) | — | Live proof planned in the design's Delivery section |

## Next action
Phase 7: commit pass 3; conflict re-check of AC-PASS-03, AC-SHOW-05; final verification.
