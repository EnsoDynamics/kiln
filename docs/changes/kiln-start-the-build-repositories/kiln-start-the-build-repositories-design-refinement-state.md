# Design Refinement State — kiln-start-the-build-repositories

Started: 2026-12-26   Current pass: 3   Status: In progress
Branch: feature/kiln-start-the-build-repositories
Existing code posture: Preserve (source: TD §Existing Code)
PRD words: at start 3755 · growth baseline 3755, blob 1ca3e030ff149e868647910194322601f6cdfede (reset by each growth check, and by a feedback amendment applied on a resume)
Last updated: 2026-12-26 14:04 EST

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md |
| Technical Design | docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md |
| Assumptions | docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-assumptions.md |
| Supporting | docs/changes/kiln-start-the-build-repositories/mockups/ (14 states in kiln-start-the-build-repositories.html); derived, not edited here: kiln-start-the-build-repositories-stakeholder-review.html, kiln-start-the-build-repositories-technical-design-overview.html |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 8 | 8 | 7 | 0 | 0 | 0 | 1 |
| 2 | 9 | 10 | 10 | 0 | 0 | 0 | 0 |
| 3 | 2 | 2 | 2 | 0 | 0 | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | From which step, and on which paths, a press counts as setting up | Technical | HIGH | 88 → 96 | Resolved | TD §Starting the Build |
| Q2 | 1 | Whether the build's first session is told of uncommitted files in a worktree adopted at the final review | Technical | MEDIUM | 80 → 93 | Resolved | TD §Starting the Build |
| Q3 | 1 | Whether a background check blocks Start the build | Technical | MEDIUM | 85 → 95 | Resolved | TD §Which Repositories, and When; §Interfaces |
| Q4 | 1 | What keeps a base branch when a still-named repository has no address at a check | Technical | MEDIUM | 88 → 95 | Resolved | TD §Which Repositories, and When; §Data Models |
| Q5 | 1 | What an existing branch's "changed since the last check" compares with | Technical | MEDIUM | 85 → 94 | Resolved | TD §Starting the Build |
| Q6 | 1 | Where the card reads the pause when no page request waits for it | Technical | MEDIUM | 85 → 93 | Resolved | TD §The Start Card; §Interfaces; §Data Models |
| Q7 | 1 | When an unanswered Change goes back to the remembered answer | Technical | LOW | 88 → 95 | Resolved | TD §What the Person Can Change |
| Q8 | 1 | Whether a fast-forward that landed before Kiln was killed mid-setup is recorded | Technical | LOW | 80 → 94 | Dropped | — (the next press finishes the push; only one informational sentence is lost, as a failed Start loses it today) |
| Q9 | 2 | Whether `kiln status --json` gives `review_repositories` while feedback is worked in (raised by pass 1's conformance) | Technical | MEDIUM | 88 → 96 | Resolved | TD §Command Line |
| Q10 | 2 | What the Allow early merges row shows once a base change ended its last permission | Technical | MEDIUM | 65 → 93 | Resolved | TD §Permissions to Merge; §Data Models; PRD Design to Build; mockup |
| Q11 | 2 | Where a start from finished documents on an existing branch shows an unreachable origin, an unfilled base or one not on origin | Technical | MEDIUM | 75 → 95 | Resolved | TD §The Start Card |
| Q12 | 2 | Whether the page's Check again works while feedback is worked in, and how a base choice is judged before any origin read | Technical | MEDIUM | 80 → 94 | Resolved | TD §Which Repositories, and When; §Interfaces |
| Q13 | 2 | Whether step 2 of the press records anything when it reads the build's plan | Technical | MEDIUM | 88 → 95 | Resolved | TD §Starting the Build |
| Q14 | 2 | The PowerShell form of the rename command | Technical | MEDIUM | 85 → 94 | Resolved | TD §A Branch Name Already in Use |
| Q15 | 2 | What the row says when the taken name is another started Kiln run's feature branch | Business | LOW | 60 → 95 | Resolved | TD §A Branch Name Already in Use; §Interfaces |
| Q16 | 2 | `kiln check-again` and `review_repositories` at the final review of a PRD in one repository | Technical | LOW | 75 → 91 | Resolved | TD §Command Line; PRD Summary |
| Q17 | 2 | The JSON name of a `taken` need's git command, since `terminal_command` is an object elsewhere (raised by pass 2's conformance) | Technical | LOW | 90 → 96 | Resolved | TD §Command Line |
| Q18 | 2 | Whether the text status prints the warning that a branch is another PRD's (raised by pass 2's conformance) | Technical | LOW | 92 → 95 | Resolved | TD §Command Line |
| Q19 | 3 | Whether needs show on the start card while feedback is worked in, and hold **Start when my feedback is in** | Technical | MEDIUM | 80 → 94 | Resolved | TD §The Start Card; mockup script |
| Q20 | 3 | Whether a person's first choice of a base branch, where none was filled in, ends a permission to merge | Technical | LOW | 80 → 90 | Resolved | TD §Permissions to Merge |

Status values: Pending · Investigating · Answered, not folded · Resolved · Assumption · Deferred · Blocked · Dropped

## Question notes

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2026-12-26 · 13 earlier criteria changed, all in part (8 already named) · 5 Replaces lines written, 3 tightened · 0 raised as questions
Changed after pass 1: AC-SETUP-04, AC-CARD-02 (wording only)
Completion: pending

## Register re-sort
Pass 1: 2026-12-26 · 1 open entry · 0 moved to design · 0 written up · 0 settled by lookup · 0 moved to technical · 0 raised · 1 stays business (second reader agrees; evidence attribution corrected, 85% → 80%)

## Noticed, out of scope

- In a PRD of one repository, feedback sent while feedback's own build is starting can be closed over and never worked in; that gap is in Kiln today.
- On a start from finished documents, the preflight uses up the note about uncommitted files in an adopted worktree, though the build preflight design says it carries none, so phase 1 is never told.
- No `Superseded in part by:` line points at Find Repositories Anywhere's AC-ASK-06 and AC-ASK-07 from the earlier criteria they changed (AC-ADD-04, AC-ACT-01).

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|

## Next action
Completion: conflict re-check of AC-SETUP-04 and AC-CARD-02, final verification, completion commit; then consolidation.
