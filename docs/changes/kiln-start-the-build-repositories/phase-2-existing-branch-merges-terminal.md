# Phase 2: The same choices on an existing branch, for merging, before the other start and from a terminal

**Closed:** 2026-12-27

**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — relevant sections: what "The Repository Check" and "Starting the Build" say of an existing branch, "The Start Card" (**A start from finished documents** and the pause for a changed branch), "Permissions to Merge", "Interfaces" (all of "Command Line"; in "HTTP" and "Snapshot", the `start` change, `ended`, `start_changed`, `requirements.start`, `start.paused` and `endedBy`), "Data Models", "Changes to Earlier Designs" (Multi-Repo Delivery's §Settings before Start; Find Repositories Anywhere's §The command; the Run Restart, After Delivery, Development Deployments and Bot Control pointers; Follow Your Run UI's §Letting Kiln Merge, and the offer in its §Rows and When They Can Change)
**Model tier:** demanding — AC-MERGE-03 decides which branches Kiln may still merge into without asking after a base branch changes, across both kinds of start, several repositories, and a branch changed back or filled in by Kiln (rules that interact; access)

## Summary
A run that works on a branch that already exists uses that branch in every repository, and asks before going on when the branch has changed since the person last looked. Changing the branch a repository merges into puts Kiln back to waiting for the person before the final merge, and ends early merges for that repository. A start from finished documents says and offers the same about its repositories as the final review does, and at the final review they can also be seen and settled from a terminal.

## Acceptance criteria covered
AC-SETUP-04, AC-MERGE-01, AC-MERGE-02, AC-MERGE-03, AC-SAME-01, AC-CLI-01, AC-CLI-02, AC-GUIDE-01

## Out of scope for this phase
Nothing later; this is the last planned phase.

## Phase dependencies
1 (the repository check with its rows and needs, the start card's line and links, the base branches saved at the final review, and the setup **Start the build** runs)

## Carried forward from stakeholder feedback, 2026-12-26
- AC-SAME-01: before a start from finished documents, the question where a repository is gives the same clone command, and the card's sentence says the repository can be cloned.
- AC-CLI-01: `kiln status` gives that command and the folder it makes. Technical design: "Command Line".

## Carried forward from Phase 1
- AC-SETUP-04: on an existing branch the repository check leaves out what the branch, its worktree and its folder mean (`existingBranch` in `src/engine/repository-check.ts`), and **Start the build** sets up no other repository. When Kiln stopped during a setup, `settleUnfinishedSetup` in `src/engine/build-setup.ts` counts a worktree git had finished as set up. On an existing branch the technical design has every unfinished entry treated as a failure instead.
- AC-SETUP-04: the `Superseded in part by:` lines on AC-SETTINGS-01 and on §Rows and When They Can Change in the Follow Your Run UI documents name only the base branches so far. Add the offer to bring the branch up to date to both.
- AC-SAME-01: the page already draws the clone command wherever a question carries one, and only the final review's check gives it (`cloneOffers` in `src/engine/repository-cloning.ts`). The card's line comes from `repositoriesStand` in `src/engine/start-card.ts`, which reads each row's needs. A start from finished documents gives its rows none yet.
- AC-SAME-01, AC-CLI-01: the Unreleased entries in `CHANGELOG.md` on the clone command and the repositories speak of the final review only. Extend them rather than adding others.
