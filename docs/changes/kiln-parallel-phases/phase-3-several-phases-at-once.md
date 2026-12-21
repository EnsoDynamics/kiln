# Phase 3: Several phases in progress at once

**Closed:** 2026-12-17

**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "Design Decisions" (Shape of the engine; The command journal; Status tokens), "The Schedule" (Which phases start; The plan: A split by a running phase, After a waived plan problem), "Phases in Progress" (A lane; The scheduler; Saved state; Instructions name their phase; One journal, one instruction at a time), "Interfaces" (HTTP: every route that acts on one phase; Snapshot: `inProgress`), "Delivery" (Expected build spend)
**Model tier:** demanding — AC-START-01 requires that a phase never starts before the phases it waits for are done, or beyond the maximum, while several phases change the run's one saved record and journal at once (concurrent work; a lost write corrupts the run's record)

## Summary
With In parallel chosen, Kiln starts a phase as soon as every phase it waits for is done and a place is free, up to the two or three chosen, each in the workspace Phase 2 gives it. A phase planned as needing a person, one that merges early and one that first merges in earlier work run with nothing beside them, as do the preflight, the audits, test-fix batches and the pull request session; phases an audit adds run in parallel like planned ones, and so do the parts of a phase that splits itself mid-build. Changing the choice during a run applies to phases that haven't started.

## Acceptance criteria covered
AC-MODE-01, AC-MODE-04, AC-START-01, AC-ALONE-01, AC-AUDIT-01, AC-SPLIT-01, AC-MODE-03 (also applies to this phase's work)

## Out of scope for this phase
What the other phases do through a usage wait, a billing approval, a stop of the whole run, a restart of Kiln or a start from the Folder missing page (Phase 4). The pause controls (Phase 5). The threshold that comes down with phases on an account (Phase 6). A card for each phase, the header, the plan rows' lines, `--phase` on commands and `kiln status` (Phase 7); until then the page shows the first phase in progress, and tests read the snapshot's `inProgress`.

## Phase dependencies
1 (the schedule, and each phase's recorded reading of what it waits for); 2 (a parallel phase's workspace, its done check, the plan read at one commit, and the run's stop)

## Phase-specific notes
- Proves AC-MODE-01 as a whole: Phase 1 built the choice it offers, and Phase 2 the plan read from the feature branch and the PRD's worktree brought up to it.
- Routes and journal instructions that act on one phase take the phase here, each admitted against that phase's status token, with `409 phase_required` when more than one phase holds a place and none is named, the helper commands included. The command line's `--phase` is Phase 7's.
- Of the two live runs in the design's Delivery section (Expected build spend), run the one with both phases on Claude Code here. It proves that a real session lands by the method's steps, brings in the other phase's work and leaves its workspace for Kiln (AC-TREE-03, AC-MERGE-01, AC-MERGE-02, owned by Phase 2). The run with one phase on Codex is Phase 5's.
- Settle these design Open Questions here and record each answer in the design: "A deferred removal with no later event", "Commit counts when done checks pass out of landing order".
