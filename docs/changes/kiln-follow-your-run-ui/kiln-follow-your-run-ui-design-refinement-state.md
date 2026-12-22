# Design Refinement State — kiln-follow-your-run-ui

Started: 2026-12-22   Current pass: 8   Status: In progress
Branch: feature/kiln-follow-your-run-ui
Existing code posture: Preserve (source: TD, §Existing Code)
PRD words: at start 10214 · growth baseline 12916, blob a80c4ed70f400ccbf17115c2c73cd5ebaac81735 after the growth check in pass 8, which took nothing out (reset by each growth check, and by a feedback amendment applied on a resume)
Last updated: 2026-12-22 16:49 UTC

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md |
| Technical Design | docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md |
| Assumptions | docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-assumptions.md |
| Mockups | docs/changes/kiln-follow-your-run-ui/mockups/kiln-follow-your-run-ui.html |
| Derived, not edited here | kiln-follow-your-run-ui-stakeholder-review.html, kiln-follow-your-run-ui-technical-design-overview.html |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 26 | 12 | 11 | 0 | 13 (9 of them already settled and folded as pass 2's backlog, 4 clashes settled in the conflict fold) | 0 | 1 |
| 2 | 4 | 18 (13 carried, 1 raised by conformance, 4 new) | 18 | 0 | 0 | 0 | 0 |
| 3 | 5 | 5 | 5 | 0 | 0 | 0 | 0 |
| 4 | 6 | 7 (2 carried) | 7 | 0 | 1 | 0 | 0 |
| 5 | 3 | 4 (1 carried) | 4 | 0 | 0 | 0 | 0 |
| 6 | 4 | 4 | 4 | 0 | 0 | 0 | 0 |
| 7 | 2 | 2 | 2 | 0 | 0 | 0 | 0 |
| 8 (from the final verification) | 3 | 3 | 3 | 0 | 0 | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | What controls does a stopped preflight's card offer (Resume, Check again, a new session)? AC-STOP-01 vs AC-PREFLIGHT-03 | Business | HIGH | 65 → 95 | Resolved | AC-STOP-01, 02, AC-WAIVE-01; TD §What a Stop Lacks |
| Q2 | 1 | Which rows does the plan's Requirements section show when no requirements plan was read for this PRD (finished documents; a plan still being read or unreadable)? | Technical | HIGH | 60 → 92 | Resolved | AC-JOURNEY-02, AC-PLAN-01; TD §The Plan, §The Bar |
| Q3 | 1 | Which settings can change while a delivered PRD offers to go on with new phases, before it is accepted? | Business | MEDIUM | 60 → 95 | Resolved | AC-SETTINGS-01, AC-DEFAULTS-01, 02; TD §Rows and When They Can Change |
| Q4 | 1 | What terminal command shows when the agent the work would use next is itself the problem (signed out, not installed)? | Technical | MEDIUM | 70 → 92 | Resolved | AC-STOP-02; TD §One Answer for Every Stop |
| Q5 | 1 | Where does today's 'Use this for {skill} on every PRD' tick on a stage row go? | Business | MEDIUM | 65 → 95 | Resolved | AC-KEEP-01; TD §The Tab and Its Editor; mockups |
| Q6 | 1 | How do models chosen on a plan row relate to Save as my defaults, Go back, the tab's line and the start card's count? | Business | MEDIUM | 70 → 95 | Resolved | AC-PLAN-02, AC-START-04; TD §The Start Card; mockups |
| Q7 | 1 | A plan row and a Models tab row name the same single activity (Audits, Preflight, Final pull request): which wins, and how do they stay in step? | Technical | MEDIUM | 70 → 92 | Resolved | AC-PLAN-02; TD §The Tab and Its Editor; mockups |
| Q8 | 1 | Does the Final pull request models row close when the merge is launched, or once its session has started? | Technical | MEDIUM | 75 → 95 | Resolved | TD §Rows and When They Can Change, §Rows That Are Over |
| Q9 | 1 | What do the GitHub lines say once the pull request is merged, when the last timed reading may be stale? | Technical | MEDIUM | 75 → 93 | Resolved | AC-MERGE-03; TD §What GitHub Says; mockups 7.5, 7.6 |
| Q10 | 1 | After Check again, does a session's question still stand in place of the list of what is missing? | Business | MEDIUM | 75 → 95 | Resolved | AC-STOP-01; TD §A Session's Question; mockup 5.1 |
| Q11 | 1 | What shows between pieces of work, while Kiln sets up, reads the plan or launches the next? | Technical | MEDIUM | 78 → 91 | Resolved | TD §One Card, §The Card, §The Bar |
| Q12 | 1 | Does the copyable prompt for a reopened session (AC-OUTSIDE-02, Kiln Multi-Repo Delivery) stay on the card? | Business | MEDIUM | 75 → 98 | Dropped |  |
| Q13 | 1 | Does the session that pushes the plan (Go on with new phases) get a card, an address, a message field? | Technical | MEDIUM | 80 → 93 | Resolved | AC-MESSAGE-01, AC-STOP-01; TD §One Card, §The Bar, §The Plan |
| Q14 | 1 | What order decides the bar's marker, and does the header share it (pausing, a whole-run stop, interrupted)? | Technical | MEDIUM | 80 → 95 | Resolved | TD §The Bar; mockups 4.7, 5.8 |
| Q15 | 1 | Does the header keep today's words or take the mockups' ('Running phases 3 and 4')? | Technical | MEDIUM | 85 → 92 | Resolved | AC-JOURNEY-04; TD §The Header Line, §Command Line |
| Q16 | 1 | When does a PRD's own model file go away, given rows that are over? | Technical | LOW | 85 → 94 | Resolved | AC-DEFAULTS-03; TD §What Is Saved and Who Follows It |
| Q17 | 1 | Does kiln model-defaults save-as-defaults have a receipt, unlike its siblings? | Technical | LOW | 85 → 97 | Resolved | TD §Command Line |
| Q18 | 1 | How does the start button look while early-review feedback is worked in? | Technical | LOW | 85 → 96 | Resolved | TD §The Review Tab |
| Q19 | 1 | When does the Settings tab say 'Saved for this PRD only': any difference, or only ones that can be saved? | Technical | LOW | 88 → 96 | Resolved | TD §The Line at the Top of a Tab |
| Q20 | 1 | Does the time estimate count phases already started as done, or beside those left? | Technical | LOW | 88 → 97 | Resolved | TD §Phases at Once |
| Q21 | 1 | Conflict: does Pause now replace a later pause that is set, or keep it (AC-LIVE-04, AC-PAUSE-04 and 06 of Kiln Pause Now)? | Business | LOW | 97 → 97 | Resolved | TD §Pausing, §Resume Them All |
| Q22 | 1 | Conflict: does Folder missing keep its list of what starting lets Kiln do (AC-SETUP-01, Kiln Missing Worktree Recovery)? | Business | MEDIUM | 95 → 95 | Resolved | TD §The Start Card |
| Q23 | 1 | Conflict: does a stopped phase's card still say the phase was planned as needing the person (AC-ATTEND-03, Kiln Build Preflight)? | Business | LOW | 95 → 95 | Resolved | AC-KEEP-01 |
| Q24 | 1 | Conflict: does the warning under Allow early merges that names phases that would stop the run stay (AC-ATTEND-05, Kiln Build Preflight)? | Business | MEDIUM | 95 → 95 | Resolved | AC-KEEP-01 |
| Q25 | 1 | What do the header, bar and card say when a pull request was closed without merging (today the header keeps PR ready for review)? | Technical | LOW | 80 → 94 | Resolved | TD §The Card |
| Q26 | 1 | When preparing accepted new phases stops, does the header read Needs you like the marker, or today's 'Preparation needs attention'? | Technical | LOW | 80 → 95 | Resolved | TD §The Header Line |
| Q27 | 2 | What do the plan, bar and Models tab show when a preflight runs again mid-run (after a pause)? | Technical | HIGH | 78 → 93 | Resolved | AC-PLAN-01, AC-MODELS-04; TD §The Plan, §Rows That Are Over; mockup 5.9 |
| Q28 | 2 | Which added phases stand under Audits, when the recorded plan holds no origin for a phase? | Technical | MEDIUM | 88 → 96 | Resolved | TD §The Plan, §The Bar |
| Q29 | 2 | How does the final review ask for early merges on repositories the plan adds, before Kiln sets them up? | Technical | MEDIUM | 83 → 93 | Resolved | TD §Letting Kiln Merge |
| Q30 | 2 | What does Go back to my defaults do when the saved audit limit is below the loops already run? | Technical | LOW | 80 → 92 | Resolved | TD §What Is Saved and Who Follows It |
| Q31 | 3 | What does the card offer when a requirements stage reports that the method puts a step before the PRD? | Technical | MEDIUM | 80 → 93 | Resolved | AC-STOP-01, 02; TD §What a Stop Lacks |
| Q32 | 3 | Which account entries carry the closeness line, and which show in full with no work next? | Technical | MEDIUM | 78 → 92 | Resolved | AC-ACCOUNTS-02; TD §Accounts |
| Q33 | 3 | Starting from source material on another base or branch: must the start commit hold the same material the page shows, or only the files? | Technical | MEDIUM | 80 → 92 | Resolved | TD §Every Choice Before Anything Runs |
| Q34 | 3 | Where can feedback be sent while a requirements stage isn't running? | Technical | MEDIUM | 82 → 94 | Resolved | AC-MESSAGE-01; TD §Messages; mockup 5.5 |
| Q35 | 3 | Can earlier entries be loaded while a session runs (today only the latest 100 are held)? | Technical | LOW | 96 → 96 | Resolved | TD §The Session Page |
| Q36 | 3 | What does the next work's card say when Kiln was reopened with nothing in progress and waits for Resume Kiln? | Technical | LOW | 90 → 95 | Resolved | TD §One Card, §Stops of the Whole Run |
| Q37 | 3 | How tall is a stage's feedback field on its own card? | Technical | LOW | 90 → 95 | Resolved | TD §Messages |
| Q38 | 4 | When phases run one at a time, which stops count as a stop of the whole run? | Technical | HIGH | 82 → 94 | Resolved | AC-STOP-03, AC-WAIVE-01; TD §Stops of the Whole Run |
| Q39 | 4 | What shows when two whole-run stops stand, or one beside the restart card? | Technical | MEDIUM | 82 → 95 | Resolved | AC-STOP-03; TD §Stops of the Whole Run, §Snapshot |
| Q40 | 4 | Where do early merges and their problems show during the build, before there is a pull request? | Business | MEDIUM | 75 → 92 | Resolved | AC-KEEP-01; TD §What Today's Pages Hold |
| Q41 | 4 | What shows while a session refreshes the review after Recheck the documents? | Technical | MEDIUM | 82 → 93 | Resolved | TD §The Review Tab, §Which Page |
| Q42 | 4 | When the merge starts, do the Models tab's mode, one model, fallback rule and marks close too? | Technical | LOW | 88 → 95 | Resolved | TD §Rows That Are Over, §Data Models |
| Q43 | 4 | Does the stop when preparing accepted new phases have a terminal command? | Technical | LOW | 90 → 95 | Resolved | AC-STOP-02; TD §One Answer for Every Stop |
| Q44 | 5 | What do Requirements, its part of the bar and the over rows show in the new run when a delivered PRD goes on? | Technical | HIGH | 82 → 94 | Resolved | TD §The Plan, §The Bar, §Data Models |
| Q45 | 5 | When requirements were begun by hand, do passed-over stages keep rows, and what do the count, the stage number and the fill use? | Technical | MEDIUM | 76 → 93 | Resolved | AC-JOURNEY-02, AC-PLAN-01; TD §The Plan |
| Q46 | 5 | Does a session's question replace the list when the stop came from something later, as a Resume that couldn't launch? | Technical | MEDIUM | 88 → 94 | Resolved | AC-STOP-01; TD §A Session's Question, §Data Models |
| Q47 | 6 | What does a session page's terminal section show for finished work, when another Kiln session runs in that folder or the folder is gone? | Technical | HIGH | 78 → 93 | Resolved | AC-SESSION-03; TD §One Answer for Every Stop; mockups |
| Q48 | 6 | What does the card show when work is stopped at Needs you by a usage limit it isn't waiting out? | Technical | MEDIUM | 80 → 94 | Resolved | AC-STOP-04; TD §What a Stop Lacks, §One Answer for Every Stop, §Snapshot |
| Q49 | 6 | Does a question asked through the agent's own question tool count as the session's question? | Technical | MEDIUM | 82 → 94 | Resolved | TD §A Session's Question, §Data Models, §A New Session's Instructions |
| Q50 | 6 | Where do earlier deliveries stand while a continued run has no pull request yet? | Technical | LOW | 88 → 95 | Resolved | AC-KEEP-01; TD §What Today's Pages Hold |
| Q51 | 7 | Where does the finished page's Delivery history stand on the new pages? | Business | MEDIUM | 85 → 95 | Resolved | AC-KEEP-01; TD §What Today's Pages Hold |
| Q52 | 7 | What do cards, the bar's marker and terminal commands show when the page loses its connection to Kiln? | Technical | MEDIUM | 88 → 94 | Resolved | TD §When the Connection Is Lost, §Command Line |
| Q53 | 8 | What does the terminal command tell its session when the run is held before the pull request by items for the person? | Technical | MEDIUM | 87 → 95 | Resolved | TD §One Answer for Every Stop, §A New Session's Instructions |
| Q54 | 8 | While a delivered PRD offers new phases, which phases are the time figures worked out from? | Technical | LOW | 91 → 91 | Resolved | TD §Phases at Once |
| Q55 | 8 | While the pull request waits, whose agent and model does the card show? | Technical | LOW | 92 → 92 | Resolved | TD §The Card |

Status values: Pending · Investigating · Answered, not folded · Resolved · Assumption · Deferred (carried to next pass) · Blocked · Dropped (failed the scope gate on closer look; reason in notes). A Reframed question is replaced by a new row marked Pending with "reframed from Qn" in its notes.

## Question notes

### Q12
Dropped: Kiln Completion Checks (AC-CHECK-01, AC-CHECK-03) retired that stop and its prompt on 2026-10-31.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2026-12-22 · about 45 earlier criteria changed · Replaces lines written or corrected on 23 criteria · 6 clashes raised as questions (Q1, Q5, Q21 to Q24), and one that turned out already replaced (Q12)
Changed after pass 1: AC-JOURNEY-02, AC-JOURNEY-04, AC-START-04, AC-SETTINGS-01, AC-DEFAULTS-01, AC-DEFAULTS-02, AC-DEFAULTS-03, AC-PLAN-01, AC-PLAN-02, AC-STOP-01, AC-STOP-02, AC-WAIVE-01, AC-MESSAGE-01, AC-MERGE-03, AC-KEEP-01, AC-MODELS-06, AC-MODELS-04 AC-ACCOUNTS-02, AC-START-07 AC-STOP-03 AC-SESSION-03, AC-STOP-04
Completion: 2026-12-22 · 22 criteria re-checked · 9 more earlier criteria named on 5 criteria (AC-PLAN-01, AC-JOURNEY-04, AC-ACCOUNTS-02, AC-WAIVE-01, AC-KEEP-01) · 0 raised as questions

## Register re-sort
Pass 1: 2026-12-22 · 7 open entries · 0 moved to design · 0 written up · 0 settled by lookup · 0 moved to technical · 0 raised · 7 stay business (a second reader doubted only part of SCREENS-001, which was corrected; DEFAULTS-005 moved above the line and to MEDIUM, DEFAULTS-003 to MEDIUM)

## Noticed, out of scope
- Terminal ownership is validated only on macOS (src/live/ownership.ts).
- The estimate's fallbackThresholds output has no reader once AC-THRESH-03 is replaced.
- With fallbacks set to Always, a row changed on the plan runs on its fallback when that uses another provider (src/models/resolver.ts:220).
- outsideWorkspacePrompt (src/session/prompts.ts) and its templates are left over from a removed check.
- The plan row pills still say Implementing, Auditing and Checking (view/src/lib/progress.ts) where the mockups say Running.
- Exit Kiln looks refused at the step-before-the-PRD stop today (src/engine/engine.ts:1203).
- A subagent command result is never saved as output lines (src/session/session-output.ts), so the session page cannot show it.
- Turning Resume after a usage limit off seems to stop only one of several waiting phases at once; the others stop when their waits end (src/engine/engine.ts:6438, 14337).
- Mockup 4.11 gives Codex a reset time that today's Codex stop message never carries.
- A Codex question seen at both start and completion calls interrupt() twice, and the second call fails the connection (src/session/codex-session.ts:119, 187; read, not run).
- Kiln reads Delivery history once per process (src/kiln-command.ts:428-435), so a merge made after that reading shows there only once Kiln is reopened.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|
| Cursor CLI isn't installed on this machine | any that need its live behavior | its public documentation, or the recorded output in test/ |

## Next action
Phase 7: repeat the final verification on the documents as pass 8 left them, then the completion commit. No criterion text changed since the conflict re-check.
