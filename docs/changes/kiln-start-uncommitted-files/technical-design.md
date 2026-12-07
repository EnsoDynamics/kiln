# Technical Design: Kiln Start Uncommitted Files

**PRD:** [Kiln Start Uncommitted Files](kiln-start-uncommitted-files-prd.md)

## Overview

The start checks read `git status` for the whole checkout and fail on any line. They now read it for the PRD's folder only. The check stays in `runStartChecks`, so every caller gets it: a first `kiln run`, the home screen (which runs `kiln run`), and the page a reset builds. The final review of a requirements run asks for the whole-worktree check it has today.

## Existing Code

Preserve. Kiln is released, and these checks run on every start.

- Reused: the start-check report and its `uncommitted` field, the terminal's failure block, the failed and passed rows on Documents found, and the home screen's reason line. None changes shape.
- Kept as they are: the folder lines `inspectSource` and `inspectStartedPrd` print, the part-way stage lines, and the adopted-worktree rule in `start-from.ts`.
- Kept, and not obvious from the code: a page built by a reset drops the report's `uncommitted` problem when the selection adopts the checkout `kiln run` was run from, because the adopted-worktree rule then names the same files. The new line is still reported in that field, so this keeps working and the files are never named twice.

## The Check (AC-DIRTY-01, AC-DIRTY-02, AC-DIRTY-04)

| Decision | Choice | Rationale |
|---|---|---|
| How the folder is read | `git status --porcelain --untracked-files=all` limited to the PRD's folder by pathspec, with literal pathspecs | Git then reports a file renamed out of the folder as a deletion inside it, and one renamed in as an addition. Filtering a whole-checkout status by path would miss the rename out, since Git lists a rename under its new path. It also reads less on a large checkout. |
| When the folder check runs | For every start except source material and a PRD whose requirements are unfinished | Those two are already checked for their own folder by `inspectSource` and `inspectStartedPrd`, which print their own line; running this check too is what names the same files twice today. A PRD read only from a branch has no folder in the checkout, and the pathspec matches nothing. |
| The final review | `runStartChecks` takes the scope of the uncommitted check as an option: the PRD's folder by default, the whole worktree when `readFinalStartChecks` asks | One caller needs today's behavior and today's line; a default keeps every other caller on the new rule without naming it. |
| A failed status read | Still its own problem line, "Couldn't read the checkout's status" | Unchanged; a read that fails proves nothing about the folder. |

With the whole-worktree scope the check, its line and its passed row are exactly today's.

## The Line (AC-DIRTY-01)

`<PRD folder>/ has uncommitted changes in <N> file(s): <names>. Commit or discard them.` The folder is the PRD's directory from the repository root, as the terminal already prints it. Names are paths within the folder, so a nested file reads `mockups/returns.html`. The list follows today's rule for the line it replaces: the first three, joined with commas and "and", then "and N more". A file renamed within the folder is named by its new path.

The line is one string in the report's problems, so the terminal, the home screen and the reset page's failed row and **Can't start** box print it unchanged, each inside what it already puts around a failed check.

## The Passed Row (AC-DIRTY-03)

The row's name is one exported constant, **This PRD's documents are committed**, used by both builders of Documents found and by the reset page's rule that hides the row when its check did not pass. That rule matches today's row by the words "Working tree", so it moves to the constant. The row no longer carries the repository's name for a PRD with several repositories: the PRD's documents are in one repository, and the view's handling of a repository label inside this row has nothing left to split.

The final review builds its rows from a whole-worktree report and keeps "Working tree is clean".

## Changes to Earlier Designs

- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §Worktree and Branch Setup (the clean-checkout check that makes the PRD directory's tree what Kiln read covers the PRD's folder, not the whole checkout).
- Replaces in part: `docs/changes/kiln-multi-repo-delivery/technical-design.md`, §Found beside the PRD's repository (the PRD's repository is checked in the PRD's folder only, and the passed row no longer names the repository).
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §What `kiln run` accepts (the requirements start checks no longer include "the checkout is clean"; the folder checks they name remain).

## Earlier Assumption

Kiln v1's assumptions record the old line's wording in UI-010's table of messages. That row gets a note pointing at AC-DIRTY-01 in the same commit as the code, so nobody later confirms copy the app no longer prints.

## Tests

Integration tests against real temporary Git repositories, in the files that already cover the start checks, `kiln run`, a reset and the final review:

- In the PRD's folder, each kind of change refuses with the line: modified, staged, deleted, untracked, nested, renamed in, renamed out. More than three files give "and N more".
- Changes only outside the folder: the checks pass, and the terminal's output and the page's snapshot carry nothing about them. Changes in both places: only the folder's files are named.
- Source material and a PRD with unfinished requirements, each with its own folder changed: its own line once, and the new line absent. A stage part-way through: its line alone.
- After a reset: the failed row carries the line and Start is unavailable; with a selection that adopts the checkout, the adopted-worktree line shows and the new line does not.
- The final review with one uncommitted file outside the PRD's folder: Start the build unavailable, with today's whole-checkout line.
- The passed row's words on Documents found for one repository and for several, in the view's tests and the browser test that reads the page.

## Delivery

**After the build:** a `Changed` entry under Unreleased in `CHANGELOG.md`, in the same commit as the code.
