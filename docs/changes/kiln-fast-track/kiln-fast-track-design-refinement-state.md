# Design Refinement State — kiln-fast-track

Started: 2027-01-02   Current pass: 3   Status: In progress
Branch: feature/kiln-fast-track
Existing code posture: Preserve (source: TD)
PRD words: at start 5322 · growth baseline 5322, blob fcba4c296b2ce2b5facbb49b1ebbfe66df7f51e9
Last updated: 2027-01-02 06:37 UTC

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
| 1 | 17 | 12 | 9 | 3 | 5 | 0 | 0 |
| 2 | 5 | 10 | 10 | 0 | 0 | 0 | 0 |
| 3 | 2 | 5 | 5 | 0 | 0 | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | Hand-run Fast PRD picked up in Kiln after gap-finding by-hand delivery audit + closed completion phases: credit as satisfied or run fresh audit? | Business | HIGH | 65 → 95 | Resolved | PRD AC-HOME-02, TD §Fast Audit Counting |
| Q2 | 1 | In `handRunAudits` for capped Fast delivery audit, how are completion phases identified and `refactor-pass` / cancelled / zero completion phases handled? | Technical | HIGH | 65 → 99 | Resolved | TD §Fast Audit Counting, §Data Models |
| Q3 | 1 | When a Full run is paused at `early_review` and the person switches to Fast, does Kiln stay paused until Continue or leave `early_review` immediately? | Business | HIGH | 70 → 85 | Assumption | SWITCH-002, PRD AC-TRACK-05/AC-LIVE-01/AC-FAST-02, TD §Settings/§Switching |
| Q4 | 1 | When Fast pauses in `phase = "final_review"` with `finalReviewSkipped: true` on a build start hold, how do review UI, home state, `noPhasePlan`, `neededFor`, and `kiln feedback` behave? | Technical | HIGH | 80 → 99 | Resolved | TD §Fast Requirements Execution, §Home Screen, §Interfaces, §Data Models |
| Q5 | 1 | What `stage.key` does a Fast `replace` stage use, and how does `advanceCursor` remap backward when a Fast run moves to Full and puts an earlier skipped Full stage next? | Technical | HIGH | 80 → 99 | Resolved | TD §Fast Requirements Execution, §Switching Tracks, §Plan/§Models, §Data Models |
| Q6 | 1 | For Home screen Fast routing (`AC-HOME-01`), how does Fast plan projection preserve `buildTrack`'s `design_ready` bar boundaries and what index space/fallback govern `fast.routes`? | Technical | HIGH | 80 → 99 | Resolved | TD §Learning Both Tracks, §Home Screen |
| Q7 | 1 | How should `PlanFailure` track bindings version so `bindingsSettled()` clears stale v2 failures once without looping on v3 failures, and should `engine.ts` share `home-plan.ts`'s upgrade-in-place logic? | Technical | HIGH | 85 → 99 | Resolved | TD §Learning Both Tracks, §Data Models |
| Q8 | 1 | When switching Fast→Full mid-run after a Fast session already wrote `**Track:** Fast` into the PRD, should the next Full session's `Track:` prompt line instruct it to update the PRD's Track line back to Full? | Technical | HIGH | 85 → 99 | Resolved | TD §Passing Track to Requirements Sessions |
| Q9 | 1 | On a Kiln-run Fast PRD with raised `deliveryLimit > 1` and `testLimit >= 1`, if `test_audit` changes implementation code, should Kiln run another `delivery_audit` up to `deliveryLimit` or finish without one? | Business | MEDIUM | 75 → 85 | Assumption | AUDITS-001, PRD AC-FAST-03, TD §Fast Requirements Execution |
| Q10 | 1 | On Home screen, when installed Enso Method lacks Fast (`fastSupported === false`) but repo has a hand-run Fast PRD, should requirements progress evaluate on Full or report `unknown`? | Business | MEDIUM | 75 → 80 | Assumption | HOME-001, PRD AC-METHOD-04/AC-HOME-01/AC-HOME-02, TD §Home Screen |
| Q11 | 1 | When a PRD opens on Fast while v3 plan read is still in progress (`fastSupported === null`), should Start wait until Fast support is confirmed or allow starting immediately? | Technical | MEDIUM | 75 → 99 | Resolved | PRD AC-METHOD-04, TD §Learning Both Tracks, §Start Card, §Interfaces |
| Q12 | 1 | How should `auditLoopsByTrack`, Track-line `extraAudits`, `ownSettings`, `followAgain()`, and Go back to my defaults interact before Start so remembered per-track edits aren't overwritten? | Technical | MEDIUM | 75 → 99 | Resolved | TD §Settings Tab, §Switching Tracks, §Interfaces, §Data Models |
| Q13 | 1 | If a person switches Full→Fast late in requirements after Full-only stages already completed, do those completed rows stay `Done` or flip to `Skipped` / `Not on Fast`? | Business | MEDIUM | 80 → 96 | Resolved | PRD AC-CARD-02/AC-PLAN-01/AC-PLAN-02, TD §Plan/§Models/§Start Card |
| Q14 | 1 | How should `kiln settings` read mode and offline `kiln status` determine `fast_supported` and `track_can_change`? | Technical | MEDIUM | 85 → 99 | Resolved | TD §Interfaces (HTTP & Command Line) |
| Q15 | 1 | Should `refining_design` on Fast also be excluded from `namedProviders()`, `changedHere` diffs, `keepRowsOver()`, and refused in offline `kiln model-defaults --prd`? | Technical | MEDIUM | 85 → 100 | Resolved | TD §Models Tab, §Interfaces |
| Q16 | 1 | How should `prdTrack` and `settings.track` be refreshed across not-started reopens, Check again, `kiln reset`, and `activateExecution`? | Technical | MEDIUM | 85 → 99 | Resolved | TD §Initial Track and Audit Limits, §Data Models |
| Q17 | 1 | Starting from finished Fast documents with a `version: 2` cached plan: fall back to single `Requirements` (`Done before Kiln`) row rather than listing all 9 Full stages? | Technical | LOW | 90 → 99 | Resolved | TD §Plan Tab |
| Q18 | 2 | When switching Full→Fast between stages (especially via Go back to Fast after auto-move rewound `state.cursor`), how should `state.cursor` advance so completed Fast `replace`/optional stages aren't re-targeted? | Technical | HIGH | 80 → 98 | Resolved | TD §Switching Tracks, §Data Models |
| Q19 | 2 | While final-review feedback is being worked in or refreshed (`state.phase === "stages"` with `atReview()?.kind === "final"`), should Track, Fast `final_review`, and `go_back_to_fast` stay fixed until feedback sends the PRD back? | Technical | HIGH | 85 → 100 | Resolved | TD §Switching Tracks, §Settings Tab, §Interfaces |
| Q20 | 2 | How should `settingsInstructionRefusal` / `applySettings` and durable journal recovery (`settledByRecord`) handle `track`, `final_review`, and `track_notice_action` (including combined flags)? | Technical | MEDIUM | 85 → 99 | Resolved | TD §Interfaces (HTTP, Command Line, Control Journal) |
| Q21 | 2 | On Home for a finished Fast run with `addedSinceRun === true` where `begun.settings.auditLoops.testLimit > 0` while the PRD Track line omits test audit, what should Home show for Test audit? | Technical | MEDIUM | 85 → 100 | Resolved | TD §Home Screen, §Data Models |
| Q22 | 2 | When a PRD is on Fast, how should `checkStageModelChange` (`POST /api/model` and `kiln model --stage`) handle targeting a skipped stage row? | Technical | LOW | 90 → 100 | Resolved | TD §Interfaces (HTTP & Command Line) |
| Q23 | 2 | How to distinguish "design refinement actually ran before Kiln" from "PRD drafted before Kiln on Fast" (`designBefore`) and snapshot mid-requirements completed/running `refining_design` on Full→Fast switch? | Technical | HIGH | 65 → 100 | Resolved | TD §Models Tab, §Data Models |
| Q24 | 2 | What should `trackRefusal("fast")` return when `fastSupport === "billing"` on a started Full run switching to Fast (and confirm pre-Start behavior)? | Technical | MEDIUM | 80 → 98 | Resolved | TD §Learning Both Tracks, §Switching Tracks, §Interfaces |
| Q25 | 2 | When a requirements session writes or updates `prdTrack.extraAudits` after Start, should Kiln seed `auditLoopsByTrack.fast` and sync unedited `settings.auditLoops`, or apply `extraAudits` seeding only pre-Start? | Technical | MEDIUM | 80 → 98 | Resolved | TD §Switching Tracks, §Settings Tab, §Data Models |
| Q26 | 3 | How should `requirementsStanding()` and `settingRows()` distinguish "early/final review actually ran / is active" from "skipped on Fast" (including finished Fast documents and `stops_again`)? | Technical | HIGH | 80 → 99 | Resolved | TD §Settings Tab, §Models Tab |
| Q27 | 3 | On a hand-begun Fast PRD still in requirements, how should `passedRequirementRows()`, `placeUnreported()`, and `adoptPlan()`'s `!state.planFingerprint` branch build `requirementsBefore` and stage keys without marking Fast-skipped slots `Done before Kiln`? | Technical | HIGH | 80 → 99 | Resolved | TD §Stage Keys, §Settings Tab, §Plan Tab |
| Q28 | 3 | Should between-stages Fast→Full switches (and pre-design auto-moves) strip Fast's `prd_refined` from `state.standing.milestones` and `state.reachedByKiln` so `prdRefined()` and `reviewDue()` wait for Full's `autonomous-prd-refinement`? | Technical | HIGH | 85 → 85 | Pending | — |

## Question notes

### Q28
Proposed answer: Yes — whenever a Fast→Full switch (between stages, mid-session, or method auto-move) leaves `!hasRequirementsDesign()` and no Full stage has reached `prd_refined`, strip `prd_refined` from `state.standing.milestones` and `state.reachedByKiln` so `prdRefined(record)`, `waitAtEarlyReviewSetting()`, `reviewDue()`, and `plannedRows()` do not treat early review as already due before Full runs `autonomous-prd-refinement`. Evidence: `src/engine/setting-moments.ts:43`, `src/engine/engine.ts:14021,14541,22137`, `src/requirements/rows.ts:213` (flagged by Pass 3 conformance). Checked: Pass 3 conformance.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2027-01-02 · 37 earlier criteria changed (19 already linked, 18 newly found) · 11 Replaces lines written/refined · 1 raised as question (Q1)
Changed after pass 1: AC-TRACK-05, AC-LIVE-01, AC-HOME-02, AC-FAST-02, AC-FAST-03, AC-METHOD-04, AC-HOME-01, AC-CARD-02, AC-PLAN-01, AC-PLAN-02
Completion: pending

## Register re-sort
Pass 1: 2027-01-02 · 3 open entries · 1 moved to design (UI-001) · 0 written up · 1 settled by lookup (SWITCH-001) · 0 moved to technical · 0 raised as Technical questions · 1 stay business (DEFAULTS-001)

## Noticed, out of scope
- TD §"Fast Requirements Execution and Build Start" lists `"unreadable settings"` among `final_review` build start holds, but `settings-defaults.json` only holds Start while `startedAt === undefined` (`src/engine/settings-tab.ts:76,104`).
- `src/home/audits.ts:62` labels any `0` audit limit on a started run with `TURNED_OFF` ("Turned off in this PRD's settings."); on a started Fast run with default `testLimit: 0`, that tip could read `"Skipped on Fast."` instead (cosmetic).
- `src/terminal-output.ts:206` (`formatDocumentsFound`) hardcodes `["PRD", "technical design"]` instead of conditioning `"technical design"` on `found.designFile` (minor terminal startup polish for finished Fast documents without a technical design).
- `src/engine/engine.ts:14592,14595` (`driveRequirements` auto-start hold wording) uses `"Your feedback is in..."` / `feedbackWaits()` in the existing `afterFinalFeedback === "build"` branch; Fast's `finalReviewSkipped` auto-start path needs non-feedback hold wording while still setting `finalBuildNeeds = true` when repositories need an answer.
- `src/engine/engine.ts:7244,15027` (`stage.reviewPage` / `afterRequirements`) sets `reviewPage = "missing"` whenever `stopAt` is truthy; on Fast with Carry on without me, `reviewDue` / `afterRequirements` should say Kiln starts the build next rather than saying the review page is missing.
- `view/src/components/RunHeader.svelte`: keep `Track` in the page header during `early_review` and `final_review` (started runs rendered via `StartPage.svelte`) as well as `RunPage.svelte`, suppressed only on pre-start source/requirements-begun and `SessionPage`.
- `src/engine/engine.ts:13853` (`leaveRequirementsReview(true)`): clear/skip `state.refreshAsked = true` on Fast Recheck at `early_review` so a stale `refreshAsked` flag doesn't revive an early-review refresh if switched back to Full later.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Commit Pass 3 checkpoint, then resolve Q28 and run Phase 7 Completion (conflict check re-run + final verification).
