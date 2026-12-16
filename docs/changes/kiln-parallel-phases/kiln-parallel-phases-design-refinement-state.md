# Design Refinement State — kiln-parallel-phases

Started: 2026-12-16   Current pass: 2   Status: In progress
Branch: feature/kiln-parallel-phases
Existing code posture: Preserve (source: TD)
PRD words: at start 7020 · growth baseline 7020, blob 2d67482520b0ffcaff1f54d0a87a8cfcabeb4076 (reset by each growth check, and by a feedback amendment applied on a resume)
Last updated: 2026-12-16 (pass 1 checkpoint)

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md |
| Technical Design | docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md |
| Assumptions | docs/changes/kiln-parallel-phases/kiln-parallel-phases-assumptions.md |
| Supporting | docs/changes/kiln-parallel-phases/mockups/kiln-parallel-phases.html |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 8 (7 discovery + 1 conflict check; +8 design Open Questions) | 12 | 4 (Q5, Q8, Q9, Q11) | 3 (Q2, Q6, Q10) | 3 (Q3, Q7, Q12) | 0 | 2 (Q1, Q4 reframed → Q9, Q18) |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | TD OQ1: the run's Pause now when every phase finishes before its stop — becomes the Pause-after pause ended by Start; PRD should say so | Business | HIGH | ? → 90 | Dropped (reframed as Q9) | — |
| Q2 | 1 | TD OQ2: Resume now on an already-waiting phase during the run's pause ends the run's pause | Business | MEDIUM | ? → 70 | Assumption | STOP-002 (widened); PRD AC-STOP-03; TD §Pausing |
| Q3 | 1 | TD OQ3: a branch the session deleted — done check can't prove merge back; do real sessions leave the branch? | Technical (build choice) | MEDIUM | 55 → 85 | Deferred | — |
| Q4 | 1 | TD OQ4: a continuation's preparation treated as non-phase work that runs alone; no criterion names it | Technical | LOW | ? → 95/85 | Dropped (reframed as Q18) | — |
| Q5 | 1 | TD OQ5: Merge back step starts at the rebase, not at git fetch — late enough to matter? | Technical | LOW | ? → 90 | Resolved | TD §Phases in Progress (Merge back start) |
| Q6 | 1 | MODE-002 research (TD OQ6): can a Kiln-written build run in parallel from its first phase, or start one at a time until changed on the run's page? No Researched line | Business | LOW | 45 → 85 | Assumption | MODE-002 (flipped to offer); PRD AC-MODE-01; TD §The setting |
| Q7 | 1 | TD OQ7: a launch whose start is never seen holds the journal until its process ends — how long can that last; per-phase journal needed? | Technical (build choice) | HIGH | 40 → 85 | Deferred | — |
| Q8 | 1 | TD OQ8: can the first fast-forward come during a Start (Folder missing page)? | Technical | MEDIUM | 50 → 90 | Resolved | TD §Removal, §Integration Points, §Verification |
| Q9 | 1 | Reframed from Q1: a phase the run's Pause now holds always comes to rest paused however its session ends (Pause Now TD:44, engine recordDone) — so the 'every phase finished before the stop' row never fires; delete TD §Pausing row 3 and OQ1, fix TD:183 wording | Technical (fact) | HIGH | 90 → 90 | Resolved | TD §Pausing, The run |
| Q10 | 1 | Conflict check, unintended: home-next-step AC-NEXT-04 — with 2–3 phases running, should the home screen's working line still name a current step and the skill that follows, and for which phase, or just the count (AC-PAGE-03)? | Business | MEDIUM | ? → 85/70 | Assumption | PAGE-001; PRD AC-PAGE-03; TD §The Run's Page |
| Q11 | 1 | Discovery C1: how strict is the strict dependency reading about item format (em-dash descriptions, links, bullets, "4 and 5 (…)", **emphasis**)? Literal reading makes most real lists fall back to every earlier phase | Technical (build choice) | HIGH | 80 → 90 | Resolved | TD §The Schedule, What a phase waits for |
| Q12 | 1 | Discovery C2: when is the plan re-read from origin (not every pass), and what does an unreachable origin do — keep last plan, start nothing new, retry; never a broken-plan stop? | Technical (build choice) | HIGH | 70 → 85 | Deferred | — |
| Q13 | 1 | Discovery C3: a dependency naming a cancelled phase — counts as done; every-earlier fallback skips cancelled | Technical (build choice) | MEDIUM | 85 → 85 | Deferred | — |
| Q14 | 1 | Discovery C4: a second billing hold while one is pending (record.billing.hold single slot) — hold other lanes' automatic resumes, or per-phase holds? | Technical (build choice) | MEDIUM | 65 → 65 | Deferred | — |
| Q15 | 1 | Discovery C5: workspace location for a one-repo PRD with a custom Worktree path — use settings.workspaceFolder + -phase-<id>, else <worktree>-phase-<id> | Technical (build choice) | MEDIUM | 70 → 70 | Deferred | — |
| Q16 | 1 | Discovery C6: resolving the "folder or branch already exists" stop at workspace setup — remove if landed, else Needs you with Check again | Technical (build choice) | MEDIUM | 60 → 60 | Deferred | — |
| Q17 | 1 | Discovery C7: parallel prompt and the method's start-of-phase merge from the shared branch into the wt/ branch — say the branch is current, merge nothing else in | Technical (build choice) | MEDIUM | 55 → 55 | Deferred | — |
| Q18 | 1 | Reframed from Q4: a continuation's preparation is the first turn of a phase (notes open "First step: merge Phase N"), tied to the PRD's worktree — should such a phase run alone (a fourth run-alone reason in AC-ALONE-01 and AC-PAGE-04)? Gap the feature can't work without | Business | MEDIUM | 85 → 85 | Pending | — |

Status values: Pending · Investigating · Answered, not folded · Resolved · Assumption · Deferred (carried to next pass) · Blocked · Dropped (failed the scope gate on closer look; reason in notes). A Reframed question is replaced by a new row marked Pending with "reframed from Qn" in its notes.

## Question notes

### Q3
Remaining doubt for pass 2: does a session under One Branch for a Split PRD (engineering-principles:330 says it replaces naming/landing/cleanup) ever run the wt/ cleanup; is the 'Needs you' fail-safe acceptable versus AC-MERGE-03.
Proposed answer (85%, build choice): done check keeps requiring the phase's branch (tip ancestor of origin's feature tip, every repo); if the branch is gone, Merged back fails and the phase stops at Needs you, the page saying whether the Closed line is in origin's feature tip and that git's unforced delete implies the work was in the PRD's local feature branch. Prompt names the method's "Clean up at wrap-up" step (engineering-principles:350, `worktree remove` + `branch -d wt/<slug>`) and says Kiln does that step for this workspace after its check, so the session skips it; the method lets an orchestrator that assigns the branch set this (:361). Alternatives beaten: Closed line reachable as proof (one repo only, no tip to record, already its own row); recording tip at last push seen (seconds-wide window, pre-rebase tip never an ancestor, partial series understates scope); Kiln-owned ref (writes into repo what skills don't — principle 1). Evidence: engineering-principles/SKILL.md:330,338,343-350,361,366; TD :36,:39,:133,:139,:153,:155,:360; PRD AC-TREE-02 :105, AC-MERGE-01 :119, AC-MERGE-03 :125. No skill change warranted (principle 2). Checked: engineering-principles, implement-from-requirements, implementation-lifecycle, test-audit, delivery-audit. Remaining doubt: whether real sessions under One Branch for a Split PRD run the cleanup at all.

### Q7
Remaining doubt for pass 2: Cursor launch-start unmeasured (check Cursor launch code for any pre-start deadline); whether a ~35s busy refusal of the run's Pause now meets the PRD (any criterion on Pause now responsiveness?).
Proposed answer (85%: facts 95, build choice 80): keep the journal single-slot. Measured in ~/.local/state/kiln (489 runs): Claude Code start seen median 2s, max ~35s (81/405 at 25–40s, all with the same MCP servers connected — inferred MCP wait); Codex max 8.3s, turn request fails after 30s (src/session/codex-work-rpc.ts:27,90-95); only two runs never showed a start, both Codex, ended in <1s. No Cursor runs recorded. So another phase's launch makes a person's instruction or the run's Pause now refused as busy for at most ~half a minute; automatic instructions are taken up at the next scheduler pass; launches in sequence keep the journal busy ~that long each. No deadline on a Claude Code launch before start (src/session/claude-session.ts:214-262) — a hung pre-start launch holds the journal until its process ends or Kiln stops, same exposure as today, other sessions keep working. Alternative beaten: per-phase journal — needs a slot per phase replacing `applying`, `automaticDispatch`, engine's one pending dispatch (engine.ts:530), the any-pending-receipt-blocks rule (src/control/commands.ts:291-395), and `controlApplied` (src/state/records.ts:434; >20 writes in engine.ts; read at engine.ts:1028-1031 on restart) kept per phase plus one for the run. Evidence for launch settling: engine.ts:10452-10479, claude-session.ts:205-207. Script: scripts/exploration/launch-start-latency.py. Remaining doubt: no Cursor measurement; whether ~35s busy refusal of the run's Pause now is acceptable UX.

### Note: TD Open Questions now: 1=Q3 (deleted branch), 2=Q4/Q18 (continuation prep), 3=Q7 (journal launch).

### Q2 (business, 70%, Still theirs)
Best answer: yes — Resume now on any phase holding a place, however it came to rest (incl. one already waiting before the run's pause), ends the run's pause; other paused phases keep their own Resume. Evidence: TD §Phases in Progress (a wait's automatic resume doesn't run while the run is paused) so the waiting phase is at rest because of the run's pause too, indistinguishable to the person; STOP-002 part 2's reasoning ("the run doesn't wait on which card he presses last"); owner 2026-11-19 "pause it until I come back", "easily resume it later", "if there's a bunch of gotchas in it, then I will probably just be scared away from it". Against: AC-STOP-02 table says Resume acts on "That phase"; AC-STOP-03 and STOP-002 say "came to rest during it"; usage-limit recovery precedent: a pending pause stays pending through the wait. Alternative: run stays paused, only that phase goes on — run pause records the set it brought to rest, hand-back outside the set resumes that phase alone, panel says run stays paused until a named phase is resumed. Under best answer AC-STOP-03 and STOP-002 part 2 widen "came to rest during it" to "any phase holding a place".

### Q6 (business, 85%, Still theirs) — MODE-002 flips
Best answer: offer the Phases run choice, number and estimate on the final review's How Kiln will deliver it panel too (plan exists there). Evidence: owner 2026-12-08 about a requirements-first run: "it didn't give me the ability anywhere to change things like what each implementation phase runs … it seems like you should be able to set that before you even start. That's what I want to address here." → fixed as a defect: optional steps on final review "so both can be set before the run or the build starts" (Kiln Optional Implementation Steps AC-STEPS-01). Brief places the choice "in the settings for a PRD". view/src/screens/Requirements.svelte:211 and DocumentsFound.svelte:294 share heading "How Kiln will deliver it"; Requirements Stages AC-FINAL-02. Under One at a time the first phase runs alone until done (AC-MODE-04), median phase ~2.3h. 4 of 20 PRD records began from source material since 2026-12-02. Against: "I do not want to over-optimize for parallelization"; prototype/mockups draw it only on Documents found and run page; PRD Changes line omits Requirements Stages. Needs AC-MODE-01 amended + Replaces in part AC-FINAL-02.

### Q10 (business, lead 85% / names phases 70%)
Best answer: AC-NEXT-04's shape stays: state words as the header ("Implementing 2 phases"), then Running now implement-from-requirements "Phases 3 and 4", then the skill of the step the run's page marks Next (implement-from-requirements for the next phase to start, or delivery-audit once none is left to start). Only implement-from-requirements phases can hold a place beside another (AC-AUDIT-01), so the skill is unambiguous. Code: RunLine.doing.text (src/control/run-line.ts) = AC-GROUP-03 state words; lead is current/following from runSteps (src/engine/run-words.ts) — runSteps takes the row after currentPhaseId, would name a phase already running. Owner (home-next-step brief, 2026-12-08): steps "never left as a bare count"; "there's always a very specific next step … run a particular skill"; feedback m-1. Alternative: just the count, no skills. Gap the feature can't work without (the line must say something correct with several phases). Proposed line under AC-PAGE-03: `- Replaces in part: AC-NEXT-04 in \`docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md\` (while more than one phase holds a place, the step it is on names the phases being implemented, as in "Phases 3 and 4", each of them is outlined on the track, and the step that follows is the one the run's page marks Next; the rest remains).`

### Q12 (85%, deferred)
Proposed answer: the schedule decides from the plan at the last origin commit Kiln read; no read on every pass. Origin's tip is read where it can have moved and Kiln already reads it: each done check; step 1 before every start (§Made by Kiln); Start and restart recovery; a change to In parallel; a person's plan action. When the commit differs from the plan's, re-read and decide again before anything starts. A split reaches origin when the session lands (done check) — no polling. Unreachable origin holds the run (not a plan that can't be read): each read retried like the done check (every 5s for 2 min, wake restarts the window; src/engine/checks.ts:15-17,195-212, "Couldn't reach origin" :188); after a failed attempt, next at the next event or after 5 min; while held keep last plan, start nothing new, running phases carry on, header names the repository and since when; clears itself. Alternative beaten: keep starting from last plan + recorded done facts — step 1 can't bring the worktree current without origin, session can't land → Needs you stops. Evidence: plan read today local files src/engine/plan-reading.ts:18-33 (engine.ts:7804,9157,11073,13347); unavailable done check becomes a phase stop engine.ts:10823, :11954; precedent folder-setup.ts:273-281 (AC-FACTS-03); exact-commit read completed-plan-sources.ts:11-22; settings read every second engine.ts:3212,13950; wake engine.ts:653,5656,11270. Remaining doubt: header wording for the hold is a page change (AC-PAGE-03?) — check it's within the PRD's "what holds the run" header rule; the 5-minute retry cadence is a choice.

### Q18 (reframed from Q4)
Facts (95%): preparation-documents.ts:61-72 ("First step: merge Phase N" format; prerequisite listed in dependencies :71; target this phase's branch or base :72); preparation-state.ts:34-37 (phaseId = proposal.firstEligiblePhase); continuation-readiness.ts:275,285; engine.ts:9475,9478 (launched under its own id with preparationTask()); :9534-9537,:9512 (prep turn then implementation in same phase); :9549 (bindings carry PRD worktree path); :7569-7571; :7341 (single preparation slot for pause hold); :5423 (merged-in leaves count as done in new run). As a plain parallel phase it would (1) break the worktree binding, (2) let another phase needing the merged-in work start beside it from a feature branch without that work. Proposed (85%): such a phase runs alone, in the PRD's worktree, nothing beside it until done; Runs alone tag reason "it opens by merging earlier work". PRD: AC-ALONE-01 and AC-PAGE-04 reasons (fixed at three today) gain a fourth. TD: line ~74 wrongly lists "a continuation's preparation" among non-phase work; OQ3.

### Q5
Answer (90%): Merge back starts at the first rebase/merge/pull/push after Commit starts, not the fetch. 145 Claude phase sessions that pushed (~/.local/state/kiln): 48 fetched between Commit start and first landing command, gap p50 19s / p90 29s, only reads between; one waited 64 min on tests after fetching; 93 fetched before Commit for other reasons. engineering-principles:344,366; pre-commit-validation:52,134; src/session/session-output.ts:281,302-309; bash-command.ts:24. Codex sessions not checked. Script: scripts/exploration/merge-back-start-signal.py.

### Q13–Q17 (discovery proposals, deferred)
Q13: src/plan/phase-plan.ts:28-41 leaves cancelled out of eligible; phase-plan.test.ts:275 start checks allow depending on a cancelled phase. Q14: src/state/records.ts:435 single billing.hold with phaseKey; engine.ts:10494; resumes can trigger a hold (action "resume"); TD §What holds the run, §Phases in Progress. Q15: records.ts:768 workspaceFolder; worktree-setup.ts:36-37; TD §Made by Kiln step 2. Q16: TD §Made by Kiln step 3, §Removal 2nd para, AC-TREE-02; predictable after reset / later run of a PRD with a phase marked complete. Q17: engineering-principles/SKILL.md:361-366; prompts/phase-session.txt; rebase drops the merge commit and replays shared-branch commits.

### Q11–Q12 (discovery proposals)
Q11: reuse lenient dependencyIds item grammar (src/plan/phase-plan.ts:222-275; tests phase-plan.test.ts:143-161): links resolve to ids, parenthetical dropped, split at ; , " and ", bullets, blank lines; id may carry " — description"; strip ** emphasis. Strict differs only in: a non-id item → whole list = every earlier phase; None stands alone; every id names an earlier phase. Method template phase-split/SKILL.md:262,301 asks "by id, with what it needs from it". ~721 dependency lines across ~/devel use em dash/colon after id; 1,312 use links.
Q12: fetch origin's tip only when an event can move it (session ends / done check, plan command, settings change, Start, restart); keep last commit read between; unreachable origin → keep plan, start nothing new, retry like the done check's "unreachable" (runs/checks.ts); never a broken-plan stop. TD §The plan, §What holds the run, §The check Pushed row.

### Q8
Answer (90%, fact + build choice): a Folder missing Start never makes a fast-forward — Start is a journal instruction; kick() defers while commands.busy (engine.ts:7471-7473, commands.ts:340, deferred kick engine.ts:794); both start paths end in kick() (engine.ts:7089, :7179); sessions launch only in drive() (:7482). So workspaces + first fast-forward come after Start settles; AC-SAFE-03 limits unchanged. Build choice: an existing-branch Start runs the stopped phase's done check inside itself (engine.ts:7171-7175, decideQuietly :7385/:7403/:7419); when it passes for a parallel phase Start only records done, removal (ff + branch -d) runs at the scheduler's next pass. Start's busy test (engine.ts:6977 current?.processRunning||driving||settingUp) widens to every phase in progress. Test note: src/engine/folder-setup-limits.integration.test.ts:20-53 checks through engine.settled() (engine.ts:3800), which includes the first pass — parallel case ends its window at Start's settlement.

### Q9 (reframed from Q1)
Answer (90%, fact): a held phase can't finish on its own — if its session ends under a hold, the exit counts as its stop and the phase comes to rest paused (Pause Now TD docs/changes/kiln-pause-now/kiln-pause-now-technical-design.md:44; engine.ts:11348 recordDone "A pause holds completion until explicit hand-back"; Live Session Control AC-TAKE-01). The run's Pause now is offered only while at least one running phase can take a hold, so at least one phase always comes to rest and its Resume ends the run's pause. A phase that rests with its work finished: today's Resume recheck advances it (takeoverBecameComplete engine.ts:1764; AC-BACK-02). Fold: delete TD §Pausing run-pause table row "The stop arrives with no phase at rest, since every phase finished" and OQ1, replace with a statement that a held phase always comes to rest paused however its session ended; fix TD ~:183 "every held phase has stopped or is done" → "every held phase has stopped and every finishing phase (one the pause can't hold) is done". No PRD change needed.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|
| scripts/exploration/merge-back-start-signal.py (kept) | Q5 | Last fetch before landing command p50 19s / p90 29s; only reads between |
| scripts/exploration/phase-dependencies-strict-reading.py (kept) | Q11 | ~1,614 real sections: 817 lists + 117 None read, 680 fall back (all with qualifying words) |
| scripts/exploration/launch-start-latency.py (kept) | Q7 | Start-latency spread per agent from run records: Claude median 2s / max ~35s, Codex max 8.3s |

## Conflict check
Pass 1: 2026-12-16 · 47 earlier criteria changed · 34 Replaces lines already present · 13 Replaces lines to write (pending fold, list below) · 1 raised as a question (Q10)
Replaces folds — all 13 FOLDED (each `- Replaces in part: …` line under the named criterion of this PRD):
1. AC-STOP-01 ← v1 AC-STOP-08 (docs/prds/kiln-v1/kiln-v1-prd.md): with In parallel chosen, a stop holds only the phases that wait for the stopped phase; the rest remains.
2. AC-PAGE-01 ← v1 AC-WATCH-03: while more than one phase holds a place, one card for each, side by side or stacked, in place of the one full-width panel; what each card holds remains.
3. AC-PAGE-01 ← usage-limit-recovery AC-LIMIT-02 (docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md): a waiting phase's card says action is required while the run's pause holds it; the rest remains.
4. AC-PAGE-04 ← v1 AC-WATCH-01: with In parallel chosen, the line on each phase that hasn't started, the Runs alone tag, and Next also marking the earliest phase waiting for a free place; the rest remains.
5–6. AC-STOP-02 ← v1 AC-VIEW-03 and live-session-control AC-LIVE-03 (docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md): in a parallel run, the end-of-activity pause starts no new phase and holds once every running phase is done; the rest remains.
7. AC-PAGE-03 ← v1 AC-START-09: while more than one phase holds a place, the terminal's account of where the PRD stands; the rest remains.
8. AC-PAGE-03 ← home-status-and-navigation AC-GROUP-03 (docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md): while more than one phase holds a place, the working line's words follow the run's header; the rest remains.
9. AC-TREE-03 ← v1 AC-RUN-03: a parallel phase is told it works in its own worktree and branch beside other phases and merges its work back into the feature branch; the rest remains.
10. AC-TREE-03 ← multi-repo AC-SPACE-02 (docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md): a parallel phase commits to its own branch in each repository and merges back into the feature branch; the rest remains.
11. AC-CLI-01 ← bot-control AC-ACT-04 (docs/prds/kiln-bot-control/kiln-bot-control-prd.md): a command acting on one phase also names the phase while more than one holds a place; the rest remains.
12. AC-SPLIT-01 ← continue-added-phases AC-HANDBACK-03 (docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md): with In parallel chosen, the plan is read from the PRD's feature branch; the rest remains.
13. AC-START-01 ← pick-up-work-built-by-hand AC-PICKUP-03 (docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md): with In parallel chosen, the phases left start by their dependencies, not one at a time in order; the rest remains.
Changed after pass 1: AC-MODE-01 (restated + Replaces AC-FINAL-02; conformance reworded), AC-STOP-03 (restated), AC-PAGE-03 (sentence + Replaces AC-NEXT-04), AC-START-01, AC-TREE-03, AC-SPLIT-01, AC-STOP-01, AC-STOP-02, AC-PAGE-01, AC-PAGE-03, AC-PAGE-04, AC-CLI-01 (Replaces lines only)

## Register re-sort
Pass 1: 2026-12-16 · 5 open entries · 0 moved to design · 1 written up (STOP-002 part 1) · 0 settled by lookup · 0 moved to technical · 0 raised as Technical questions · 4 stay business (EST-001, SCOPE-002, STOP-002 parts 2–3, MODE-002), all below the line; EST-002 stays technical. MODE-002 lacks a Researched line → Q6.

## Noticed, out of scope
- A landing phase can write "Carried forward" work into the document of a phase already running in parallel, which that phase never sees — a method gap Kiln can't detect without a new rule.
- A phase marked complete keeps its workspace, but nothing after its Needs you page says where that workspace is (finished page, pull request).
- AC-START-02's "only None" makes "None. <reason>" / "None: every earlier phase is closed." wait for every earlier phase (~15% of recent None forms); the PRD settles it, at a cost in parallelism.
- Schema version 34 may collide with other in-flight Kiln PRDs that also raise the schema version.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Pass 2 discovery (one subagent, state file passed). Then take backlog first: Q3, Q7, Q12 (85, deferred — re-investigate on their Remaining doubt), Q18 (business), Q13–Q17; fill to 12.
