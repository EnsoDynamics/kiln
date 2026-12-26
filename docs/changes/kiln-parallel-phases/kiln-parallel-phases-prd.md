# PRD: Kiln Parallel Phases

**Source:** The product owner's requests and decisions, 2026-12-14 and 2026-12-15, the design the owner approved on 2026-12-15, and the reply to the stakeholder review on 2026-12-16, which confirmed how an account's threshold comes down, what a stopped phase holds up, and that In parallel is offered for every plan; and the owner's request of 2026-12-16 that a build started from a terminal can be set to run in parallel.

**Changes:** how Kiln picks the next phase, how many sessions work on one PRD at once, where each works, which branches are deleted, what a stop holds up and what the header says ([Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md)), the fallback thresholds and the Accounts card of [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md), how a phase planned as needing a person runs, from [Kiln Build Preflight](../kiln-build-preflight/kiln-build-preflight-prd.md), the PRD total of [Kiln PRD Time Totals](../kiln-prd-time-totals/kiln-prd-time-totals-prd.md), where a session works and when its phase is done in a PRD with several repositories ([Kiln Multi-Repository Delivery](../kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md)), the name of a phase's last progress step ([Kiln Phase Progress Steps](../kiln-phase-progress-steps/kiln-phase-progress-steps-prd.md)), the order the phases an audit adds are built in ([Kiln Completion Audits](../kiln-completion-audits/kiln-completion-audits-prd.md)), the order the phases left are built in when a run picks up work built by hand ([Kiln Pick Up Work Built by Hand](../kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md)), where an unfinished run's plan is read ([Kiln Continue Added Phases](../kiln-continue-added-phases/kiln-continue-added-phases-prd.md)), what the other phases do while one waits for usage, and where its wait and the header show ([Kiln Usage-Limit Recovery](../kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md)), what each pause control acts on and what the header says while phases pause ([Kiln Pause Now](../kiln-pause-now/kiln-pause-now-prd.md), [Kiln Live Session Control](../kiln-live-session-control/kiln-live-session-control-prd.md)), what the run's line on the home screen says while phases run at once ([Kiln Home Status and Navigation](../kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md), [Kiln Home Next Step](../kiln-home-next-step/kiln-home-next-step-prd.md)), what a requirements run's final review offers beside Start the build ([Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md)), and what a run's detail reports ([Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-prd.md)).

**Assumptions:** [Kiln Parallel Phases assumptions](kiln-parallel-phases-assumptions.md)

**Review alongside:** [the mockups](mockups/kiln-parallel-phases.html), seventeen numbered states on one page: the choice before Start (1 to 4), a run's page with phases in parallel (5 to 12), a run one at a time (13), changing the choice during a run (14), phases on two accounts (15), a stop of the whole run while a phase runs (16), and a run reopened after Kiln restarted (17).

## Summary

Kiln builds a PRD one phase at a time. This change adds one choice to the settings for a PRD: phases run **One at a time**, which stays the default, or **In parallel**, with at most two or three at once. In parallel, Kiln starts a phase as soon as every phase it depends on is done and a place is free. It reads what each phase depends on from the phase documents, where the Enso Method already writes it.

That choice and the number are the whole setup. Each phase that may run beside another works in a worktree and branch of its own, merges its work back into the PRD's feature branch when it finishes, and its worktree is removed afterwards; the person never sets one up. Choosing In parallel shows an estimate for the plan: how many phases can run beside another, about how much less time the planned phases take, and about how many more tokens the build uses.

Some work always runs with nothing beside it: a phase planned as needing a person, a phase that merges early to a shared branch, a phase that first merges in earlier work, the preflight, each audit, each batch of test fixes and the pull request session. Phases an audit adds run in parallel like planned ones. A session that starts beside other phases on the same account hands over to its fallback earlier. A run's page shows a card for every phase in progress, and the phase plan says what each phase that hasn't started waits for.

## Business Context

A PRD takes too long to build one phase at a time: about 40 hours of continuous running for most, and 55 or more for some. Running some phases at the same time shortens that, and the owner counts it a meaningful improvement even if only a quarter of a plan's phases can run beside another. The goal is a build that ends noticeably sooner; it is not a criterion.

- **The plan already says which phases can run together.** The Enso Method's phase documents have always listed what each phase depends on, but nothing relied on those lists. The method was tightened first, on 2026-12-15: it now says exactly when one phase depends on another, when two may be built at once, and how the one that finishes second brings in the first one's work. Kiln follows those rules for which phases run together; the only rules it adds say which work runs with nothing beside it (AC-ALONE-01, AC-AUDIT-01) and that a phase whose dependency list it can't read in full waits for every phase before it (AC-START-02). Kiln writes nothing into the repository that the method doesn't, so the same plan can be run in parallel by hand. Plans split before 2026-12-15 were written under looser rules; Kiln can't tell them apart, offers In parallel for them as for any other (AC-MODE-01) and reads their lists by the same rule (AC-START-02).
- **It has to be trustworthy, or it isn't worth having.** A phase never starts before the work it depends on is in place, and running in parallel gives a run no reason to stop and ask the person that could be avoided.
- **It costs more, so it stays a choice.** Merging phases back and re-running tests uses tokens that one phase at a time doesn't, and several sessions use an account's limit faster. One at a time stays the default, and the person sees what parallel buys and costs before choosing it.
- **Setup stays as simple as it is.** The person chooses the way phases run and a number, and never thinks about worktrees.
- **One computer.** Every phase runs on the computer Kiln runs on, which is why the number stops at three.

Terms used below:

- A **phase** is a phase document with no parts of its own: one session's worth of work.
- A phase **depends on** another when the Phase dependencies section of its document names it.
- A phase is **done** when it has passed Kiln's done check (AC-MERGE-01).
- A phase **runs beside another** when its session and another phase's session of the same PRD are working at the same time. A phase **runs alone** when no other phase of the PRD may run while it holds a place (AC-ALONE-01).
- A **parallel phase** is a phase that starts while In parallel is chosen and doesn't run alone. Another phase may start beside it at any time, so it works as one that runs beside another from its start, even when it starts with nothing else running.
- A phase **holds a place** from when it starts until it is done: while it is running, paused, waiting for usage, at Needs you or interrupted (for a paused phase, STOP-002).
- A run is a **parallel run** while In parallel is chosen, or while more than one phase holds a place, as after a change to One at a time (AC-MODE-04).
- **Merging back** is a parallel phase bringing its work into the PRD's feature branch.
- **The maximum** is the number chosen under In parallel: 2 or 3.
- **The PRD's worktree** is the one worktree the PRD has today. For a PRD with several repositories, read it as the workspace and its worktrees, and a parallel phase's own worktree as its own workspace (AC-TREE-04).
- **Account**, **limit**, **threshold** and **fallback** are used as Kiln Accounts and Usage defines them.

## Acceptance Criteria

### Choose how phases run, and nothing more

A person chooses one at a time or in parallel, and two or three. That is all the setup.

- [ ] **AC-MODE-01 — The settings for a PRD offer One at a time or In parallel.** How Kiln will deliver it has a choice labelled **Phases run**, with **One at a time** and **In parallel**, on Documents found below its worktree and branch fields, and on a requirements run's final review beside **Start the build**, so a build whose requirements Kiln wrote can run in parallel from its first phase (mockup 1, MODE-002). Every PRD has One at a time until the person chooses otherwise, and the choice belongs to that PRD alone. In parallel is offered for every plan, whenever it was split, and nothing on the screen differs for a plan split before the Enso Method's dependency rules of 2026-12-15. With One at a time chosen, Kiln runs the PRD exactly as it does today until a parallel phase has started. From then until the run ends, a phase started under In parallel that still holds a place carries on as it started (AC-MODE-04), and Kiln keeps reading the plan from the PRD's feature branch and bringing the PRD's worktree up to it before each phase starts.
  - Added in refinement: after a parallel phase has started, the plan still read from the PRD's feature branch and the PRD's worktree brought up to it, until the run ends.
  - Replaces in part: AC-FINAL-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the final review also shows the Phases run choice, the number and the estimate beside Start the build; the rest remains).
  - Replaces in part: AC-RUN-01 and AC-GIT-01 in `docs/prds/kiln-v1/kiln-v1-prd.md`, and AC-HANDBACK-03 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (with One at a time chosen after a parallel phase has started, until the run ends: phases started under In parallel carry on beside one another, the plan is read from the PRD's feature branch, and the PRD's worktree is brought up to it before each phase starts; the rest remains).
  - Superseded in part by: AC-SETTINGS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (one row of three choices, with no line about worktrees; the rest remains)
  - Superseded in part by: AC-DEFAULTS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a PRD starts with the person's saved value, and with the value the criterion gives until there is one; the rest remains)
  - Superseded in part by: AC-START-03 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (also offered before a run from source material starts; the rest remains)

- [ ] **AC-MODE-02 — In parallel asks for one number: two or three.** Choosing In parallel shows **At most, at once** with **2** and **3**, and 2 chosen first (mockups 2 and 3). No other number can be chosen.
  - Superseded in part by: AC-SETTINGS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (one row of three choices, with no line about worktrees; the rest remains)

- [ ] **AC-MODE-03 — There is nothing else to set.** Running in parallel adds no other setting, before Start or after it. The person is never asked for a worktree, a folder, a branch or a threshold for a parallel phase. While In parallel is chosen, the last line of its block says that each phase that may run beside another gets a worktree of its own next to the PRD's, removed once it has merged back, and the Worktree field's help no longer says that every phase works there in turn (mockup 2).
  - Superseded in part by: AC-SETTINGS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (one row of three choices, with no line about worktrees; the rest remains)

- [ ] **AC-MODE-04 — The choice can be changed while the PRD runs.** On a run's page, Settings for this PRD shows the choice on one line, as in "One at a time" or "In parallel, up to 2 at once", with **Change** (mockups 5 and 13). Change opens the same choice and number, with the estimate for the phases that haven't started (mockup 14). A change applies to phases that haven't started: from then on Kiln starts a phase only while fewer phases than the new number hold a place (AC-START-01), One at a time counting as one. Phases that have started carry on as they started, and one that started under One at a time runs alone until it is done.
  - Superseded in part by: AC-PARALLEL-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (where the choice is shown and changed during a run, and until when; the rest remains)

- [ ] **AC-MODE-05 — A PRD saved before this change runs one at a time.** After the upgrade, every PRD and run Kiln has saved has One at a time, and a run that is underway carries on as it was.

### See what parallel buys and what it costs, before choosing it

Running in parallel saves time and spends tokens; the person sees both at a glance where they choose, as figures and a picture, not a paragraph.

- [ ] **AC-EST-01 — Choosing In parallel shows an estimate for this plan as three figures.** Under the number, headed **Estimate for this plan**, are three figures side by side in this order: **Phases**, **Time** and **Tokens**. Each is a short value with one line beneath it. Below them is a diagram of which phases run together, then the Fallback line when AC-THRESH-03 calls for it, and the worktree line of AC-MODE-03 last. Choosing the other number changes the figures, the diagram and the Fallback line at once (mockups 2 and 3).
  - Superseded in part by: AC-SETTINGS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (time and tokens beside each choice, with no count of phases, and worked out for the whole plan once no phase is left to start; the rest remains)

- [ ] **AC-EST-02 — The figures come from the plan as Kiln would run it.** Kiln lays the phases that haven't started out in groups: at each step, the phases that the rules for starting a phase (AC-START-01, AC-START-02 and AC-ALONE-01) would let run together under the chosen number, taking every phase to be the same length. The diagram shows the groups in order, each phase by its number, with the phases of one group drawn together.
  - Superseded in part by: AC-SETTINGS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (time and tokens beside each choice, with no count of phases, and worked out for the whole plan once no phase is left to start; the rest remains)

  | Figure | Says |
  |---|---|
  | Phases | How many of those phases share a group with another, and of how many, as in "6 of 8", with "can run beside another" |
  | Time | How much less time the planned phases take (EST-001), as in "Half the time" or "A third less", with the counts it comes from beneath it and that audits and delivery aren't counted, as in "8 planned phases in the time of 5. Audits and delivery not counted" |
  | Tokens | About how many more tokens the build uses, worked out for the plan at up to about 2% for each phase that merges back after another in its group, as in "Up to about 6% more", with the reason beneath it, merging phases back and re-running tests (EST-002) |

  Time is the largest of a half, a third, a quarter, a fifth and a tenth at or below the saving, else "Under a tenth less", never in hours.

- [ ] **AC-EST-03 — The estimate counts the phases in the plan only, and says so.** Phases the audits will add aren't in the plan when the estimate is made; once added, they are counted like any other. A line beside the diagram says they are counted when they are added.

- [ ] **AC-EST-04 — A plan where no phase can run beside another says so plainly.** When no group holds more than one phase, Phases reads "0 of" the count, Time and Tokens each read "No change", the diagram shows the phases one after another, and the line beside it says no planned phase can run beside another and that phases the audits add may still run together. In parallel can still be chosen (mockup 4).
  - Superseded in part by: AC-SETTINGS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (time and tokens beside each choice, with no count of phases, and worked out for the whole plan once no phase is left to start; the rest remains)

### Start each phase as soon as it safely can

In parallel, Kiln starts a phase once everything it depends on is in place, up to the number chosen, and never guesses that two phases are independent.

- [ ] **AC-START-01 — A phase starts when everything it depends on is done and a place is free.** With In parallel chosen, Kiln starts a phase, without the person, as soon as every phase it waits for (AC-START-02) is done, fewer phases than the maximum hold a place, and nothing holds it back under AC-ALONE-01, AC-AUDIT-01, AC-MODE-04 or AC-STOP-01 to AC-STOP-03. A phase skipped under a waived plan problem, or cancelled, counts as done for the phases that wait for it. When several phases can start, the earliest in plan order starts first.
  - Replaces in part: AC-RUN-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, which phase starts next and how many work on one PRD at once; one at a time is unchanged until a parallel phase has started (AC-MODE-01)).
  - Replaces in part: AC-MULTI-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a PRD with In parallel chosen moves forward up to three phases at a time; the rest remains).
  - Replaces in part: AC-PICKUP-03 in `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md` (with In parallel chosen, the phases left start by their dependencies, not one at a time in order; the rest remains).
  - Replaces in part: AC-WAIVE-04 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md` (with In parallel chosen, after a waived plan problem the phases left start by AC-START-01 and AC-START-02, not one at a time: a phase whose dependency list is broken waits for every phase before it, and a skipped phase counts as done for the phases that wait for it; the rest remains).

- [ ] **AC-START-02 — What a phase waits for comes from the phase documents alone.** Kiln doesn't look at which files phases change, and makes no judgment of its own about whether two phases are independent.

  | The phase | Waits for |
  |---|---|
  | Its Phase dependencies section names phases, and Kiln can tell for certain every one it names | Each phase it names |
  | Its Phase dependencies section says only None | Nothing |
  | It has no Phase dependencies section, or one from which Kiln can't tell for certain every phase it names | Every phase before it in the plan |
  | It is one part of a phase that was split | Also whatever the split phase waits for |
  | It names a phase that was split | Every part of that phase |

### Give each phase that may run beside another its own place to work

Two sessions can't share one working folder, so each parallel phase gets a folder and branch of its own, cleared away once no longer needed.

- [ ] **AC-TREE-01 — Each parallel phase works in a worktree and on a branch of its own.** No two running phases of a PRD share a worktree, and the person never makes or removes one. Each parallel phase works in one worktree of its own, next to the PRD's worktree and named for the PRD and the phase, on a branch of its own that starts from the PRD's feature branch as it stands when the phase starts, so the phase begins with the work of every phase it waited for. A phase that runs alone works in the PRD's worktree, as every phase does one at a time. The PRD still has one feature branch and ends in the same pull requests.
  - Replaces in part: AC-START-07 and AC-RUN-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a parallel phase has its own worktree and branch, and its session works there; the rest remains).
  - Replaces in part: AC-GIT-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, Kiln also makes a worktree and branch for each parallel phase during the run, removes them once its work has merged back, moves the PRD's worktree forward to its feature branch on origin, and brings a parallel phase's unused branch forward before its first session; the rest remains).

- [ ] **AC-TREE-02 — A parallel phase's worktree and branch are removed once its work has merged back.** Only a worktree and branch made for a parallel phase are removed, and only once their work is in the PRD's feature branch on origin. One that holds work that hasn't merged back, committed or not, stays, whatever happens to the run, and where the phase needs the person Kiln says where it is. Nothing is removed from origin, and the PRD's own worktree is kept, as today.
  - Replaces in part: AC-GIT-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a parallel phase's branch is deleted once its work has merged back; no other branch is).

- [ ] **AC-TREE-03 — A parallel phase's session knows it runs beside others.** The instructions Kiln starts or resumes a parallel phase's session with say that it runs beside other phases and follows the Enso Method's rules for working beside another session. They don't say that it works alone, or keep it out of the PRD's worktree, where the method's steps for merging back and clearing up act.
  - Added in refinement.
  - Replaces in part: AC-RUN-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a parallel phase is told it works in its own worktree and branch beside other phases and merges its work back into the feature branch; the rest remains).
  - Replaces in part: AC-SPACE-02 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (a parallel phase commits to its own branch in each repository and merges back into the feature branch; the rest remains).

- [ ] **AC-TREE-04 — In a PRD with several repositories, each parallel phase has a workspace of its own.** A parallel phase's own workspace holds its own worktree of every repository in the PRD's workspace when the phase starts, each on the phase's own branch. Its session starts and works there, can change any of those repositories as a session can today, and is told to stay inside its own workspace and the PRD's (AC-TREE-03). When it asks for a repository, Kiln adds that repository to the PRD's workspace if it isn't there yet (AC-ADD-01, AC-ADD-02), then gives the phase its own worktree of it.
  - Added in refinement.
  - Replaces in part: AC-SPACE-01, AC-SPACE-02 and AC-ADD-01 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (for a parallel phase, where its session starts, works and is told to stay, and where a repository it asks for gets its worktree; the rest remains).

### Bring each phase's work back, one at a time

A parallel phase's own session puts its work into the PRD's feature branch by the Enso Method's rule for phases built at once, the one finishing second bringing in the first's work, and Kiln checks the result.

- [ ] **AC-MERGE-01 — A parallel phase is done only when its work is in the PRD's feature branch.** Kiln's done check for the phase includes that it is closed, that nothing in its own worktree is uncommitted, and that its work is in the feature branch on origin, in every repository of the PRD. Its last progress step reads **Merge back** in place of Push, and is current from when the session starts merging back, bringing in the feature branch as it now stands, until its work is in the feature branch (mockups 5 and 7).
  - Replaces in part: AC-CHECK-01 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (for a parallel phase, Committed is judged in its own workspace, and Pushed is that the phase's work is in the PRD's feature branch on origin, in each repository; the rest remains).
  - Replaces in part: AC-PROG-01 in `docs/changes/kiln-phase-progress-steps/kiln-phase-progress-steps-prd.md` (for a parallel phase, the sixth step's name and when it starts; the rest remains).

- [ ] **AC-MERGE-02 — Each phase's own session merges its work back.** Kiln merges, commits and pushes nothing for a phase: merging back is its own session's work (AC-TREE-03), and Kiln judges the result with its done check (AC-MERGE-01).

- [ ] **AC-MERGE-03 — A merge back that can't be finished stops that phase, and loses nothing.** When a session ends without its work in the feature branch, the phase is Needs you as after any failed done check, its worktree stays (AC-TREE-02), and the other phases follow AC-STOP-01. Its Needs you page says that marking it complete keeps that worktree and starts the phases that wait for it without its work. Kiln never forces a merge, discards a phase's work, or drops another phase's change to finish one.

### Run some work with nothing beside it

Some work can't safely share the PRD with another session: a phase a person has to be there for, a phase that merges to a shared branch, a phase that first merges in earlier work, and the audits, which judge the whole PRD.

- [ ] **AC-ALONE-01 — A phase planned as needing a person, one that merges early, and one that first merges in earlier work run alone.** A phase runs alone, including while it is stopped, when its document has an Attended line or an Early merge line, or when its notes open by merging in earlier phases' work before it builds, as in "First step: merge Phase 8" (a planned preparation, AC-CONTINUE-07 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md`). While it is the earliest phase in the plan that can start, Kiln starts no other phase, and runs it as soon as every phase already started is done, one stopped at Needs you included (mockups 8 and 9).
  - Replaces in part: AC-ATTEND-04 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (with In parallel chosen, a marked phase runs alone; the rest remains).

- [ ] **AC-AUDIT-01 — Audits run alone, and the phases they add run in parallel.**

  | Work | With In parallel chosen |
  |---|---|
  | The preflight, a delivery audit, a test audit and the pull request session | Runs with nothing beside it. An audit starts only when every phase is done |
  | Phases a delivery audit or a test audit adds | Run as planned phases do (AC-START-01, AC-START-02), up to the maximum. The next audit waits for all of them (mockup 10) |
  | Batches of test fixes a test audit plans | Run one at a time, in the audit's order |

  - Replaces in part: AC-LOOP-02 in `docs/changes/kiln-completion-audits/kiln-completion-audits-prd.md` (with In parallel chosen, the phases an audit adds are built up to the maximum at once, by their dependencies, not in order; the rest remains).

- [ ] **AC-SPLIT-01 — A phase that splits itself mid-build is followed in parallel too.** With In parallel chosen, Kiln reads the plan from the PRD's feature branch, so when a running phase's session splits its phase, the parts it doesn't build join the plan in its place once the split is in that branch, and start as any phase does (AC-START-01, AC-START-02) (mockup 11).
  - Replaces in part: AC-RUN-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, the parts of a split phase start by their dependencies, not as the next unfinished phase in order; the rest remains).
  - Replaces in part: AC-RUN-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, Kiln reads the plan from the PRD's feature branch; the rest remains).
  - Replaces in part: AC-HANDBACK-03 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (with In parallel chosen, the plan is read from the PRD's feature branch; the rest remains).

### Keep the other phases going when one stops

One phase stopping shouldn't waste the others' work or hold up work that doesn't depend on it, and nothing is built on top of it until the person has dealt with it.

- [ ] **AC-STOP-01 — When one phase stops, the others carry on, and only the phases that wait for it are held.** A phase that stops is handled as it is today and keeps its place; the table says what happens around it.

  | What stopped | The other running phases | Phases that haven't started |
  |---|---|---|
  | A parallel phase needs the person | Carry on, and merge back when they finish | Start as usual (AC-START-01), apart from those that wait for the stopped phase (AC-START-02), which start once it is done |
  | A parallel phase waits for usage | Carry on; each that reaches the same limit waits as well | As above; one that Kiln's launch rules would put on the account at its limit waits for that account's usage too |
  | A phase that runs alone | None is running | None starts until it is done (AC-ALONE-01) |
  | The whole run, for a reason that isn't one phase's, such as a broken plan or a pending billing approval | Carry on, and merge back when they finish | None starts until the person has resolved it |
  | Every phase, because Kiln stopped or the computer restarted | Each is recovered as an interrupted phase is today, or paused if a Pause now was pausing it (AC-PAUSE-03) | None starts until the person resumes the run once (Kiln v1 AC-CLI-01), and then until each recovered phase is running or waiting for usage again, has stopped, or is done |

  On the Folder missing page, Start from the existing feature branch judges each phase holding a place by its own done check and resumes the rest.

  - Added in refinement: in the last row, the one resume of the run, and a recovered phase that stops again no longer holding the rest.
  - Added in refinement: a pending billing approval as a stop of the whole run.
  - Replaces in part: AC-STOP-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-AUTO-01 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (with In parallel chosen, what the other phases do when one stops or waits; one at a time is unchanged).
  - Replaces in part: AC-STOP-08 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, a stop holds only the phases that wait for the stopped phase; the rest remains).
  - Replaces in part: AC-SETUP-05 in `docs/changes/kiln-missing-worktree-recovery/kiln-missing-worktree-recovery-prd.md` (in a parallel run, Start judges and resumes every phase holding a place; the rest remains).
  - Replaces in part: AC-RUN-02 in `docs/changes/kiln-billing-safeguards/kiln-billing-safeguards-prd.md` (with In parallel chosen, a pending billing approval is a stop of the whole run: running phases carry on, no phase starts until it is resolved, and while any phase holds a place it shows on the run's card rather than as the held phase's Needs you page; the rest remains).

- [ ] **AC-STOP-02 — Each pause control acts on the run or on one phase.** In a parallel run, the controls act as the table says. Work that isn't a phase, such as an audit, keeps today's pause controls.

  | Control | Acts on |
  |---|---|
  | Pause now on the run's page, offered while it could pause a running phase now (AC-PAUSE-02) | The run: every running phase pauses now, or as soon as it can; one whose agent can't be paused, as on Codex, finishes its phase and merges back (STOP-002) |
  | The After choice, wherever it is offered | The run. While more than one phase holds a place it reads **Pause after these phases**: Kiln starts no new phase and pauses once every phase holding a place is done, one that needs the person or waits for usage included (mockups 5 and 12) |
  | Pause now on a phase's own session page or by `kiln take-over`, a message, a reply, Resume, and taking a phase over in a terminal | That phase |
  | Cancel, wherever it is shown, until the stop (AC-PAUSE-04) | The Pause now it belongs to. Cancelling the run's Pause now lets every phase it was pausing that hasn't stopped carry on; a phase paused by its own Pause now stays paused |

  The run's pausing panel names a phase that will finish first, and why, in place of the line about closing the lid. The stop comes when every phase the pause acts on has stopped or is done.

  - Added in refinement: in the After row, every phase holding a place, one that needs the person or waits for usage included, in place of every running phase.
  - Added in refinement: in the Cancel row, only the phases the run's Pause now was pausing carry on; a phase paused by its own Pause now stays paused.
  - Replaces in part: AC-PAUSE-01 to AC-PAUSE-04 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (in a parallel run, what each control acts on, how the run's Pause now works, and the After choice's label, **Pause after these phases**; the rest remains), and the Running Codex session row of AC-LIVE-02 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (in a parallel run, for the run's Pause now).
  - Replaces in part: AC-VIEW-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-LIVE-03 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (in a parallel run, the end-of-activity pause starts no new phase and holds once every phase holding a place is done; the rest remains).
  - Replaces in part: AC-LIMIT-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (while more than one phase holds a place, one phase's usage wait doesn't withhold the After choice or its Cancel; the rest remains).

- [ ] **AC-STOP-03 — Only a pause of the run holds the other phases.** In a parallel run, a phase paused on its own, or taken over in a terminal, holds up only the phases that wait for it (STOP-002). While another phase is running or can start, its pausing panel says the others carry on in place of the line about closing the lid; if none is, the panel is today's. The run's Pause now holds the run as today's pause holds one activity (AC-TAKE-01), until the person hands back any phase holding a place, however it came to rest, or cancels the pause (STOP-002). On the Folder missing page, Start from the existing feature branch also ends the run's Pause now and hands back the phases it paused; a phase paused or taken over on its own stays paused.
  - Replaces in part: AC-TAKE-01 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md`, and AC-PAUSE-02 and AC-PAUSE-03 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (in a parallel run, what a pause of one phase holds, its panel's line, and what ends the run's hold; the rest remains).
  - Replaces in part: AC-SAFE-03 in `docs/changes/kiln-missing-worktree-recovery/kiln-missing-worktree-recovery-prd.md` (in a parallel run, Start from the existing feature branch ends the run's Pause now and hands back the phases it paused; a phase paused or taken over on its own stays paused; the rest remains).
  - Superseded in part by: AC-PAUSE-03 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (one press also resumes every phase the run's pause stopped; the rest remains)

### Hand over to a fallback earlier when phases run in parallel

Several sessions on one account use its limit faster, and a phase moves to a fallback only before it starts, so a session starting beside others on its account hands over sooner.

- [ ] **AC-THRESH-01 — An account's threshold comes down 5 points for each other phase on it.** With In parallel chosen and fallbacks used at a threshold, an account's figure is its agent's own threshold less 5 points for each phase of the PRD on it beyond the first, never below 1:

  | Figure | Counts the phases on it |
  |---|---|
  | Its **threshold in force** | Now; a phase holding a place is on its session's account, running or not |
  | What a session Kiln starts is measured against, on each account it considers | Once that session has started there: its agent's own with no other phase there, as for a phase that runs alone, an audit, or a session on a fallback no phase is on. Of two phases that can start together, the first is counted without the second |

  With One at a time or another fallback setting, on Model defaults and in other PRDs, each agent's own threshold stands.
  - Replaces in part: AC-THRESH-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (with In parallel chosen, the figure each choice is measured against; the rest remains).

- [ ] **AC-THRESH-02 — The Accounts card marks the threshold in force, and places the next activity by the figure it would meet.** With In parallel chosen, the card uses these figures (mockups 5 to 12 and 15):
  - Superseded in part by: AC-ACCOUNTS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (whether an account is close to or past its mark is judged by the figure the next work would meet, not the one in force now; the rest remains)

  | On the Accounts card | Uses |
  |---|---|
  | The mark, and whether the account is close to or past its threshold (Accounts and Usage AC-NEXT-01, AC-NEXT-02, AC-NEXT-03) | Its threshold in force now (AC-THRESH-01) |
  | The line beneath its limits | The rule at the number chosen, as in "Falls back at 90% while two phases are in progress on it · 95% for one", and the figure in force while more phases are on it than that number allows (AC-MODE-04) |
  | Where the next activity will start (AC-NEXT-02) | On each account considered, the figure it would meet beside the phases on it that needn't be done before it starts (AC-START-01), no more of them than the number chosen allows beside it. Below the mark, AC-NEXT-02's line names that figure |
  | The threshold named for a session already started on another account (AC-NEXT-03, AC-THRESH-04) | The figure it met, as in "Phase 4 started on Codex: Weekly was past the 90% it met"; row 1 says whether the account is past |

  - Replaces in part: AC-NEXT-01, AC-NEXT-02, AC-NEXT-03 and AC-THRESH-04 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (with In parallel chosen, which threshold is marked, compared and named; the rest remains).

- [ ] **AC-CARD-01 — The Accounts card shows every account a phase is on.** While more than one phase holds a place, whatever the choice, the tags, the order and the first entry's line are as the table says (mockups 5, 6, 12 and 15).
  - Superseded in part by: AC-ACCOUNTS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (what an entry shows before **Show every limit** is pressed, and where an account the PRD doesn't use is listed; the rest remains)
  - Superseded in part by: AC-ACCOUNTS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (how the line is worded, when it first shows and which entry has it; the rest remains)

  | On the Accounts card | Shows |
  |---|---|
  | The tag of an account that a phase holding a place is on | In use now, or, while more than one phase is on it, how many, as in "In use by 2 phases" |
  | The order of the entries | Those accounts first, the one most phases are on leading, and on a tie the one the earliest phase in plan order is on; then the rest, tagged and ordered for the next activity (AC-ACCT-02) |
  | The first entry's line about what happens next (AC-NEXT-02) | What happens to the next activity: the one Kiln would start first if a place were free now, else the earliest in plan order that hasn't started |

  - Replaces in part: AC-ACCT-02 and AC-NEXT-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (while more than one phase holds a place, the tags and order of the entries and the first entry's line; the rest remains).

- [ ] **AC-THRESH-03 — The settings say how the threshold comes down, before Start.** While In parallel is chosen and fallbacks are used at a threshold, the In parallel block has a line labelled **Fallback** giving AC-THRESH-01's rule at the chosen number, with the figures when every agent the run uses has the same threshold, as in "At 90% of a limit while two phases are in progress on an account, 95% with one" (mockups 2 and 3). With any other fallback setting the block has no such line.
  - Superseded by: AC-SETTINGS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the Accounts card gives the figures, AC-ACCOUNTS-01)

### See every running phase on a run's page

The page shows every phase working, and the plan says why each phase that hasn't started is waiting.

- [ ] **AC-PAGE-01 — Each phase in progress has its own card.** While more than one phase holds a place, a run's page shows one current-phase card for each, in plan order, side by side where the page is wide enough and one above another where it isn't. Each card shows what today's page shows for one phase in the same state, with its progress steps, its own **Control live session** link and that state's actions; the card of a phase waiting for usage holds the waiting screen's facts and actions (AC-LIMIT-01 to AC-LIMIT-04), saying action is required while the run's pause, a pending billing approval or the restart review holds it (AC-LIMIT-02) (mockups 5, 6, 12 and 17). After Kiln restarts, while phases wait for the one **Resume Kiln** (Kiln v1 AC-CLI-01), a card for the run above the phases' cards lists each phase it resumes and what it does, with **Resume Kiln** (mockup 17). While the whole run is stopped for a reason that isn't one phase's (AC-STOP-01) and any phase holds a place, a card for the run sits above the card of every phase that holds a place and shows what today's Needs you page shows for that stop: the problem found or the billing decision asked for, **Check again**, and any waiver today's page offers for it; when more than one such stop stands, the one card shows each (mockup 16). While no phase holds a place, today's Needs you page shows that stop, as it does today.
  - Added in refinement: the card for a stop of the whole run, a pending billing approval on it, and each such stop when more than one stands.
  - Added in refinement: a pending billing approval as a hold that makes a waiting phase's card say action is required.
  - Added in refinement: the restart review's card, and the restart review as a hold that makes a waiting phase's card say action is required.
  - Replaces in part: AC-LIMIT-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (while more than one phase holds a place, a phase waiting for usage has its facts and actions on its card, not a screen of its own; the rest remains).
  - Replaces in part: AC-WATCH-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` (while more than one phase holds a place, one card for each, side by side or stacked, in place of the one full-width panel; a card for the run above them during a stop of the whole run while any phase holds a place, and after a restart while phases wait for Resume Kiln; what each phase's card holds remains).
  - Replaces in part: AC-LIMIT-02 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (a waiting phase's card says action is required while the run's pause, a pending billing approval or the restart review holds it; the rest remains).
  - Replaces in part: AC-RUN-03 in `docs/changes/kiln-billing-safeguards/kiln-billing-safeguards-prd.md` and AC-AUTO-02 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (in a parallel run, the run's pause or a pending billing approval holds every waiting phase's automatic resume, whatever that phase's own agent or billing; the rest remains).
  - Superseded in part by: AC-NOW-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (what a card holds, and **Watch the session** in place of **Control live session**; the rest remains)
  - Superseded in part by: AC-STOP-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a stop of the whole run and a pull request waiting for the person have a command; the rest remains)
  - Superseded in part by: AC-STOP-03 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (for a phase plan or a feature branch, the same card shows when no phase is in progress; the rest remains)

- [ ] **AC-PAGE-02 — A phase bringing in another's work says so.** While a phase is at Merge back and another phase has merged back since it started, its card names the phases whose work it is bringing in and says it re-runs the tests before it merges back (mockup 7).

- [ ] **AC-PAGE-03 — The header says how many phases are running and what comes next.** While more than one phase holds a place, the state row reads as today's for the first of these states that any of them is in:
  - Superseded in part by: AC-RETRY-02 in `docs/changes/kiln-run-it-again/kiln-run-it-again-prd.md` (while a failed launch's process is still running, that phase counts as a session Kiln can't confirm; the rest remains).
  - Superseded in part by: AC-PARALLEL-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (what comes next stands over the cards, not beside the state, with the maximum on the button there, and the state names the phases running, not how many; the rest remains)

  1. Needs the person
  2. Interrupted
  3. Running
  4. Pausing, including a phase a Pause now waits for
  5. Paused
  6. Waiting for usage

  It names the phases in that state, as in "Paused in phases 3 and 4", or, when more than one is running, says how many, as in "Implementing 2 phases". The run's line on the home screen and Kiln's line in the terminal say the same. On the home screen, Running now names the phases being implemented, as in `implement-from-requirements` "Phases 3 and 4", each outlined on the track, then the skill of the step the phase plan marks Next (PAGE-001).

  With In parallel chosen, while any phase holds a place, the line beside the state row adds the maximum, as in "up to 2 at once", and the first row below that applies; the run's line on the home screen and Kiln's line in the terminal add the same.

  While any phase holds a place, a stop of the whole run (AC-STOP-01) counts as Needs the person, ahead of any phase's: the state row names the stop and when it stopped, as in "The phase plan doesn't read · Stopped 10:12 AM" (mockup 16).

  | When | The line adds |
  |---|---|
  | The whole run is stopped | "Nothing new starts until it is resolved" (mockup 16) |
  | Phases wait for one that needs the person | Which, as in "phases 5 and 7 wait for phase 3" (mockup 12) |
  | A phase that runs alone holds a place or can start next | Which, as in "phase 5 runs alone" (mockups 8 and 9) |
  | A phase can start, and every place is held | Which, as in "phase 6 starts when one finishes" (mockups 5 and 14) |
  | Otherwise | "Nothing else can start yet" (mockup 6) |

  - Added in refinement: a stop of the whole run in the state row and the line.
  - Added in refinement: the line's additions while one phase holds a place, not only while more than one does.
  - Replaces in part: AC-WATCH-02 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-LIMIT-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md`, and AC-PAUSE-03 and AC-PAUSE-05 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (while more than one phase holds a place, which state the header shows and which phases it names; while any phase holds a place, a stop of the whole run shown first as Needs the person, naming the stop and when it stopped; and, with In parallel chosen, the line's additions while any phase holds a place).
  - Replaces in part: AC-START-09 in `docs/prds/kiln-v1/kiln-v1-prd.md` (while more than one phase holds a place, the terminal's account of where the PRD stands, and, with In parallel chosen, the line's additions while any phase holds a place; the rest remains).
  - Replaces in part: AC-GROUP-03 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (while more than one phase holds a place, the working line's words follow the run's header, and, with In parallel chosen, the line's additions while any phase holds a place; the rest remains).
  - Replaces in part: AC-GROUP-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` and AC-LINE-04 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (while more than one phase holds a place, a Needs you or paused line names the phases in that state, or the stop of the whole run, as the run's header does, and, with In parallel chosen, adds the line's additions while any phase holds a place; the rest remains).
  - Replaces in part: AC-NEXT-04 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (while more than one phase holds a place, the step it is on names the phases being implemented, as in "Phases 3 and 4", each of them is outlined on the track, and the step that follows is the one the run's page marks Next; the rest remains).

- [ ] **AC-PAGE-04 — The phase plan says what each phase that hasn't started waits for.** With In parallel chosen, a phase that hasn't started has the line of the first row below that applies to it. A phase that runs alone, started or not, also has a **Runs alone** tag and why: it merges early, naming the branch; it merges in earlier work, naming the phases, as in "merges in phase 8"; it was planned as needing the person; or it started under One at a time (mockups 8 and 9). Every other running phase's row reads as a running phase's row does today.
  - Superseded in part by: AC-PLAN-03 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (also before the build, and which rows say **Next**; the rest remains)

  | A phase that hasn't started and | Its row says |
  |---|---|
  | Waits for phases that aren't done | Which, as in "After phase 3" or "After phases 3 and 4", and why when one of them is stopped, as in "After phase 3, which needs you"; for a split phase, which part (mockups 5, 11 and 12) |
  | Can start, and the whole run is stopped, paused or set to pause (AC-STOP-01 to AC-STOP-03), or the account it would start on is at its limit | What it waits on |
  | Runs alone, and can start | That it waits for the phases already started |
  | Can start, and a phase that runs alone holds a place or is about to | Which phase it follows, and that it runs alone (mockup 8) |
  | Can start, and every place is held | That it starts when a phase in progress finishes; the earliest such phase is marked Next (mockup 5) |

  - Replaces in part: AC-WATCH-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, the line on each phase that hasn't started, the Runs alone tag, and Next also marking the earliest phase waiting for a free place; the rest remains).

- [ ] **AC-PAGE-05 — The PRD total counts time on the clock once.** While phases run at the same time, the PRD total's running time counts each stretch of time once, however many sessions were working in it. Each phase's row keeps its own time.
  - Replaces in part: AC-TOTAL-02 in `docs/changes/kiln-prd-time-totals/kiln-prd-time-totals-prd.md` (time in which several sessions worked at once is counted once in the running total; the rest remains).

### See and name phases from a terminal

A script or a chat bot sees every phase in progress, and says which phase a command is for.

- [ ] **AC-CLI-01 — Status lists every phase in progress, and a command says which phase it means.** `kiln status` and a run's detail report the run's state as the page's header does (AC-PAGE-03), the choice and the maximum, every phase that holds a place as today's report for one phase, its controls' availability included, and what each phase that hasn't started waits for. Every command that acts on one phase names the phase when more than one holds a place; given none, it changes nothing and lists the phases it can act on now. While the whole run is stopped for a reason that isn't one phase's (AC-STOP-01), a command that resolves a stop, given no phase, acts on that stop. The command that changes a PRD's settings shows and sets the choice and the number. It sets them at a requirements run's final review too, so a build started from a terminal with `kiln start-build` runs as chosen from its first phase.
  - Added in refinement: a command given no phase acts on a stop of the whole run.
  - Added 2026-12-16, at the owner's request: the settings command sets the choice and the number at a requirements run's final review, before `kiln start-build`.
  - Replaces in part: AC-SEE-02 and AC-ACT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (a run's detail reports the choice and the maximum, every phase holding a place with its controls' availability, what each phase that hasn't started waits for, and the run's state, a stop of the whole run included, as the page's header does; the rest remains).
  - Replaces in part: AC-ACT-04 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (a command acting on one phase also names the phase while more than one holds a place; the rest remains).

### Explain it where people install Kiln

- [ ] **AC-GUIDE-01 — The public guide describes running phases in parallel.** Kiln's installation and usage documentation, and its command line guide, describe the choice and the number, what the estimate shows, that parallel uses more tokens, which work runs alone, the worktrees each parallel phase gets and when they are removed, how an account's threshold comes down, what the other phases do when one stops or is paused, how a command names a phase, and that the settings command sets the choice and the number at a requirements run's final review, before a build is started from a terminal. They also say that a plan split before the Enso Method's dependency rules of 2026-12-15 may leave a dependency unlisted, and that the method's phase-split can re-check its lists before In parallel is chosen.
  - Added 2026-12-16, at the owner's request: the settings command at a requirements run's final review.

## Design to Build

The mockups start from a prototype the owner approved on 2026-12-15. The owner worked through the settings for a PRD with In parallel chosen, above all the estimate, which was reworked at the owner's request to be seen at a glance. The run's page was drawn to show where the design sits and was approved with the rest, without being walked through state by state. Seven states are added that the prototype didn't draw: a phase planned as needing the person (9), a phase that split mid-build (11), a phase that needs the person while another runs (12), changing the choice during a run (14), phases on two accounts (15), a stop of the whole run while a phase runs (16), and a run reopened after Kiln restarted (17).

**Design.** These are built in the mockups' arrangement, on the screens named:

- The Phases run choice, the At most, at once choice, and the In parallel block in this order: the three figures (Phases, Time, Tokens), the diagram with its line, the Fallback line, the worktree line. In How Kiln will deliver it on Documents found (mockups 1 to 4) and on a requirements run's final review, beside Start the build (MODE-002), and where the choice is changed during a run (mockup 14).
- On a run's page (mockups 5 to 13, 15 to 17), where each new part sits, not how it is arranged inside: one card for each phase in progress, side by side above the phase plan; the card for a stop of the whole run, above the phases' cards; the restart review's card, above the phases' cards; the line on the card of a phase bringing in another's work; the header's count and what comes next; the line on the row of each phase that hasn't started, and the Runs alone tag; the Accounts entry's tag and threshold line; the Phases run line in Settings for this PRD; and the Pause card's After label.

**Context.** These stay as Kiln has them:

- On Documents found and the final review: everything outside the Phases run choice and its block, including the worktree and branch fields apart from the Worktree field's help.
- On a run's page: how each part above is arranged inside and worded, which follows Kiln's existing cards and rows; what each current-phase card holds apart from the Merge back step's name and the bringing-in line; the phase plan's rows apart from the lines and tag above; the Needs you actions; the rest of the Accounts card; and every card the mockups don't draw.
- Kiln's colors, type and the style of its controls.

Every phase, time, percentage, account and model in the mockups is invented, and the plan in the diagram is an example. The owner approved the labels as drawn but not their final wording: a label may be reworded in the build so long as it says the same thing.

## Out of Scope

- More than three phases at once.
- Running phases on more than one computer.
- Checking that a plan's dependency lists are right, telling when a plan was split, or working out which phases are independent any other way. Kiln trusts the phase documents as written, whenever the plan was split (AC-MODE-01, AC-START-02).
- Any change to an Enso Method skill. Kiln follows the method's rules for building two phases at once as published.
- Keeping phases apart outside git: dev server ports, local databases, test records. The sessions follow the method's rule for work that runs beside another session, and Kiln adds nothing of its own (AC-TREE-03).
- Running a test audit's batches of test fixes in parallel. The method's test audit doesn't say which batches can run together (AC-AUDIT-01).
- Running an audit beside a phase or beside another audit.
- A threshold the person sets for running in parallel (AC-THRESH-01).
- A default for every PRD. The choice is made for each PRD.
- A limit across PRDs. Several PRDs can still run at once, and each PRD's number is its own (SCOPE-002).
- The requirements stages. They run one at a time, as today.
- Measuring what a parallel build saved or cost against the estimate.
