# Phase 4: Every choice before a run starts, and answering a review

**Closed:** 2026-12-23
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Start Page"; in "Settings", what Letting Kiln Merge says about a start and the final review; in "Interfaces", `POST /api/settings` before a start from source material, and the snapshot's `start`
**Model tier:** standard

## Summary
However a run starts, the person is offered the same models and settings first, and the start card sums up what the run will use, what Kiln checked and whatever still holds the start back. At a stakeholder review, one tab holds what there is to read and the ways to answer, and the page shows the feedback being worked in and what comes next.

## Acceptance criteria covered
AC-START-03, AC-START-04, AC-START-05, AC-START-06, AC-START-07, AC-REVIEW-01, AC-REVIEW-02, AC-SAME-01, AC-SAME-02 (also applies to this phase's work), AC-SAME-03 (also applies to this phase's work), AC-KEEP-01 (also applies to this phase's work)

## Out of scope for this phase
A stop, or the card after a restart, shown in the Review tab, and a new session's command when a review's conversation can't be reopened (Phase 5). The README's list of what Kiln may do (Phase 6).

## Phase dependencies
1 (the start page and its tabs); 2 (the settings rows, the Models tab, how each tab stands against the defaults, and the saved settings a start reads); 3 (the card of work in progress, shown while feedback is worked in)

## Phase-specific notes
- From AC-KEEP-01's table, this phase places the refinement tick and **Start anyway**.

## What Phase 2 hands this phase
- The Models and Settings tabs already show every row before a start from source material, and save a change to the PRD's draft. Phase 2 proved what a start does with those choices only for a start from finished documents.
- In `view/src/components/BranchSettings.svelte`, the base branch and the worktree of a start from source material are still plain text (`placeOpen`), and the branch list is the one for the PRD's own documents.
- The Settings tab no longer lists what Kiln may do in each repository. AC-START-05's other places are this phase's.

## What Phase 3 hands this phase
- `view/src/components/RunCards.svelte` draws the card of running work wherever it is placed, so the Review tab can hold the feedback session's card by drawing it. The start page already draws it there while a review's feedback is worked in or its pages are refreshed.
- The feedback field on a stage's card is `MessageField.svelte`; its text is kept in `feedbackDraft` (`view/src/lib/live-drafts.svelte.ts`), apart from any reply, and `RequirementsFeedback.svelte` leaves its own field out while a card has it.
- `src/test-support/work-in-progress.ts` makes a snapshot with chosen work in progress for a browser or screen test.
