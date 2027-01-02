# Design Refinement State — kiln-fast-track

Started: 2027-01-02   Current pass: 1   Status: In progress
Branch: feature/kiln-fast-track
Existing code posture: Preserve (source: TD)
PRD words: at start 5322 · growth baseline 5322, blob fcba4c296b2ce2b5facbb49b1ebbfe66df7f51e9
Last updated: 2027-01-02 05:46 UTC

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
| Q13 | 1 | If a person switches Full→Fast late in requirements after Full-only stages already completed, do those completed rows stay `Done` or flip to `Skipped` / `Not on Fast`? | Business | MEDIUM | 80 → 80 | Deferred | — |
| Q14 | 1 | How should `kiln settings` read mode and offline `kiln status` determine `fast_supported` and `track_can_change`? | Technical | MEDIUM | 85 → 85 | Deferred | — |
| Q15 | 1 | Should `refining_design` on Fast also be excluded from `namedProviders()`, `changedHere` diffs, `keepRowsOver()`, and refused in offline `kiln model-defaults --prd`? | Technical | MEDIUM | 85 → 85 | Deferred | — |
| Q16 | 1 | How should `prdTrack` and `settings.track` be refreshed across not-started reopens, Check again, `kiln reset`, and `activateExecution`? | Technical | MEDIUM | 85 → 85 | Deferred | — |
| Q17 | 1 | Starting from finished Fast documents with a `version: 2` cached plan: fall back to single `Requirements` (`Done before Kiln`) row rather than listing all 9 Full stages? | Technical | LOW | 90 → 90 | Deferred | — |

## Question notes

### Q13
Proposed answer: Keep already-completed stages as `Done` on Plan tab, keep `early_review` in Settings as `"Done"` / `"Carried on without you"` once passed, keep `refining_design` on Models tab as `"Done"` if it already ran, and omit already-completed stages from Start card / banner's **Skipped** summary. Evidence: AC-TRACK-05, AC-FAST-02, AC-PLAN-01, AC-PLAN-02, TD §Settings/Models. Checked: Pass 1 discovery.

### Q14
Proposed answer: When a live controller advertising `"fast_track"` is reachable, have `kiln settings` read mode read track metadata from it; offline fall back to `requirements-plan.json` via `record.requirements?.planFingerprint` and cached `inspection-view.json`, reporting `fast_supported: null` when unknown. Evidence: `src/control/client.ts:394,403`. Checked: Pass 1 discovery.

### Q15
Proposed answer: Exclude `notOnTrack` rows from `shownKeys`, `differentModels`, `namedProviders`, `rowsChangedByFollowing`, `saveAsDefaults`, and `keepRowsOver`, and mark fixed with `"Not on Fast"` in `recordedFixedRows` so offline `kiln model-defaults --prd` refuses with `setting_fixed`. Evidence: `src/models/model-differences.ts:47,86`, `src/engine/models-tab.ts:182`, `src/control/model-defaults-command.ts:261`. Checked: Pass 1 discovery.

### Q16
Proposed answer: Add `ownTrack?: true` on `PrdRecord` (set on explicit user track choice before Start; cleared on reset); re-read `prdTrack` on not-started opens, Check again, and Start-from branch switch; carry over `prdTrack` in `activateExecution`. Evidence: `src/kiln-command.ts:582,595`, `src/engine/reset.ts:59`, `src/engine/engine.ts:10270`. Checked: Pass 1 discovery.

### Q17
Proposed answer: In `readFinishedRequirementsPlan` / `finishedRequirementRows`, expand per-stage `Done before Kiln` rows on a finished Fast PRD only when cached plan has `bindings.version === 3 && bindings.tracks.fastSupported`; otherwise fall back to single `Requirements` (`Done before Kiln`) row. Include stakeholder review row if committed review file exists. Evidence: `src/engine/engine.ts:4175-4187`, `src/engine/run-facts.ts:161`. Checked: Pass 1 discovery.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2027-01-02 · 37 earlier criteria changed (19 already linked, 18 newly found) · 11 Replaces lines written/refined · 1 raised as question (Q1)
Changed after pass 1: AC-TRACK-05, AC-LIVE-01, AC-HOME-02, AC-FAST-02, AC-FAST-03, AC-METHOD-04, AC-HOME-01
Completion: pending

## Register re-sort
Pass 1: 2027-01-02 · 3 open entries · 1 moved to design (UI-001) · 0 written up · 1 settled by lookup (SWITCH-001) · 0 moved to technical · 0 raised as Technical questions · 1 stay business (DEFAULTS-001)

## Noticed, out of scope
- TD §"Fast Requirements Execution and Build Start" lists `"unreadable settings"` among `final_review` build start holds, but `settings-defaults.json` only holds Start while `startedAt === undefined` (`src/engine/settings-tab.ts:76,104`).
- `src/home/audits.ts:62` labels any `0` audit limit on a started run with `TURNED_OFF` ("Turned off in this PRD's settings."); on a started Fast run with default `testLimit: 0`, that tip could read `"Skipped on Fast."` instead (cosmetic).

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Start Pass 2 discovery (`implementation-readiness-check`), carrying Q13–Q17 deferred from Pass 1.
