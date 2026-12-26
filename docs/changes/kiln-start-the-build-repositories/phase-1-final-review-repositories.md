# Phase 1: Choose and settle every repository at the final review

**Closed:** 2026-12-26

**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — relevant sections: "The Repository Check" (all but what it says of an existing branch), "A Branch Name Already in Use", "The Start Card" (all but **A start from finished documents** and the pause for a changed branch), "Starting the Build" (all but what it says of an existing branch), "Interfaces" ("HTTP" and "Snapshot", all but what Phase 2 names), "Data Models", "Changes to Earlier Designs" (Multi-Repo Delivery's §Named after Start; Find Repositories Anywhere's §Asking Before Start, §The answer and §After Start; both Requirements Stages pointers; Follow Your Run UI's §The Start Card, §The Review Tab and §Rows and When They Can Change)
**Model tier:** demanding — AC-TAKEN-02 requires that the rename command loses no commit when origin's copy of the branch and the checkout's differ, or someone pushes after Kiln looked (concurrent work; lost records)

## Summary
When a run that started from source material reaches its final review, the page lists every repository the phase plan names, lets the person choose the branch each one starts from and merges back into, and says what any of them still needs before the build can start. **Start the build** then sets all of them up at once from those branches, and a setup that stops partway can be finished with another press.

## Acceptance criteria covered
AC-LIST-01, AC-LIST-02, AC-LIST-03, AC-LIST-04, AC-CARD-01, AC-CARD-02, AC-HOLD-01, AC-HOLD-02, AC-HOLD-03, AC-HOLD-04, AC-TAKEN-01, AC-TAKEN-02, AC-TAKEN-03, AC-SETUP-01, AC-SETUP-02, AC-SETUP-03, AC-PLAN-01, AC-PLAN-02

## Out of scope for this phase
All in Phase 2: reading and setting up a branch that already exists, with the offer to bring it up to date that AC-LIST-01's `Replaces in part` line mentions; what a changed base branch does to a permission to merge; the same additions before a start from finished documents; the commands, the status fields and the guides. Mockup states 4.2, 5.1 and 5.2.

## Phase dependencies
None.

## Carried forward from stakeholder feedback, 2026-12-26
- AC-HOLD-03 and AC-HOLD-01: a repository that isn't on this computer comes with the whole command that clones it, the folder it makes and **Check again**, not only advice to clone it, and the card's sentence says it can be cloned. Technical design: "What the Person Can Change", **Cloning**.

## Phase-specific notes
- Until Phase 2, a run on an existing branch gets the list, the card's line and the needs about a repository's checkout, origin and base branch. **Start the build** leaves its other repositories to be added before their phase, as today.
- Phase 2 adds its fields to the record schema this phase takes, since nothing is released between the two.
