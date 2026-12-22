# Design Refinement State — kiln-follow-your-run-ui

Started: 2026-12-22   Status: Consolidating
Branch: feature/kiln-follow-your-run-ui
Existing code posture: Preserve (source: TD, §Existing Code)
Baseline: 24c95bad (the completion commit)

## Documents
PRD, technical design and assumptions in docs/changes/kiln-follow-your-run-ui/. All three are consolidated.

## Questions
| ID | Question (one line) | Type | Impact | Conf. | Status | Landed in |
|---|---|---|---|---|---|---|
| D1 | How often is GitHub read when a page opens? TD §Design Decisions: "when a page opens and every 10 minutes while one stays open". TD §What GitHub Says: "When a page connects and the last reading is over 3 minutes old, then every 10 minutes while a page is connected" | Technical | LOW | | Pending | |

## Next action
Phase 9 settles D1, deletes this file and commits.
