# Design Refinement State — kiln-parallel-phases

Started: 2026-12-16   Current pass: consolidation   Status: Consolidating
Branch: feature/kiln-parallel-phases
Existing code posture: Preserve (source: TD)
Last updated: 2026-12-16

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md |
| Technical Design | docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md |
| Assumptions | docs/changes/kiln-parallel-phases/kiln-parallel-phases-assumptions.md |
| Supporting | docs/changes/kiln-parallel-phases/mockups/kiln-parallel-phases.html |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| D1 | consolidation | Design Decisions row "Where the plan is read once In parallel is chosen or a parallel phase has started" says the plan is read at one commit "until the run ends"; §The Schedule, The plan (3rd paragraph) says a run that has had no parallel phase while One at a time is chosen reads as today from the working files, even when In parallel was chosen earlier — which holds for a run that switches back before any parallel phase started? | Technical (build choice) | MEDIUM | ? | Pending | — |

## Question notes
### D1
Found by the consolidation writer for Overview → The Schedule. PRD AC-MODE-01 (pass 8): "exactly as it does today until a parallel phase has started" — favours §The plan's reading; the Design Decisions row's "until the run ends" likely means after a parallel phase has started.

## Next action
Consolidation committed; Phase 9: settle D1 (investigate, fold, delete this file, commit).
