# Design Refinement State — kiln-start-the-build-repositories

Started: 2026-12-26   Status: Consolidating
Branch: feature/kiln-start-the-build-repositories
Existing code posture: Preserve (source: TD §Existing Code)

## Documents
PRD, Technical Design and Assumptions beside this file. All three are consolidated against the completion commit `9a21daaa`; the PRD and Assumptions needed no change.

## Questions
| ID | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|
| D1 | When **Change** goes away: PRD AC-LIST-04 says when Kiln sets the repository up; TD §What the Person Can Change says also once Kiln has made its branch in that checkout | Technical | LOW | 90 → | Pending | |
| D2 | What a press compares an existing branch with: PRD AC-SETUP-04's AC-FROM-06 line and TD's Run Restart §Start line say the last check; TD §Starting the Build says the last check the person waited for, or the last press if later | Technical | LOW | 92 → | Pending | |

## Next action
Consolidation check, consolidation commit, then settle D1 and D2 (Phase 9).
