# Design Refinement State — kiln-home-status-and-navigation

Started: 2026-12-02   Current pass: 6   Status: In progress
Branch: feature/kiln-home-status-and-navigation
Existing code posture: Preserve (source: TD)
PRD words: at start 5297 · growth baseline 5297, blob 5a6152c16b7b4eefa0f02e71e31890749d7877b7
Last updated: 2026-12-02

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md |
| Technical Design | docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-technical-design.md |
| Assumptions | docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-assumptions.md |
| Supporting | docs/changes/kiln-home-status-and-navigation/mockups/kiln-home-status-and-navigation-prototype.html, docs/changes/kiln-home-status-and-navigation/mockups/kiln-home-status-and-navigation-billing-cards.html |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 12 | 12 | 12 | 0 | 0 | 0 | 0 |
| 2 | 10 | 10 | 10 | 0 | 0 | 0 | 0 |
| 3 | 7 | 8 (incl. Q23 backlog) | 8 | 0 | 0 | 0 | 0 |
| 4 | 4 | 4 | 4 | 0 | 0 | 0 | 0 |
| 5 | 4 (+1 from conformance) | 6 (incl. Q35 carried, Q40) | 6 | 0 | 0 | 0 | 0 |
| 6 | 1 | 1 | 1 | 0 | 0 | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | Where does the exit hold sit, and which launches (limit resume, relaunch, fallback) pass it? | Technical | HIGH | 60 → 92 | Resolved | TD §Exit after the current step, §Design Decisions hold row |
| Q2 | 1 | Does a later branch adding Superseded-in-part lines pull earlier PRDs out of Finished (merged rule)? | Technical | HIGH | 70 → 90 | Resolved | TD §Design Decisions merged, §Branches |
| Q3 | 1 | What is the billing card grouping key (agent, route, payer)? | Technical | MEDIUM | 60 → 90 | Resolved | TD §Billing Cards |
| Q4 | 1 | Is "started by this home" safe resting on the home directory alone (reopened home, surviving child)? | Technical | MEDIUM | 65 → 92 | Resolved | TD §One Tab, §Exit after the current step, §Interfaces /stop |
| Q5 | 1 | What does status.line.working mean (controlRunState vs processRunning)? | Technical | MEDIUM | 70 → 90 | Resolved | TD §Interfaces 'What working means', §Placing pointer |
| Q6 | 1 | What does a held run show while the home waits for other runs? | Technical | LOW | 55 → 92 | Resolved | TD §What a line says, §Exit after the current step; PRD AC-GROUP-04; prototype exit state |
| Q7 | 1 | Can steps run backwards around reviews (prd_refined recorded while review is made)? | Technical | LOW | 70 → 92 | Resolved | TD §Steps |
| Q8 | 1 | Milestones vanish after by-hand Check again with unknown standing — how to read them? | Technical | LOW | 70 → 90 | Resolved | TD §Steps, §Design Decisions milestones row |
| Q9 | 1 | Is ownStep set on the by-hand Check again path (judgeRequirements byHand)? | Technical | LOW | 70 → 90 | Resolved | TD §Why Kiln Stopped |
| Q10 | 1 | Which count fills the Build step and "N of M built" (record vs leaf docs)? | Technical | LOW | 70 → 92 | Resolved | TD §Steps Build count, §What a line says |
| Q11 | 1 | What happens to the home's own plan-read agent session at exit? | Technical | LOW | 75 → 92 | Resolved | TD §The home's own plan read |
| Q12 | 1 | Does "folder missing" apply to completed records? | Technical | LOW | 85 → 97 | Resolved | TD §Placing folder row + note |
| Q13 | 2 | Which run controls does the exit hold make unavailable vs. leave available-but-starting-nothing (busy gate vs AC-EXIT-04 Replaces lines)? | Technical | MEDIUM | 70 → 90 | Resolved | TD §Exit after the current step Controls |
| Q14 | 2 | Where does a run paused by Pause now go on the home list (done_check stop reads needs_you)? | Technical | MEDIUM | 75 → 90 | Resolved | TD §Placing 'A run paused by Pause now', §Interfaces working/line.paused |
| Q15 | 2 | What does the Start-held rule (agentsHoldStart, account billing, cursorModels) read once agents[].spendingRoutes is removed? | Technical | MEDIUM | 75 → 90 | Resolved | TD §Billing Cards 'What holds Start', §Interfaces snapshot |
| Q16 | 2 | Where does the shared "what this run is doing" function live (view/ vs src/), and how is line.doing kept stable? | Technical | MEDIUM | 80 → 92 | Resolved | TD Design Decisions 'What a working line says', §What a line says; PRD AC-GROUP-03 example; prototype |
| Q17 | 2 | Does a run's own plan refresh at a requirements-stage boundary get past the exit hold? | Technical | LOW | 70 → 90 | Resolved | TD §Exit after the current step (where checked; not held) |
| Q18 | 2 | For a started run's line, which copy does "documents last changed" read? | Technical | LOW | 85 → 92 | Resolved | TD §What a line says 'When its documents last changed', §Placing order |
| Q19 | 2 | Where does a held line's "held since" come from (no status field)? | Technical | LOW | 85 → 90 | Resolved | TD §What a line says held bullet; prototype |
| Q20 | 2 | How does a run notice the home it names is gone (isProcessLive spawns ps)? | Technical | LOW | 85 → 90 | Resolved | TD §One Tab 'Noticing the home is gone', §Interfaces |
| Q21 | 2 | When the hold lifts because the home died, does the run start its next activity unattended? | Technical | LOW | 70 → 90 | Resolved | TD §Exit after the current step (hold lift on home death) |
| Q22 | 2 | How does a run with no home identity (kiln run, or whose starting home ended) notice the home it shows (AC-NAV-02) has gone? | Technical | MEDIUM | 60 → 90 | Resolved | TD §One Tab (five-second check), §Interfaces follows_home |
| Q23 | 2 | Is it true that `kiln run` finishes an unreleased Pause now hold when it starts again (basis for placing such a not-running run as not_running)? | Technical | LOW | 70 → 90 | Resolved | TD §Placing Pause now, §Exit after the current step |
| Q24 | 3 | Can kiln handoff (terminalSpending) and kiln status (Cursor model_usage) read billingCards[] with contracts unchanged? | Technical | MEDIUM | 65 → 92 | Resolved | TD §Billing Cards, §Interfaces snapshot |
| Q25 | 3 | On the exit page, is a home-started run whose state can't be read listed as stopping / counted as working? | Technical | MEDIUM | 75 → 90 | Resolved | TD §The exit page, §Interfaces exit; PRD AC-EXIT-02; prototype |
| Q26 | 3 | Does the exit hold also withdraw Continue with N phases, Retry (continuation) and Folder missing Start? | Technical | LOW | 70 → 90 | Resolved | TD §Exit after the current step Controls, §Interfaces What working means |
| Q27 | 3 | What words does a working line carry while its run sets up after Start? | Technical | LOW | 70 → 92 | Resolved | TD Design Decisions working line, §What a line says |
| Q28 | 3 | For an activity run across several sessions, what time does line.doing.since use? | Technical | LOW | 65 → 90 | Resolved | TD §What a line says since, Design Decisions, §Interfaces |
| Q29 | 3 | What does spendingHold say and where does it sit among the page's Start-hold reasons? | Technical | LOW | 75 → 90 | Resolved | TD §Billing Cards What holds Start |
| Q30 | 3 | Which Idle state does a live run at its restart review or a reached Pause after carry (line.paused scope)? | Technical | LOW | 75 → 92 | Resolved | TD §What a line says Idle, §Interfaces line.paused, §Placing Pause now |
| Q31 | 4 | During the build, what does the line's sentence give as "what comes next" (AC-TRACK-03)? | Technical | LOW | 80 → 90 | Resolved | TD §What a line says sentence, Design Decisions, §Interfaces line.next; PRD AC-TRACK-03; prototype |
| Q32 | 4 | How full is the current step's bar when that step isn't Build (AC-TRACK-02 forbids a stage list)? | Technical | LOW | 85 → 93 | Resolved | TD §Steps (fixed fill, Build floor); prototype steps() |
| Q33 | 4 | How is a PRD line placed and worded when Open can't start it yet (origin-only, no shared branch)? | Technical | LOW | 85 → 91 | Resolved | TD §Placing, §What a line says, §Branches, §Fetching Origin, Criteria Coverage |
| Q34 | 4 | Is Source filled on a set-aside line whose source is ready to start? | Technical | LOW | 90 → 90 | Resolved | TD §Steps Source row |
| Q35 | 4 | With no live run, every leaf closed and the run not complete (e.g. stopped before the delivery audit), should the sentence name the next step from the run's record rather than "Kiln continues from there" (AC-TRACK-03)? | Technical | LOW | 70 → 92 | Resolved | TD Design Decisions 'What comes next' rationale (PRD fallback applies) |
| Q36 | 5 | Which refspec does the home's fetch use (explicit all-branches vs configured; origin/HEAD; AC-BRANCH-01)? | Technical | MEDIUM | 65 → 95 | Resolved | TD §Fetching Origin, Design Decisions fetch row |
| Q37 | 5 | For a working line in the requirements stages, what does the sentence give as "what comes next" (line.next beyond the build)? | Technical | LOW | 65 → 90 | Resolved | TD §What a line says sentence, Design Decisions 'on a live run', Criteria Coverage |
| Q38 | 5 | Does a Needs you line during the build also carry the phase count and "Next:" (AC-TRACK-03 vs AC-GROUP-02)? | Technical | LOW | 75 → 90 | Resolved | TD §What a line says Needs you bullet; prototype |
| Q39 | 5 | What does `kiln home fetch` answer, and when, with and without a home running? | Technical | LOW | 75 → 90 | Resolved | TD §Interfaces Command line |
| Q40 | 5 | When origin renames its default branch, the prune leaves origin/HEAD naming a gone branch — can Kiln tell the shared branch? | Technical | LOW | 90 → 92 | Resolved | TD §Placing (raised by pass 5 conformance; settled by reading sharedBranchOf: symbolic-ref returns a dangling target, so origin/HEAD counts only when it names a branch origin still has) |
| Q41 | 6 | The home fetch's --prune deletes refs the person's config maps under refs/remotes/origin/ (e.g. origin/pr/N) on every fetch — should it spare them? | Technical | MEDIUM | 70 → 92 | Resolved | TD §Fetching Origin, Design Decisions fetch row |

Status values: Pending · Investigating · Answered, not folded · Resolved · Assumption · Deferred · Blocked · Dropped.

## Question notes



## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2026-12-02 · 17 earlier criteria changed (14 already declared) · 5 Replaces lines written (AC-FETCH-01→v1 AC-GIT-01; AC-EXIT-04→v1 AC-KEEP-01; AC-NAV-03/AC-WHY-02→v1 AC-LOOK-01; AC-ASIDE-03→stages AC-HOME-13; AC-EXIT-04→handoff AC-VERIFY-01, stages AC-STAGE-02, waivers AC-WAIVE-04, v1 AC-STOP-07) + 2 scope narrowings (AC-WHY-01 to requirements stages, AC-WHY-02 to the standard Needs you page) · 0 raised as questions
Changed after pass 1: AC-GROUP-04 (held Idle state), AC-GROUP-03 (example wording), AC-EXIT-02 (unreadable runs), AC-TRACK-03 ("also says", pass 4)

## Register re-sort
Pass 1: 2026-12-02 · 6 open entries · 0 moved to design · 0 written up · 1 settled by lookup (TRACK-001 part: five steps on every line, brief + AC-TRACK-01) · 0 moved to technical · 0 raised as Technical questions · 6 stay business (LIST-001, NAV-001, EXIT-001 above the line; BILL-001 moved below, TRACK-001 rest, LIST-002 below). Folded.

## Noticed, out of scope
- Home's Ctrl+C ends children with child.process.kill, which on Windows ends them outright so their interruption isn't recorded (pre-existing).
- Ordering Working now by documents-last-changed reshuffles lines whenever a run commits (UX detail).
- Home fingerprint probes each live run sequentially (up to 2 s each), stretching the 5 s cycle with many live runs (hygiene).
- Home fetch and a run's base-branch sync can contend for the origin remote-tracking ref lock; run's sync fails softly (hardening).
- Tab-visibility fetches have no throttle; many repositories fetch on every tab switch (hygiene).
- Env vars marking a run as home-started leak into agent sessions' environment (hardening).
- Children of a crashed home probably die on EPIPE from piped stdout (pre-existing).
- An unfinished earlier PRD edited by a later PRD's branch is already read from and named by that branch today (pre-existing; Q2 may cover it).
- A finished run whose merge session stopped, whose PRs were then merged on GitHub without Check again, stays under Needs you until opened (UX consequence).
- A phase closed under a waiver has no **Closed:** line, so its delivered PRD never reaches Finished (intended per TD; visible consequence).
- `kiln home …` inside one repository addresses that repository's home, not a folder-scope home in a parent folder (UX detail).
- The fetch's no-credential-prompt for SSH origins is bounded only by the 60-second limit (hardening).
- With no shared branch Kiln can tell, "the first branch found holding its directory" is by ref-name order, not newest (matches today's code; rare).
- The home's fetch overwrites the person's .git/FETCH_HEAD; --no-write-fetch-head would avoid it (hygiene).
- A repository with no origin can never have a shared branch Kiln can tell, so "git remote set-head origin --auto" can't help there (pre-existing).
- The Ready to merge sentence ("any audit Kiln runs after them is done") says nothing useful for a PRD built by hand with no record (wording).
- The scan, branches.ts and source.ts read every ref under refs/remotes/origin/ except HEAD as an origin branch, including config-mapped refs like origin/pr/N (pre-existing).
- With no origin anywhere in scope, the home must still stamp lastFetchedAt when a fetch round completes, or `kiln home fetch` never returns (obvious reading).
- A fetch that changes no ref doesn't change the fingerprint, so fetch.state's fetching→idle change needs its own push to the event stream (obvious reading).

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Phase 7: growth check not tripped (PRD 5297 → ~5510); final conformance done with pass 6. Next: conflict re-check of Changed after pass 1, final verification, completion report, delete state file, completion commit; then Phase 8.
