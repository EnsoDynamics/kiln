# Design Refinement State — kiln-home-status-and-navigation

Started: 2026-12-02   Current pass: 1   Status: In progress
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

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | Where does the exit hold sit, and which launches (limit resume, relaunch, fallback) pass it? | Technical | HIGH | 60 → 92 | Resolved | TD §Exit after the current step, §Design Decisions hold row |
| Q2 | 1 | Does a later branch adding Superseded-in-part lines pull earlier PRDs out of Finished (merged rule)? | Technical | HIGH | 70 → 90 | Resolved | TD §Design Decisions merged, §Branches, Open Questions |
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

Status values: Pending · Investigating · Answered, not folded · Resolved · Assumption · Deferred · Blocked · Dropped.

## Question notes



## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2026-12-02 · 17 earlier criteria changed (14 already declared) · 5 Replaces lines written (AC-FETCH-01→v1 AC-GIT-01; AC-EXIT-04→v1 AC-KEEP-01; AC-NAV-03/AC-WHY-02→v1 AC-LOOK-01; AC-ASIDE-03→stages AC-HOME-13; AC-EXIT-04→handoff AC-VERIFY-01, stages AC-STAGE-02, waivers AC-WAIVE-04, v1 AC-STOP-07) + 2 scope narrowings (AC-WHY-01 to requirements stages, AC-WHY-02 to the standard Needs you page) · 0 raised as questions
Changed after pass 1: AC-GROUP-04 (held Idle state)

## Register re-sort
Pass 1: 2026-12-02 · 6 open entries · 0 moved to design · 0 written up · 1 settled by lookup (TRACK-001 part: five steps on every line, brief + AC-TRACK-01) · 0 moved to technical · 0 raised as Technical questions · 6 stay business (LIST-001, NAV-001, EXIT-001 above the line; BILL-001 moved below, TRACK-001 rest, LIST-002 below). Folded.

## Noticed, out of scope
- Home fetch and a run's base-branch sync can contend for the origin remote-tracking ref lock; run's sync fails softly (hardening).
- Tab-visibility fetches have no throttle; many repositories fetch on every tab switch (hygiene).
- Env vars marking a run as home-started leak into agent sessions' environment (hardening).
- Children of a crashed home probably die on EPIPE from piped stdout (pre-existing).
- An unfinished earlier PRD edited by a later PRD's branch is already read from and named by that branch today (pre-existing; Q2 may cover it).

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Pass 1 complete and checkpointed. Next: pass 2 discovery (Phase 2).
