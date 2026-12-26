# PRD: Kiln Pick Up Work Built by Hand

**Closed:** 2026-12-12

**Follow-on to:** [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-prd.md)

**Assumptions:** [Kiln Pick Up Work Built by Hand assumptions](kiln-pick-up-work-built-by-hand-assumptions.md)

## Summary

A person can build part of a PRD by hand with the Enso Method skills and then hand the rest to Kiln, and Kiln carries on from where the work stands. When the later work sits on a branch that hasn't merged, whether or not Kiln already finished a run of the PRD, Kiln continues on that branch rather than asking for it to be merged first. The two audits that close a PRD, the delivery audit (a check that every acceptance criterion is built) and the test audit (a check that the tests prove each one), count when the person ran them by hand and they still cover the work, so Kiln's first step is the one the home screen names.

## Business Context

The Enso Method runs the same by hand as under Kiln, and people move between the two. A common case: Kiln builds and delivers a PRD, its pull request merges, and later the PRD gains more phases (a delivery audit adds completion phases, or new asks arrive). The person builds those by hand on a new branch, runs the delivery audit by hand, and then wants Kiln to run the rest: the test audit, any fixes it finds, and the pull request.

Kiln can't do that today. Opening the PRD reopens the run Kiln finished, and a finished run only looks for added phases on the base branch (AC-BACK-03 in Kiln After Delivery), builds them on a new branch from the base (AC-BACK-04 there), and pushes the plan to the base first (AC-BACK-05 there). The later work is on none of those. Merging an unfinished build into the base branch just so Kiln can see it is the wrong answer: the work isn't done.

A second gap shows up in the same case. Kiln's run never credits audits run by hand: a PRD whose clean delivery audit was run by hand gets its delivery audit run again, even though the home screen correctly names the test audit as next (Kiln Home Next Step AC-PATH-09). The home screen should never promise a step Kiln won't take.

Kiln stays an optional add-on to the method: to credit work done by hand it reads only records the method already writes, and it writes nothing new into the repository.

## Acceptance Criteria

### Continue on the Branch That Holds the Later Work

**Later work** on a PRD is commits to the PRD's folder that the base branch lacks, such as phases added since a run or closed by hand. When it sits on an unmerged branch, Kiln picks that branch up as it stands, local commits included. On a finished run's page, only a branch that adds or changes one of the PRD's phase documents holds later work (RULE-001). Amended criteria, a `Superseded by:` line or an audit record alone doesn't count: the home screen still shows what the base branch holds, and the page stays as Kiln After Delivery has it.

- [ ] **AC-PICKUP-01 — Opening a finished PRD offers to continue on the branch with the later work.** When Kiln finished a run of a PRD, its delivery no longer waits to merge (AC-WAIT-01 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md`), the run's work is merged into the base branch or its branch is gone, and an unmerged branch holds later work on the PRD, the run's own included when it gained that work after its merge, opening the PRD from the home screen or with `kiln run` shows the finished run's page with **Start from**, selected as AC-PICKUP-06 says. With such a branch selected, the page lists the phases added since the run, each as closed on that branch or left to build. When the branch changed the phase plan but added no phase, the heading says so instead of giving a count, and the page lists the phase documents changed there. The page says Kiln works on the branch as it is on this machine and pushes it to origin, commits not yet there included (AC-FROM-04 in Kiln Run Restart), and that the work ends with that branch's pull request into the base branch. Continue reads **Continue with N phases**, counting the phases left, or, when every one is closed there, names the step it goes on to, such as **Continue with the test audit** or **Continue with the pull request**. Nothing runs until the person presses it.
  - Replaces in part: AC-BACK-01, AC-BACK-03 and AC-BACK-04 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (for a finished run whose work is merged or whose branch is gone, the offer reads the selected branch, heads the panel with the count of phases added since the run, or says the phase plan changed when none was, lists them, closed there or not, and shows with none left; Continue ends with that branch's pull request)
  - Replaces in part: AC-OFFER-02 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (with no phase left to build on that branch, Continue names the step it goes on to; a branch that changed the phase plan without adding a phase gets the offer, not “No new phases found”)
  - Replaces in part: AC-FIND-03 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (for a branch holding later work, the panel's count includes phases added since the run and already closed there; Continue counts only those left)
- [ ] **AC-PICKUP-06 — Kiln selects the branch the home screen reads.** Under **Start from**, on Documents found for a PRD Kiln never ran and on a finished run's page, the selection follows the table. Every other unmerged branch holding later work can be chosen instead, and so, on a finished run's page whose base branch holds unfinished phases, can a new branch from the base. A branch holding later work, selected or chosen, follows Documents found's rules for a branch that already exists (AC-FROM-03 to AC-FROM-06 in Kiln Run Restart).

  | The home screen's line for the PRD reads | Selected under Start from |
  |---|---|
  | An unmerged branch holding later work | That branch |
  | The base branch, on a finished run's page | A new branch from the base, with Kiln After Delivery's offer as it is (AC-BACK-03 to AC-BACK-05) |
  | The base branch, on Documents found | As today (AC-FROM-01) |

  - Added in refinement.
  - Replaces in part: AC-BEGIN-08 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the branch the home screen's line reads is selected, not the newest holding the PRD's documents; when that line reads the base branch, AC-FROM-01 decides, even with an unmerged branch holding them)
  - Replaces in part: AC-DONE-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a run's work also counts as merged when Kiln confirmed its pull request merged, by any merge method, and the base branch holds that merge; commits added to its branch after that merge count only when they add or change a phase document)
  - Replaces in part: AC-OFFER-03 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (with a branch holding later work selected, AC-FROM-06 in Kiln Run Restart decides which changes since the page was drawn pause Continue; the rest, such as new commits on the base branch, don't, but a press whose early-merge permission no longer matches the refreshed offer is still refused)
- [ ] **AC-PICKUP-02 — Nothing has to reach the base branch first.** Continuing on a branch holding later work merges nothing into the base branch, pushes nothing to it, and starts no push session for the plan.
  - Replaces in part: AC-BACK-05 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (no plan push when the later work is on its own branch)
- [ ] **AC-PICKUP-03 — Kiln builds only what is left, in order.** On that branch, a phase closed there before Continue counts as done before the run, on the checks AC-DEV-03 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` applies, and is never rebuilt, as on Documents found (AC-FROM-02 in Kiln Run Restart). Kiln builds the phases left in plan order, runs the audits not counted (AC-HAND-01), then opens the branch's pull request into the base branch. The earlier run stays on record as a continuation keeps it (AC-CONTINUE-01 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md`).
  - Replaces in part: AC-CONTINUE-06 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (the continuation works on the branch holding the later work, not a fresh branch from the current base)
  - Replaces in part: AC-CONTINUE-01 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (on a branch holding later work, a Closed line there is enough to count a phase completed elsewhere as done)
  - Superseded in part by: AC-START-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (with In parallel chosen, the phases left start by their dependencies, not one at a time in order; the rest remains).

AC-PICKUP-04 and AC-PICKUP-05 are retired: AC-PICKUP-03 and AC-PICKUP-06 name the existing rules that replace them.

- [ ] **AC-PICKUP-07 — A finished run's commands do the same.** `kiln continue-with-phases` continues as Continue does, on the branch the page has selected, and can be given another branch from the Start from list. `kiln status` reports in text and JSON what the page shows: the branches under Start from with the one selected, the phases closed on it, and each audit counted as run by hand with its commit (AC-HAND-02).
  - Added in refinement.
  - Replaces in part: AC-BOT-01 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (the command continues on the branch holding later work and pushes no plan)
  - Replaces in part: AC-BOT-02 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (`kiln status` also reports the Start from choice and audits run by hand)

### Count Audits That Were Run by Hand

AC-HAND-01 says when an audit run by hand counts, and AC-HAND-03 where Kiln starts.

- [ ] **AC-HAND-01 — A clean audit run by hand counts while it still covers the work.** When the person presses Start on Documents found or Continue on a finished run's page, and every phase is built on the branch Kiln will work on, an audit run by hand counts as done exactly when AC-PATH-09 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` counts it done for work Kiln holds no run of, read on that branch (in short, AC-PATH-09 counts a clean whole-PRD delivery audit with no phase added or covered work changed since, and a test audit whose report last ended Done after it). To credit them Kiln reads only what the method already writes: the delivery audit's commit whose subject says `delivery audit complete (whole PRD)` and the Status line of the test audit's `test-audit.md`, besides the branch's history and phase documents, and writes nothing into the repository to record them. Uncommitted files outside the PRD's folder don't stop an audit from counting, and a counted audit doesn't cover them. Once one is committed during the run, it is a change since the audit, and Kiln runs a fresh delivery audit before final completion, as for any later change. Kiln does not run a counted audit: after the preflight it runs the first audit not counted, and opens the pull request when both count.
  - Replaces in part: AC-AUDIT-01, AC-AUDIT-03, AC-AUDIT-04 and AC-TEST-01 in `docs/changes/kiln-completion-audits/kiln-completion-audits-prd.md` (a counted audit run by hand is not run again, so a completed plan goes on without it; it needs no audit record of Kiln's and stands as a current audit before final completion)
  - Replaces in part: AC-NEUTRAL-01 in `docs/changes/kiln-method-neutral-audits/kiln-method-neutral-audits-prd.md` (a counted audit run by hand has no Kiln report)
  - Replaces in part: AC-NEUTRAL-02 in `docs/changes/kiln-method-neutral-audits/kiln-method-neutral-audits-prd.md` (to count an audit run by hand, Kiln reads the Status line of `test-audit.md`; it still checks nothing about how the audit was done)
  - Replaces in part: AC-NEUTRAL-07 in `docs/changes/kiln-method-neutral-audits/kiln-method-neutral-audits-prd.md` (an audit run by hand counts with commits not yet pushed and with uncommitted files outside the PRD's folder)
  - Replaces in part: AC-CONTINUE-05 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (a continuation's audits may be counted audits run by hand that cover the revised work)
  - Replaces in part: AC-FROM-02 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (with every phase closed, Start goes on to the first audit not counted)
  - Replaces in part: AC-PREFLIGHT-01 and AC-PREFLIGHT-08 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (the preflight runs on any Continue label, including one naming the next step; with every phase closed, the Preflight row sits above the first audit not counted, or above the pull request when both count)
  - Superseded in part by: AC-PLAN-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (with every phase closed, the Preflight row is still first in Phases, not above the first audit still to run or the pull request; the rest remains)
- [ ] **AC-HAND-02 — The page says which audits were run by hand.** An audit Kiln counts from work done by hand shows as Done on the PRD's page, marked as run by hand, with the date and subject of the commit that recorded it. The pull request's description, the finished page and `kiln status` say it was run by hand where they give its loops. An audit whose loop limit is 0 shows as skipped instead (AC-ZERO-03 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md`).
  - Replaces in part: AC-MODELS-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the row of an audit counted from work done by hand says it was run by hand in place of its choices; the rest remains)
  - Replaces in part: AC-PICK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (the same, in place of a model choice or **No model recorded**; the rest remains)
  - Replaces in part: AC-MAX-01 in `docs/changes/kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-prd.md` (the loops used say an audit was run by hand, with any loops Kiln ran after it; the rest remains)
- [ ] **AC-HAND-03 — Home and the run agree.** When the home screen's line for the PRD names a phase or an audit as next, and the person presses Start or Continue with the branch that line reads selected, the first phase or audit Kiln runs after the preflight is that step. An audit whose loop limit is 0 stays skipped (AC-ZERO-02 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md`): Kiln passes over it to the step after it. A line that names no step, such as **Next step unknown** (AC-NEXT-07 in Kiln Home Next Step), asks nothing of this criterion. Nor does a line naming a phase the finished run completed whose document has no Closed line: Continue never rebuilds it (AC-BACK-01 in Kiln After Delivery), and the line moves on once the document is closed.
  - Replaces in part: AC-PATH-09 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (in a run Kiln holds, an audit the run counted from work done by hand is also done, while it still covers the work; on a finished run's own branch, once every phase is built and one was added since the run, the audits are read as for work Kiln holds no run of, and one turned off stays Skipped)

## Out of Scope

- Later work on any branch while the finished run's delivery still waits to merge, even with the run's own branch gone: Kiln After Delivery (AC-WAIT-01) keeps that page as it is.
- Audits run by hand while a Kiln run is under way, such as during a pause or a takeover, and a run carried on with Resume: the run's record still decides them (Kiln Home Next Step AC-NEXT-03).
- A delivery audit verdict for a single phase, or one that found gaps: it never counts as the whole-PRD delivery audit.
- Merging the branch: the person merges as Kiln After Delivery has it today.
- Choosing Start from on Documents found from the command line, which Kiln Run Restart doesn't offer.
