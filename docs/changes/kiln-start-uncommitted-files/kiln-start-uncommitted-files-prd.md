# PRD: Kiln Start and Uncommitted Files

**Source:** The product owner's report on 2026-12-05: Start on one PRD was refused because another PRD's documents were part-way through an edit in the same checkout.

**Follow-on to:** [Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md)

**Changes:** part of three earlier criteria. Kiln v1's AC-START-02 fails the start checks when anything in the checkout is uncommitted, and Kiln Multi-Repo Delivery's AC-REPO-02 keeps that check on the PRD's repository; the check now covers only the PRD's own folder. Kiln v1's AC-LOOK-01 holds Documents found to a mockup whose passed row reads "Working tree is clean"; the row gets new words.

## Summary

Before a PRD's build starts, Kiln refuses when any file in the checkout has uncommitted changes. After this change it refuses only when the uncommitted changes are in the PRD's own folder, and it says nothing about files anywhere else.

## Business Context

Several people and agent sessions often share one checkout, so some other PRD's documents are part-way through an edit most of the time. Today any one of those files stops Start for every PRD in the checkout, and the only ways past are to commit or throw away someone else's half-finished work.

The check exists for one reason. Kiln reads a PRD's documents from the files in the checkout, but the build starts from committed history: a new feature branch is cut from the base branch on origin. A document changed and not committed would make the build differ from what the person reviewed on screen. That reason only ever concerned the PRD's own folder. A file changed anywhere else never reaches the build, so stopping for it, or even mentioning it, protects nothing. Kiln Multi-Repo Delivery already reasons this way for a named repository, whose checkout "doesn't have to be clean" (AC-REPO-02).

The design reference is [the mockup](mockups/kiln-start-uncommitted-files.html).

## Acceptance Criteria

### Start Stops Only for the PRD's Own Uncommitted Documents

Kiln stops a start only for something that would change what gets built, and names the files and the fix. Anything else in the checkout it leaves alone and doesn't mention.

- [ ] **AC-DIRTY-01 — Uncommitted changes in the PRD's folder stop the start.** The start checks for a PRD not started fail when Git reports an uncommitted change in the PRD's folder, at any depth: a file modified, staged, deleted, untracked, or renamed into or out of the folder. One line names the folder, the number of files and the first three by their path within the folder, then "and N more" when there are more, and says what to do: `docs/prds/customer-returns/ has uncommitted changes in 2 files: customer-returns-prd.md and phase-3-carrier-label-purchase.md. Commit or discard them.` The line is the same wherever a failed start check shows: in the terminal, under the PRD's line on the home screen, and on Documents found after a reset. Start stays unavailable until the check passes, with no way to start anyway. Kiln never commits, stashes or discards the files.
  - Replaces in part: AC-START-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the uncommitted-changes check covers the PRD's folder, not the whole checkout).
  - Replaces in part: AC-REPO-02 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (in the PRD's repository the check covers the PRD's folder, not the whole checkout).
- [ ] **AC-DIRTY-02 — Changes anywhere else never stop the start, and Kiln says nothing about them.** An uncommitted change outside the PRD's folder fails no start check, whatever the file is: another PRD's documents, source code, or a document this PRD links to. No line, count or note about such files appears in the terminal, on the home screen or on Documents found.
- [ ] **AC-DIRTY-03 — The passed check says what Kiln checked.** On Documents found, the passed row that read "Working tree is clean", or "Working tree of <repository> is clean" for a PRD with several repositories, reads **This PRD's documents are committed**. It shows whenever AC-DIRTY-01's check passes, whatever else in the checkout is uncommitted.
  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (this passed row on Documents found follows this PRD's mockup).
- [ ] **AC-DIRTY-04 — A case that already has its own rule keeps it.** Each case in the table behaves as it does today, and AC-DIRTY-01's line is never printed beside the line the case already has.

  | Case | What Kiln does |
  |---|---|
  | Source material, or a PRD whose requirements are unfinished, with uncommitted changes under its own folder | Prints the line it prints today, naming what to commit and on which branch (Kiln Requirements Stages, AC-BEGIN-03 and AC-BEGIN-04), once |
  | A requirements stage that ran part-way in the PRD's folder | Prints the line it prints today for that stage (Kiln Requirements Stages, AC-BEGIN-04), which stands in place of AC-DIRTY-01's line for that folder |
  | The chosen branch's worktree is the checkout `kiln run` was run from | Follows Kiln Run Restart's AC-FROM-03: only files in the PRD's folder make Start unavailable, and the page counts the worktree's other uncommitted files |
  | The final review of a requirements run | **Start the build** stays unavailable while the feature's worktree has any uncommitted file, wherever it is, since the build carries on in that worktree |

## Design to Build

**Design.** Two parts, each on the screens named:

- The refusal line of AC-DIRTY-01: in the terminal, under the PRD's line on the home screen, and as the failed row on Documents found after a reset.
- The passed row of AC-DIRTY-03: on Documents found.

**Context.** Everything else the mockup draws: the rest of Documents found, the home screen's other lines, and the terminal's surrounding lines. These stay as the app has them.

## Out of Scope

- Starting a build from uncommitted documents.
- The checks Kiln makes once a feature is under way, at the end of each phase, and when it reads phases added after delivery.
- The checkouts of a PRD's named repositories, which Kiln already doesn't check for uncommitted files.
