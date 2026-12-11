# PRD: Kiln Pick Up Work Built by Hand

**Follow-on to:** [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-prd.md)

## Summary

A person can build part of a PRD by hand with the Enso Method skills and then hand the rest to Kiln, and Kiln carries on from where the work stands. When Kiln already finished a run of the PRD and the later work sits on a branch that hasn't merged, Kiln continues on that branch rather than asking for it to be merged first. Audits the person ran by hand count when they still cover the work, so Kiln's first step is the one the home screen names.

## Business Context

The Enso Method runs the same by hand as under Kiln, and people move between the two. A common case: Kiln builds and delivers a PRD, its pull request merges, and later the PRD gains more phases (a delivery audit adds completion phases, or new asks arrive). The person builds those by hand on a new branch, runs the delivery audit by hand, and then wants Kiln to run the rest: the test audit, any fixes it finds, and the pull request.

Kiln can't do that today. Opening the PRD reopens the run Kiln finished, and a finished run only looks for added phases on the base branch (AC-BACK-03), builds them on a new branch from the base (AC-BACK-04), and pushes the plan to the base first (AC-BACK-05). The later work is on none of those. Merging an unfinished build into the base branch just so Kiln can see it is the wrong answer: the work isn't done.

A second gap shows up in the same case. Kiln's run never credits audits run by hand: a PRD whose clean delivery audit was run by hand gets its delivery audit run again, even though the home screen correctly names the test audit as next (Kiln Home Next Step AC-PATH-09). The home screen should never promise a step Kiln won't take.

## Acceptance Criteria

### Continue a Finished PRD on the Branch That Holds Its Later Work

When Kiln finished a run of a PRD and later work on it sits on an unmerged branch, Kiln picks that branch up as it stands. Nothing has to be merged or pushed to the base branch first, and the run Kiln finished stays on record.

- [ ] **AC-PICKUP-01 — Opening the PRD offers to continue on the branch with the later work.** When Kiln finished a run of a PRD, the run's own branch is merged into the base branch or gone, and an unmerged branch holds work on the PRD made since (phases added after the run, built or not), opening the PRD from the home screen or with `kiln run` shows the page before anything runs with that branch selected under **Start from**. The page names the branch, says Kiln works on it as it is on this machine, commits the base branch lacks included, and says the work ends with that branch's pull request into the base branch. Every other unmerged branch holding later work on the PRD can be chosen there instead. Nothing runs until the person presses Continue.
  - Replaces in part: AC-BACK-03 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (for a finished run whose branch is merged or gone, an unmerged branch holding later work on the PRD is read, and offered under Start from)
  - Replaces in part: AC-BACK-04 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (for that later work, Continue works on its branch and ends with that branch's pull request, not a new branch from the base)
- [ ] **AC-PICKUP-02 — Nothing has to reach the base branch first.** Continuing on that branch merges nothing into the base branch, pushes nothing to it, and starts no push session for the plan.
  - Replaces in part: AC-BACK-05 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (no plan push when the later work is on its own branch)
- [ ] **AC-PICKUP-03 — Kiln builds only what is left, in order.** On that branch, every phase closed in its document stays built and is never rebuilt. Kiln builds the phases left in plan order, then runs the audits not already counted (AC-HAND-01), then opens the branch's pull request into the base branch.
- [ ] **AC-PICKUP-04 — The earlier run stays on record.** The run Kiln finished (its phases, audits, sessions and pull request) stays readable on the PRD's page as an earlier delivery. Picking up the later work never changes or removes it.
- [ ] **AC-PICKUP-05 — Work still open elsewhere is never touched.** When any worktree on this machine that has the branch checked out holds uncommitted changes, Kiln starts nothing on the branch and says which worktree and which files. It never commits, stashes, changes or discards them.

### Count Audits That Were Run by Hand

A delivery audit or test audit that the person ran by hand, and that still covers the work, is not run again. Kiln starts at the step the home screen names.

- [ ] **AC-HAND-01 — A clean audit run by hand counts while it still covers the work.** When Kiln starts or continues work on a phased PRD whose every phase is built, an audit run by hand counts as done exactly when the home screen counts it done for work built by hand (AC-PATH-09 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md`): a clean whole-PRD delivery audit that still covers the work, and a test audit whose report last ended Done after it. Kiln does not run a counted audit; it runs the first audit not counted, and opens the pull request when both count. This holds for a PRD with no earlier Kiln run as well as for later work after a finished run.
- [ ] **AC-HAND-02 — The page says which audits were run by hand.** An audit Kiln counts from work done by hand shows as Done on the PRD's page, marked as run by hand, with the date and subject of the commit that recorded it.
- [ ] **AC-HAND-03 — Home and the run agree.** For work built by hand, the step Kiln runs first after the person presses Start or Continue is the step the home screen's line named as next.

## Out of Scope

- Later work on a finished run's own branch while that branch's pull request still waits to merge: Kiln After Delivery (AC-WAIT-01) keeps it as it is.
- Audits run by hand while a Kiln run is under way, such as during a pause or a takeover: the run's record still decides them (Kiln Home Next Step AC-NEXT-03).
- A delivery audit verdict for a single phase, or one that found gaps: it never counts as the whole-PRD delivery audit.
- Merging the branch: the person merges as Kiln After Delivery has it today.
