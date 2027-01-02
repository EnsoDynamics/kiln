# PRD: Kiln Follow Your Run UI

**Source:** The product owner's requests from 2026-12-15 to 2026-12-22, and the design the owner approved on 2026-12-22.

**Changes:** how a run is started, shown, paused, stopped and merged ([Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md), [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md), [Kiln Run Restart](../kiln-run-restart/kiln-run-restart-prd.md), [Kiln Pause Now](../kiln-pause-now/kiln-pause-now-prd.md), [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-prd.md)); where models are chosen and how accounts show ([Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md)); how phases at once are chosen and shown ([Kiln Parallel Phases](../kiln-parallel-phases/kiln-parallel-phases-prd.md)); and what a PRD's settings start from ([Kiln Deliver When Audit Loops Run Out](../kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md)). Each criterion names every earlier one it changes, in these PRDs and others.

**Assumptions:** [Kiln Follow Your Run UI assumptions](kiln-follow-your-run-ui-assumptions.md)

**Review alongside:** [the mockups](mockups/kiln-follow-your-run-ui.html), 52 numbered states in one file, picked from the strip at the top: a new PRD (1.1 to 1.5), the stakeholder reviews (2.1 to 2.5), finished documents (3.1 to 3.4), a run under way (4.1 to 4.11), stops and pauses (5.1 to 5.9), sessions and choices during a run (6.1 to 6.9), and the merge (7.1 to 7.9).

## Summary

The pages a person uses to start a PRD, answer its reviews and watch Kiln build it become one design. However a run starts, one bar at the top shows the whole way from the requirements to the merge, and the same Plan, Models and Settings tabs hold the same choices in the same places until the pull request is merged.

While Kiln works, each card shows what the agent last said, what it is running now, and the agent and model it runs on. A stop says what Kiln needs and gives a terminal command that goes on from there. The merge shows its work like any other part of the run, beside what GitHub itself says about the pull request.

Three things are new: a person can save most of a PRD's settings as their defaults, the merge page reads the pull request's checks from GitHub, and every choice is offered before the PRD is written. Nearly everything else is what Kiln does today, arranged so that a person can find it.

## Business Context

These pages grew one feature at a time, and each part was designed on its own. For the people who use them:

- **There is no view of the whole way.** The requirements and the build are one journey, and nothing shows how far along it a PRD is.
- **The current work is hard to follow.** Its card shows a line of output, not what the agent is saying, and a merge looks as if nothing is happening.
- **What matters is hard to find.** Building phases at once sits behind a small link, and the link to a closer view of the session is called Control live session.
- **The choices depend on how a run starts.** Starting from source material leaves out several that starting from finished documents offers.

What matters most to the product owner is a PRD's settings, and that the same choices stand in the same places wherever a run starts and however far it has got. The goal is that a person can tell at a glance, without scrolling, how far a PRD has got, what each phase in progress is doing and on which model, and how close the account is to its fallback, and that they start a run knowing which models and settings it will use.

Kiln stays an optional way to run the Enso Method: this change adds no step to the method and writes nothing into a repository that the method doesn't.

Terms used below:

- **The start page** is where a person starts a run and answers a stakeholder review. **The run page** shows a run from its start to its merge. **The session page** is a closer view of one session.
- Work is **in progress** from when it starts until it is done: while it is running, paused, waiting for usage, interrupted or stopped for the person.
- A **stop** is a point where Kiln can't go on without the person. When **the whole run is stopped**, nothing new starts until it is resolved.
- **The build is over** once the session that opens the final pull request starts. Until then an audit can still run and add phases.
- A **kind of work** is a row of the Models tab. Its **first choice** and **fallbacks** are the agents Kiln runs it on, in that order. A **fallback mark** is how much of a limit can be used before new work goes to the next fallback, as [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md) and [Kiln Parallel Phases](../kiln-parallel-phases/kiln-parallel-phases-prd.md) work it out.
- **The person's defaults** are the models and settings a new PRD starts with. Until a person saves their own, they are the ones Kiln comes with.
- **Done before Kiln** marks what was finished, or passed over, before Kiln's run began. What an earlier run of Kiln's did on the same PRD reads **Done**.
- The **base branch** is the branch a pull request merges into; in the mockups it is develop.

## Acceptance Criteria

### See How Far the PRD Has Got

One bar across the top shows the whole way from the requirements to the merge: what is done, what is happening now and what is still to come.

- [ ] **AC-JOURNEY-01 — One bar shows the whole way, on every page of a PRD.** The start page, the run page and the session page show the same bar under the PRD's name and state, headed **Overall progress for this PRD**, with four equal parts: Requirements, Phases, Audits and Merge. It is the same whichever way the run started. Beside its heading are the PRD's running time, its waiting time and when it started, or **Not started yet** (mockups 1.1, 3.1, 4.5, 6.3 and 7.5).
  - Replaces: AC-TOTAL-04 in `docs/changes/kiln-prd-time-totals/kiln-prd-time-totals-prd.md`.
  - Replaces in part: AC-TOTAL-01 in `docs/changes/kiln-prd-time-totals/kiln-prd-time-totals-prd.md` (the totals stand beside the bar's heading, on the session page too, with when the PRD started even once it is complete; the rest remains).

- [ ] **AC-JOURNEY-02 — Each part of the bar says where it stands.** Pressing one opens the Plan tab at its section.

  | Part | Before it starts | While it is under way |
  |---|---|---|
  | Requirements | How many stages, as in "9 stages" | "2 of 9 done" |
  | Phases | "Planned at the end of requirements", then "8 planned" | "3 of 8 done" |
  | Audits | Which will run, as in "Delivery audit, then test audit", or **Skipped** | The audit that is running, or what is being built or fixed because of one, as in "Building 3 phases the audit added" |
  | Merge | "Merges by itself" while Kiln will merge it without the person, otherwise "Final pull request" (mockup 7.7) | The same |

  Until Kiln has the list of stages, Requirements says **Reading the plan** while Kiln reads it and **Plan not read yet** otherwise. Once stages have run, it gives how many are done instead, as in "2 done". When the requirements were begun by hand, it keeps saying how many stages there are until Kiln's first session has found where the PRD stands.

  A part that is over says **Done** and how long it took, or **Done before Kiln** (mockups 3.1, 4.10 and 7.1).

- [ ] **AC-JOURNEY-03 — A marker names what is happening now.** The bar fills as the PRD's work is done, not with time. A marker at the end of the fill names what is in progress or waited for, and its state, as in "Now · phases 3 and 4", "Needs you · phase 3" or "Paused · before phase 4"; pressing it goes to that work's card (mockups 4.5, 5.1 and 5.9). During a run the fill never gets shorter, even when a phase is split or an audit adds phases (mockup 4.10). When a delivered PRD goes on with new phases, the bar, the plan and the tabs show a run under way again.

- [ ] **AC-JOURNEY-04 — The header says the state and what comes next.** Beside the state, as in "Running phases 3 and 4", it says what Kiln is waiting for the person to do. When that is nothing, it says where the run next stops for them, what starts next, or that nothing is needed from them (mockups 2.4, 4.5, 7.1 and 7.3). Before the start it says what the run starts from. After the merge it names the branch the work went into and, for a pull request, says when (mockups 1.1 and 7.5). A requirements stage is named by its number (mockup 4.2), and a run that waits for the person at a review or its pull request reads **Needs you**. The run's line on the home screen and in the terminal names a state as the header does, except that the home screen keeps **Waiting for your review** and **Ready to merge**.
  - Replaces in part: AC-WATCH-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (how a state is named, and what stands beside it: the bar and the cards give the count of phases done, when a phase stopped and Complete's times instead; the rest remains).
  - Replaces in part: AC-STAGE-03 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (in the header, a running stage is named by its number, and a review the run waits at reads **Needs you** and is named beside the state; the rest remains).
  - Replaces in part: AC-WAIT-02, AC-MERGE-07 and AC-MERGE-11 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` and AC-GROUP-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a run whose pull request waits for the person, or was closed without merging, reads **Needs you** in the header, not **PR ready for review**, also when a check has found new phases; the rest remains).
  - Replaces in part: AC-GROUP-03 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a working line names the phase or stage as the run's header does, as in "Running phase 3"; the rest remains).
  - Replaces in part: AC-STOP-05 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` and AC-MAX-01 in `docs/changes/kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-prd.md` (at a stop the header reads **Needs you**, not the latest audit loop, and a phase an audit added is named like any other; the rest remains).
  - Replaces in part: AC-OFFER-01 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (while a pull request still waits for the person, the header reads **Needs you**; the rest remains).

### Start Every Run From One Page

A new PRD, a stakeholder review and documents that are already finished all start from the same page, with every choice on it.

- [ ] **AC-START-01 — One page starts every run.** Source material, requirements already begun, the early and the final stakeholder review, and finished documents, including a branch on which some phases are already built, use the start page: the tabs on the left, a card with the start button on the right, and the Accounts card under it. While the two sit side by side, the start card stays in view as the page scrolls (mockups 1.1, 2.1, 2.5 and 3.1).
  - Replaces in part: AC-BEGIN-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a PRD whose phase plan is already written starts from this page; the rest remains).

- [ ] **AC-START-02 — Plan, Models and Settings are the same three tabs, in that order.** A run that hasn't started opens on Models. At a review, a **Review** tab comes after the three and is the one that opens, so the others never move (mockup 2.1). On the run page the tabs are below the cards, and Plan opens (mockup 4.5).

- [ ] **AC-START-03 — Every choice is offered before anything runs.** The start page offers everything on the Models and Settings tabs whichever way the run starts, and the run uses what was chosen through to its merge. At a review, all of it can still be changed except what AC-MODELS-04 and AC-SETTINGS-01 say is over or fixed (mockups 1.1, 1.3 and 2.2).
  - Replaces in part: AC-MODE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md`, AC-MERGE-10 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md`, AC-PERMIT-01 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` and AC-AUTO-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (each is also offered before a run from source material starts; the rest remains).
  - Replaces in part: AC-BEGIN-06 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (before Start, the person can also choose the base branch, the worktree and a feature branch that already exists; the rest remains).

- [ ] **AC-START-04 — The start card sums up what the run will use.** It asks the person to look over the models and settings first. For models it says that they are the person's defaults, how many changes this PRD's Models tab has, or the one model it uses for everything. For settings it says how many phases at once, with the time that saves once the phases are planned; the most audit loops; any step that is turned off; where Kiln waits for the person; and, when early merges are allowed, that Kiln may merge during the build. **Change models** and **Change settings** open those tabs; the link for the open tab isn't shown, and nothing else on the card moves (mockups 1.1 to 1.3).
  - Superseded in part by: AC-CARD-01 in `docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md` (the card gains **Repositories** for a PRD in several repositories; the rest remains).

  | Starting from | The card's heading | Its button |
  |---|---|---|
  | Source material | Ready to start? | Start the requirements |
  | Requirements already begun | Ready to start? The card also says where the PRD stands, as today | Continue the requirements |
  | The early review | Happy with it? | Continue to the technical design |
  | The final review | Happy with it? | Start the build |
  | Finished documents | Ready to build? | Start the build |

  - Replaces in part: AC-FROM-02 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (with some phases already built, the button reads **Start the build**, not **Start at Phase N**, and the card says how many phases are built and which one the build starts with; the rest remains).

- [ ] **AC-START-05 — The pages no longer list what starting lets Kiln do.** The list leaves the start page, the settings, the page of a stop and the offer to go on with new phases. The README keeps it (AC-GUIDE-01), and each choice that lets Kiln merge says what it allows where it is made (AC-SETTINGS-04).
  - Replaces in part: AC-START-08 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-PRS-04 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md`, AC-FROM-04 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md`, AC-DISPLAY-01 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` and AC-MERGE-08 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (where a person reads what Kiln may do; what Kiln may do is unchanged).

- [ ] **AC-START-06 — For finished documents, the start card says what Kiln checked.** It says that every check passed, counts the criteria, phases and open assumptions, and lists the documents on request. It holds the tick that they have been through requirements refinement, and the start button waits for it (mockup 3.1).
  - Replaces in part: AC-START-04 and AC-START-05 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the start card's counts, list and tick, with the phases in the Plan tab, take the place of What Kiln found and its explanation of the tick; the rest remains).
  - Replaces in part: AC-DIRTY-03 in `docs/changes/kiln-start-uncommitted-files/kiln-start-uncommitted-files-prd.md` and AC-REPO-03 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (one line says that every check passed, in place of a row for each; the rest remains).

- [ ] **AC-START-07 — Whatever holds a start back is said on the start card.** A check that fails, requirements that finished without a phase plan, a repository or checkout to choose, an agent that isn't ready and that the run can't start without, separate charges to accept, or a branch that can't be used is shown there with what settles it. The button can't be pressed until nothing is left (mockup 3.3).
  - Replaces in part: AC-RESET-04 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (after a reset, a check that fails is on the start card with **Check again**, in place of the note to reload; the rest remains).

### Read the Review and Answer It

At a stakeholder review the start page shows what there is to read and takes the person's answer.

- [ ] **AC-REVIEW-01 — The Review tab holds what there is to read and the ways to answer.** It links to the stakeholder review, with how many assumptions are still open and since when it has been ready. At the final review it also links to the technical design overview, when there is one (mockup 2.1). Under them the person can send feedback, or change the documents in a terminal with the command there and then press **Recheck the documents**, as today. The early review is the same page without the overview, and says the person sees the review again at the end (mockup 2.5).
  - Replaces in part: AC-FINAL-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the links and the ways to answer are in the Review tab, the phase plan is in the Plan tab, and the start button is on the start card; the rest remains).

- [ ] **AC-REVIEW-02 — Feedback says what happens once it is worked in.** It is sent with a choice of what comes next. While a session works it in, that session's card stands at the top of the Review tab, as AC-NOW-02 gives it for one thing in progress, above what was sent and what comes next (mockup 2.4).

  | | The early review | The final review |
  |---|---|---|
  | The choice | **Show me this review again**, or **Go on to the technical design** | **Show me this review again**, or **Go on to the build** |
  | Chosen at first, as today | Going on | The review again |
  | While the feedback is worked in | It can't be changed, as today | It can be changed, also with the start button, which reads **Start when my feedback is in** |

  - Replaces in part: AC-FINAL-03 and AC-EARLY-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (both reviews offer the same two choices, where what comes next is shown and how each button is worded are as the mockups draw them, and the start card's button takes the place of **Nothing to change**; the rest remains).

### Choose the Models

One tab holds every model a PRD uses, before the run and during it.

- [ ] **AC-MODELS-01 — The Models tab holds every model a PRD uses.** It offers **By kind of work** or **One for everything**. By kind of work, eight kinds stand in three groups, each with a first choice and up to two fallbacks that name their own provider, model and effort (mockup 1.1).

  | Group | Kinds of work |
  |---|---|
  | Requirements | Requirements stages, Refining the design |
  | Building the phases | Demanding, Standard, Mechanical |
  | Checks and delivery | Preflight, Audits, Final pull request |

  Below them the tab says when to use a fallback: **Never**, **Near a usage limit**, with one percentage for each provider the table names, or **Always**.
  - Replaces: AC-MODELS-01 and AC-MODELS-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md`.
  - Replaces in part: AC-DEFAULTS-02, AC-THRESH-01 and AC-NAME-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md`, and AC-MODE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the groups, the names of the choices, and one percentage for each provider the table names, not for each agent installed; the rest remains).
  - Replaces in part: AC-DEFAULT-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (the table is also on each PRD's Models tab; the rest remains).

- [ ] **AC-MODELS-02 — A choice is changed where it stands.** Pressing one opens its provider, model and effort beneath its row. Each provider shows how much of its limit is used. One the row already uses says which position it holds and can't be picked again. A fallback can be removed, and an empty one filled (mockup 1.2).

- [ ] **AC-MODELS-03 — Picking a provider starts on the model Kiln recommends from it.** Picking Claude Code or Codex for a kind of work starts on the model and effort Kiln's own defaults give that provider for that work, not on the first model in its list. Antigravity CLI and Cursor CLI start as they do today.

- [ ] **AC-MODELS-04 — A kind of work that is over keeps its row.** Once nothing left can run on it, its row is marked **Done**, or **Done before Kiln**, and can't be changed (mockups 3.1 and 6.5). The row stays in view when **One for everything** is chosen. The three kinds of phase and Audits are over only when the build is over. The Preflight row can be changed again while going on would run another preflight, as after a pause between phases (mockup 5.9). The Final pull request row can be changed until the merge starts, and then says **Running now** (mockup 7.9).
  - Replaces in part: AC-MODE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` and AC-DEFAULTS-05 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (rows for work that is over stay in view beside the one model; the rest remains).
  - Replaces in part: AC-ROW-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` and AC-SPLIT-01 in `docs/changes/kiln-preflight-and-pull-request-models/kiln-preflight-and-pull-request-models-prd.md` (the pull request's row is named **Final pull request**, and can be changed until the merge starts; the rest remains).

- [ ] **AC-MODELS-05 — The table keeps its shape at every width.** Each choice shows its provider on one line and its model with the effort on the next, and the three choices in a row are the same height. As the tab narrows, the name of the work moves from beside its choices to above them before any name has to wrap; narrower still, each choice takes a full line of its own, labeled First choice, Fallback 1 or Fallback 2. The change follows the tab's own width, not the window's (mockup 1.1, narrowed).

- [ ] **AC-MODELS-06 — Model defaults sets the person's defaults, and nothing about one PRD.** It has the Models tab's groups, rows and names, every account in full, and **Restore Kiln's defaults**. **Open Model defaults** on the Models tab leads to it, and its way back leads to that tab. The page says in one line whether that PRD follows the defaults or has choices of its own, as today (mockup 6.9). Everything that sent a person to this page to change one PRD's models sends them to its Models tab instead.
  - Replaces: AC-VIEW-05 and AC-VIEW-06 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the page always shows the person's defaults).
  - Replaces in part: AC-VIEW-01, AC-VIEW-02, AC-VIEW-03, AC-VIEW-04 and AC-VIEW-08 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md`, and AC-SAVE-05 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the page has no switch to one PRD: a PRD's own choices are made, shown and given up on its Models tab; the rest remains).
  - Replaces in part: AC-VIEW-07 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a PRD comes to follow the defaults again on its Models tab, where a row that is over counts only if the person changed it on that PRD; the rest remains).
  - Replaces in part: AC-DEFAULTS-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (no panel stands above the Accounts card, and each entry says its place among the choices; the rest remains).
  - Replaces in part: AC-MODELS-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (one PRD's audit models are changed on its Models tab, not on Model defaults; the rest remains).

### Change Any Setting in One Place

Every setting of a PRD stands in a row of its own on one tab.

- [ ] **AC-SETTINGS-01 — Every setting has its own row, and none is folded away.** Each row has a name and one line saying what it does. A change made during a run applies to what hasn't started. A row that can't be changed stays in its place and says why, as in **Done**, **Set when the run started** or **Waiting for you now** (mockups 1.3, 2.2, 3.2, 6.6 and 7.8).
  - Superseded in part by: AC-LIST-01 in `docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md` (at the final review and while its feedback is worked in, the **Branch** row's list holds every repository the plan names, and the person can still change a base branch not yet fixed and the offer to bring an existing branch up to date; the rest remains).

  | Row | Choices | Can be changed until |
  |---|---|---|
  | Early stakeholder review | Wait for me, Carry on without me | The PRD's refinement is done |
  | Final stakeholder review | None: it always waits | |
  | Final pull request | Wait for me, Merge automatically | The pull request is open |
  | How many phases to build at once | One at a time, Up to 2 at once, Up to 3 at once | The build is over |
  | Extra steps in each phase | Deliverable review, Test hardening, Refactor pass, each on or off | The build is over |
  | Allow early merges | On or off | The build is over |
  | Max delivery audit loops, Max test audit loops | A number, where 0 skips the audit, and never below the loops already run | The build is over |
  | Resume after a usage limit, Keep this computer awake | On or off, which applies at once. Keep this computer awake isn't shown on a cloud server, as today | The merge starts |
  | Branch | A new branch or one that exists, its base branch and its worktree. With several repositories, a base branch for each and the workspace folder (mockup 3.4) | The run starts |

  When a delivered PRD offers to go on with new phases, the rows those phases use can be changed before the person accepts, here and on the Models tab. Early stakeholder review and Branch stay fixed. **Allow early merges** is off until the new phases have started, and can be changed from then on; the offer itself asks for any early merge it needs, as today.

  - Replaces in part: AC-WATCH-07, AC-VIEW-08 and AC-KEEP-06 in `docs/prds/kiln-v1/kiln-v1-prd.md`, and AC-AUTO-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (the settings are shown and changed in this tab, and none can be changed once the merge starts; the rest remains).
  - Replaces in part: AC-STEPS-05 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md`, AC-PERMIT-04 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` and AC-CHOICE-02 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` (none of these can be changed once the build is over; the rest remains).
  - Replaces in part: AC-STEPS-01 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md` (the optional steps are one row, without the steps that always run; the rest remains).
  - Replaces in part: AC-EARLY-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (**Wait for me at the early review** becomes the row **Early stakeholder review**, with its two choices and the line under it as the mockups draw them; the rest remains).
  - Replaces in part: AC-MERGE-10 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (**Auto merge when done** becomes the row **Final pull request**, with its two choices and the line under it as the mockups draw them. The row no longer names the model a merge would run on, and the choice can change again while new phases are offered; the rest remains).
  - Replaces in part: AC-START-06 in `docs/prds/kiln-v1/kiln-v1-prd.md` (when pushes happen is no longer shown; the rest remains).

- [ ] **AC-SETTINGS-02 — Each number of phases at once says what it saves and what it costs.** Beside each choice stand the time it saves and the tokens it adds, worked out for the phases that haven't started as AC-EST-02 in [Kiln Parallel Phases](../kiln-parallel-phases/kiln-parallel-phases-prd.md) does, or for the whole plan once none are left. With 2 or 3 chosen, a diagram shows which phases would run together. One line says that the audits and the merge aren't counted and that more at once reaches a usage limit sooner. Where no two of the phases can run together, a choice says **No change** (mockups 2.2, 6.2 and 7.8).
  - Replaces: AC-THRESH-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (the Accounts card gives the figures, AC-ACCOUNTS-01).
  - Replaces in part: AC-MODE-01, AC-MODE-02 and AC-MODE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (one row of three choices, with no line about worktrees; the rest remains).
  - Replaces in part: AC-EST-01, AC-EST-02 and AC-EST-04 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (time and tokens beside each choice, with no count of phases, and worked out for the whole plan once no phase is left to start; the rest remains).

- [ ] **AC-SETTINGS-03 — Before the phases are planned, the row says the most each number can do.** Up to 2 reads as little as half the time and up to 6% more tokens; Up to 3 reads as little as a third of the time and up to 8% more tokens. They are worked out for a plan of six phases that can all run together, and a line says so. It adds that many plans can't run any phases together, that the audits and the merge aren't counted, and that the PRD's own figures show once its phases are planned (mockups 1.3 and 6.1).

- [ ] **AC-SETTINGS-04 — Letting Kiln merge asks once, under its own row.** Choosing **Merge automatically** or turning on **Allow early merges** asks first, naming the base branch in each repository and saying that a merge may start a deployment. It asks the same way before a run and during it. Once the build has started, the question for **Allow early merges** covers the repositories Kiln has set up by then, and a phase that needs an early merge into another one stops and asks. Turning either off asks nothing (mockup 1.3, once either is pressed).
  - Replaces in part: AC-PERMIT-02 and AC-DISPLAY-01 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md`, and AC-MERGE-10 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (before a run starts, the question names the branches in place of a summary that is always shown; the rest remains).

### Keep a Choice for This PRD or for Every New One

A choice belongs to the PRD it is made on until the person makes it one of their defaults.

- [ ] **AC-DEFAULTS-01 — A change is saved as it is made, for this PRD only.** There is no Save button; a Cursor CLI choice is saved once its model is picked. A line at the top of the Models and Settings tabs says how each stands, leaving out the **Branch** row, which every PRD sets for itself (mockups 1.1, 1.2, 7.8 and 7.9).

  | When | The line reads |
  |---|---|
  | Nothing on the tab differs from how every new PRD starts | "These are your defaults. A change saves right away, for this PRD only." |
  | Something does | "Saved for this PRD only." |
  | The tab was just saved as the defaults | "Saved as your defaults.", and which PRDs they reach |
  | The pull request is open or merged, and no new phases are offered | "What this PRD ran with.", and until the merge starts "What the merge uses can still change." |

  - Replaces in part: AC-VIEW-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a choice in the table is saved at each pick, not when **Done** is pressed; the rest remains).

- [ ] **AC-DEFAULTS-02 — A PRD's choices can become the person's defaults, or go back to them.** **Save as my defaults** and **Go back to my defaults** stand beside that line, each for its own tab, once something that can be saved differs, until the pull request is open and again while new phases are offered (mockup 1.2). Going back changes only the rows that can still be changed. A row that can no longer be changed counts as different, and is saved, only if the person changed it on this PRD and hasn't saved or gone back since. While **One for everything** is chosen, only that choice and its one model count on the Models tab, because the rows' own choices aren't in use. Saved settings have no page of their own: a new PRD's Settings tab shows them, and saving from a PRD's tab changes them (DEFAULTS-003).
  - Replaces in part: AC-CHOICE-01 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md`, AC-ZERO-01 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md`, AC-MODE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md`, AC-EARLY-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`, AC-KEEP-06 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-AUTO-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (a PRD starts with the person's saved value, and with the value the criterion gives until there is one; the rest remains).

- [ ] **AC-DEFAULTS-03 — Saved defaults reach PRDs without choices of their own.** On each tab, a PRD follows the person's defaults until they change something there that can be saved. It then keeps that whole tab as it is until a change made on that PRD, or a row there being over, leaves nothing that can be saved counting as different (AC-DEFAULTS-02), as after **Go back to my defaults**. A change to the defaults made elsewhere doesn't end this. Saved models reach every PRD that follows them, from the next thing it starts, as today. Saved settings reach only the ones that haven't started (DEFAULTS-001).

- [ ] **AC-DEFAULTS-04 — Some settings are chosen on each PRD, and no default holds them.** Saving leaves out Branch and what the table lists. Going back leaves them alone too, but turns an audit set to 0 back on. On the Settings tab, each one in the table says how every new PRD starts (mockup 1.3, and 1.5 with that tab open).

  | Setting | Every new PRD starts with |
  |---|---|
  | Final pull request | **Wait for me** (DEFAULTS-002) |
  | Extra steps in each phase | All three on |
  | Allow early merges | Off |
  | An audit limit of 0 | The number of loops the person last saved, or 4 until there is one (DEFAULTS-005) |

### Follow the Plan

The plan has the same four sections before a run, during it and at the merge.

- [ ] **AC-PLAN-01 — Requirements, Phases, Audits and Merge are the plan's four sections, and they never move.** Preflight is the first row of Phases and stays one row if it runs again, and Merge has one row for opening the final pull request and merging it. For finished documents, Requirements lists the method's stages when Kiln has already read them, and otherwise has one row, **Requirements**. Either way they are marked **Done before Kiln**. When the requirements were begun by hand, the stages already behind the PRD when Kiln's first session finds where it stands keep their rows, marked the same way. A section is open until everything in it is done; Requirements is also closed at the final review. A person can open or close any of them (mockups 1.4, 2.3, 4.5, 5.9 and 7.1).
  - Replaces in part: AC-WATCH-01 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-PREFLIGHT-08 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` and AC-RUN-01 in `docs/changes/kiln-completion-audits/kiln-completion-audits-prd.md` (where a row stands, and that Preflight stays one row; the rest remains).
  - Replaces in part: AC-PLAN-01 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the stages stand in a section, and the build has sections of its own in place of one row; the rest remains).
  - Replaces in part: AC-MERGE-05 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (the merge shares one row with the final pull request; the rest remains).
  - Replaces in part: AC-PR-04 and AC-PR-05 in `docs/prds/kiln-v1/kiln-v1-prd.md`, and AC-PRS-03 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (one Merge row, there from the start, in place of a row for the pull-request session; the rest remains).
  - Replaces in part: AC-HAND-01 in `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md` (with every phase closed, the Preflight row is still first in Phases, not above the first audit still to run or the pull request; the rest remains).

- [ ] **AC-PLAN-02 — Every row says what it runs on.** A row that hasn't started shows its provider, model and effort with **Change**, which opens the Models tab's editor beneath it. When usage would send the next phase to a fallback, its row shows that fallback. Once a row has started, what it runs on stays in the same place, without **Change** (mockups 1.4, 2.3 and 4.11).

  A model chosen on a row of the plan is kept apart from the Models tab's choices:

  - The row is marked **Changed by you**, until **Use the model from the Models tab**, in the same editor, gives the choice up.
  - A change on either audit's row reaches every audit that hasn't started.
  - Preflight, the audits and the final pull request each have a row on the Models tab for the same work. Picking a first choice there gives up the one made on the plan, so the later choice wins.
  - **Save as my defaults** and **Go back to my defaults** leave it alone, and neither the line at the top of the Models tab nor the start card counts it.

  - Replaces in part: AC-MODELS-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (an audit's row has **Change** before a run starts too, and its editor can give the choice up; the rest remains).
  - Replaces in part: AC-SPLIT-01 in `docs/changes/kiln-preflight-and-pull-request-models/kiln-preflight-and-pull-request-models-prd.md` (picking the row's first choice on the PRD's Models tab also undoes a choice made on the plan; the rest remains).
  - Replaces in part: AC-FALLBACK-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` and AC-ROUTE-04 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (the next row shows the fallback in place of the first choice; the rest remains).
  - Replaces in part: AC-BILL-05 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` and AC-PICK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a row shows the one choice it runs on, without its fallbacks or the words **Will run on**, **Running on** and **Ran on**; the rest remains).
  - Replaces in part: AC-PICK-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` and AC-MODE-02 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (**Use the default** reads **Use the model from the Models tab** and stands in the row's editor; the rest remains).

- [ ] **AC-PLAN-03 — A phase that hasn't started says what it waits for.** With 2 or 3 at once chosen, its row says so from the moment the phases are planned, before the build as well as during it (mockup 2.3). No row says **Next** while the run is paused, stopped or waiting to be resumed, or while everything in progress needs the person (mockups 5.3 to 5.5 and 5.8).
  - Replaces in part: AC-PAGE-04 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (also before the build, and which rows say **Next**; the rest remains).
  - Replaces in part: AC-WATCH-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (no row says **Next** while the run is paused; the rest remains).

- [ ] **AC-PLAN-04 — What is different about a row is said on it.**

  | The row | What it says, or where it stands |
  |---|---|
  | A stakeholder review or final pull request at which Kiln will stop | **Waits for you**, until Kiln gets there (mockup 1.4) |
  | An audit with no loops | **Skipped**, in its place (mockup 1.5) |
  | A phase an audit added | It stands under Audits, below the audit that added it, so Phases stays complete (mockup 4.10) |
  | A phase that runs alone | **Runs alone** and why (mockup 4.9). The time and token figures count it that way |
  | Work marked done with a check waived | What was waived (AC-WAIVE-02) |

- [ ] **AC-PLAN-05 — A phase says what it delivers when asked.** Every phase's plan row, before and during a run, and the card of a phase on the run page have **Summary** beside the phase's name. It is closed until the person presses it ([mockup](mockups/kiln-phase-summary.html)).
  - Open, it shows the Summary section of the phase's own document, in the document's words, and **Read the phase document**, which opens the whole document in a panel over the page. Closing the panel leaves the person where they were.
  - It is the document as it stands when **Summary** is pressed.
  - A document with no Summary section, or an empty one, says **This phase’s document has no summary.** and can still be opened.
  - A document Kiln can't find or read says so, in the summary's place.

### See What Is Happening Now

The cards at the top of the run page say what each agent is doing, in its own words.

- [ ] **AC-NOW-01 — A card leads with what the agent last said.** It shows the agent's last message and how long ago that was, then the command it is running and for how long. Command output never shows on a card, except on a stopped card whose session left no message and no question, which shows the session's last lines of output. A strip names the agent, model, effort and running time, and a phase's steps show which one it is on (mockups 4.1, 4.2, 4.4, 4.5 and 4.8).
  - Replaces in part: AC-WATCH-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-PROG-02 in `docs/changes/kiln-phase-progress-steps/kiln-phase-progress-steps-prd.md` (the last message and the running command, shown from when it starts, in place of the latest lines of output; the rest remains).

- [ ] **AC-NOW-02 — One thing in progress has a large card, and phases at once have a card each, side by side.** Both have the last message, the running command, the strip, the steps, a message field and **Watch the session** (mockups 4.3 to 4.6). They differ as the table says.

  | | One thing in progress | Phases at once |
  |---|---|---|
  | The agent's last three actions | On the card | Not shown |
  | Pause | On the card | **Pause the run**, over the cards |

  - Replaces in part: AC-PAGE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (what a card holds, and **Watch the session** in place of **Control live session**; the rest remains).

- [ ] **AC-NOW-03 — What matters most shows without scrolling.** While a run goes on by itself with one thing or two phases in progress, the run page opens with three things on screen: the bar, the limits of the account in use, and each card down to the agent's last message. That holds in page areas of 1,280 by 900 and 1,050 by 1,120 pixels. A smaller window, a third phase or a second account may need a scroll. Where the limits don't fit beside the cards, they stand under them (mockups 4.4 to 4.7, VIEW-001).

### Run Phases at Once From the Same Page

How many phases run at once is chosen and read where the phases are.

- [ ] **AC-PARALLEL-01 — How many phases run at once is changed over the cards.** From the first requirements stage until the build is over, a button over the cards names the current choice in the start card's words, as in **Up to 2 phases at once**. It opens the Settings tab's choice in place, and a change in one shows in the other (mockups 4.1, 6.1 and 6.2).
  - Replaces in part: AC-MODE-04 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (where the choice is shown and changed during a run, and until when; the rest remains).

- [ ] **AC-PARALLEL-02 — A heading over the cards says how many phases are in progress and what comes next.** It says when all of them are paused or to be resumed. Beside it is what starts next and when, or what is held up and by what, as in "Phase 6 starts when one finishes" or "Phases 5 and 7 wait for phase 3" (mockups 4.5, 4.9, 5.1, 5.4 and 5.8).
  - Replaces in part: AC-PAGE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (what comes next stands over the cards, not beside the state, with the maximum on the button there, and the state names the phases running, not how many; the rest remains).

### Pause and Go On

Pausing says what it does before it is chosen, and one press goes on from it.

- [ ] **AC-PAUSE-01 — Pause explains its two choices, and choosing one acts at once.** **Pause**, or **Pause the run** when phases run at once, opens **Pause now** and a pause after what is in progress, as in **Pause after these phases**. A line says what each does or, for a session Kiln can't stop at once, such as one on Codex, what happens instead. There is no further question (mockup 6.8).
  - Replaces in part: AC-PAUSE-01 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (where the choices open and how they are worded; the rest remains).

- [ ] **AC-PAUSE-02 — A pause can be taken back until it takes hold.** It takes hold once everything it acts on has stopped or is done. While it waits for what is in progress to finish, the page says what that is, with **Pause now** and **Keep going instead** (mockup 6.8, once it is set). While Kiln is stopping what runs, the page says what has stopped and what is still finishing, as on Codex, with **Cancel** (mockup 4.7, once **Pause now** is pressed).
  - Replaces in part: AC-PAUSE-03 and AC-PAUSE-04 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (how the page words a pause that hasn't taken hold; the rest remains).
  - Replaces in part: AC-LIVE-04 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (how a pause that waits for work to finish is worded, and **Keep going instead** as its cancel; the rest remains).
  - Replaces in part: AC-LIMIT-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (a pause that hasn't taken hold can be taken back while its work waits for usage; the rest remains).

- [ ] **AC-PAUSE-03 — One press goes on with everything a pause stopped.** Once a pause has taken hold, the page says that nothing is running and that the conversations are kept. **Resume them all**, over the cards, goes on with every phase it stopped. Each card can resume its own phase alone as soon as that phase has stopped, with a note to the agent if the person wants (mockup 5.8). When the run was paused with nothing in progress, the next phase's card says why nothing is running and has **Resume** (mockup 5.9).
  - Replaces in part: AC-STOP-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (one press also resumes every phase the run's pause stopped; the rest remains).
  - Replaces in part: AC-PAUSE-05 and AC-PAUSE-06 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (how a paused card is arranged and worded; the rest remains).
  - Replaces in part: AC-VIEW-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-LIVE-04 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (after a pause, **Resume** on the next work's card starts it; the rest remains).

### Know What Kiln Needs and How to Go On

A stop says what is missing, in the place where the work was, and gives every way on.

- [ ] **AC-STOP-01 — Stopped work keeps its card, which says what is missing and offers two ways on.** The card is marked **Needs you**. It lists each thing the work still lacks and gives the agent's last message. Below them are **Resume**, with or without a reply, and a terminal command with **Check again** (mockups 5.1, 5.2 and 5.5). A requirements stage, a phase, an audit, the final pull request, a merge and the session that pushes the plan of new phases all use this card. The rest of the page stays as it was.

  When the session itself said it was asking something, the question stands in place of the list. While the latest check is the person's own **Check again** and it found something missing, or couldn't finish, the list stands below the question. Kiln's own check when it is reopened leaves only the question. If the person presses **Resume** and Kiln can't start the session, the list takes the question's place again. Kiln never guesses that a question was asked.

  A preflight that found something uses the card with three differences: its report's first line and numbered items stand in place of the list and the last message, it has no **Resume** and no reply, and **Check again** runs a new preflight.

  A stop has **Resume**, a reply and **Check again** only where that stop has them today. When a stage reports that the method puts a step before the PRD, such as cutting the work into several PRDs, the card has none of them. It names that step in place of the list, and says to run it, commit what it writes, then reset Kiln for this PRD and start again.

  - Replaces in part: AC-STOP-02 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-PAGE-02 in `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-prd.md`, AC-NEXT-01 and AC-NEXT-02 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md`, and AC-CASE-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (a card on the run page, with these headings and this order, in place of a page of its own; the rest remains).
  - Replaces in part: AC-STOP-03 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-VERIFY-02 in `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-prd.md`, AC-STOPCHECK-01 and AC-STOPCHECK-03 in `docs/changes/kiln-checks-at-a-stop/kiln-checks-at-a-stop-prd.md`, AC-WHY-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` and AC-CASE-03 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (the card lists only what is missing, without the checks that passed, a count or the headings those criteria give; the rest remains).
  - Replaces in part: AC-STOPCHECK-03 in `docs/changes/kiln-checks-at-a-stop/kiln-checks-at-a-stop-prd.md` (when the session asked a question, Kiln's own check after a restart shows no list; the rest remains).
  - Replaces in part: AC-STAGE-02 and AC-STAGE-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a stop for a step before the PRD is a card on the run page and has a terminal command; the rest remains).
  - Replaces in part: AC-REPLY-01 in `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-prd.md` and AC-MERGE-06 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (one **Resume**, with or without a reply, on the work's own card; the rest remains).
  - Replaces in part: AC-PREFLIGHT-03 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (a card on the run page, headed by the report's first line, in place of a page of its own, and **Check again** as the button's name; the rest remains).
  - Replaces in part: AC-KEEP-05 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-OUTSIDE-04 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (the agent's last message, when it left one, in place of its last lines of output; the rest remains).

- [ ] **AC-STOP-02 — Every stop, pause and review has a terminal command that goes on from it.** Except where the table gives none, it is on the card or, at a review, in the Review tab, never behind a link. Every command looks the same, with an icon that copies all of it. When the agent itself is signed out or can't be used, or the work is set to a Cursor CLI model the account doesn't offer, that decides the row.

  | Kiln waits because | The command |
  |---|---|
  | A session asked something, ended early, was paused or was interrupted, or the preflight found something for the person | Reopens that conversation in the agent it ran on (mockups 5.1, 5.2, 5.4 and 5.8) |
  | A stakeholder review or the final pull request is waiting for the person | Reopens the conversation that wrote it (mockups 2.1 and 7.1) |
  | Kiln itself found a problem, such as a phase plan it can't read, a feature branch that isn't current or a model that isn't offered, or a stage reported a step to take before the PRD | Starts a new session that is told what Kiln found, and a line says so (mockup 5.3) |
  | The conversation can't be reopened | Starts a new session that is told where the work stands, and a line says so |
  | The agent is signed out | Signs in to it, and a line says what to press next |
  | Kiln's billing rules don't allow a terminal session, the agent can't be used, as when it isn't installed, or the work is set to a Cursor CLI model the account doesn't offer, since that command names the model | None; the reason stands in its place, as today |
  | The run was paused with nothing in progress | None; **Resume** starts what is next (mockup 5.9) |
  | Kiln stopped while preparing new phases the person accepted, which it does without a session | None; the reason and **Retry preparation** stand in the offer's place, as today |
  | Nothing is left for a session to do, as when only Kiln's record is out of date | None |

  - Replaces in part: AC-STOP-05, AC-STOP-06 and AC-KEEP-05 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-CARRY-01 and AC-CARRY-06 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md`, AC-RESUME-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md`, AC-PAUSE-06 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md`, AC-TERMINAL-01 in `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-prd.md` and AC-SPACE-04 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (a command that starts the new session takes the place of a prompt to copy; the rest remains).
  - Replaces in part: AC-CASE-02 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (a phase Kiln couldn't start has a command too, except where the table gives none; the rest remains).
  - Replaces in part: AC-PAGE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` and AC-MERGE-01 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (a stop of the whole run and a pull request waiting for the person have a command; the rest remains).
  - Replaces in part: AC-PREFLIGHT-03 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (when its conversation can't be reopened, a command starts a new session to settle the items; the rest remains).

- [ ] **AC-STOP-03 — A stop of the whole run has one card above the others.** It says what Kiln found, that nothing new starts, which phases carry on, the command, and **Check again** (mockup 5.3). The stops of the whole run are a phase plan Kiln can't read, a feature branch that isn't current and, when phases can run at once, a billing decision while a phase is in progress. When more than one stands, the card shows each. Any other stopped work keeps its own card (AC-STOP-01).

  After Kiln is reopened, a card in the same place says how each session goes on, with one **Resume Kiln** for all of them (mockup 5.4).

  - Replaces in part: AC-PAGE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (for a phase plan or a feature branch, the same card shows when no phase is in progress; the rest remains).

- [ ] **AC-STOP-04 — A wait for usage says when it ends.** The card of the waiting work says which limit is used up, when it resets, and that the work then goes on by itself. It has **Resume now**, and the command that signs in to another account of that agent (mockup 4.11). While the run is paused or waits for **Resume Kiln**, it says instead that resuming starts the wait again, and has no **Resume now** (mockup 5.4).

  When Kiln isn't waiting the limit out, as when **Resume after a usage limit** is off, the work needs the person and has the card in AC-STOP-01. Above the list, that card says which limit stopped the work and, if the agent said, when it resets. Below its own command it also has the one that signs in to another account (mockup 4.11, with the setting turned off).

  - Replaces in part: AC-LIMIT-02, AC-LIMIT-03 and AC-LIMIT-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (a card on the run page in place of a screen of its own, without the time bar, billing details or settings, and with the account on the Accounts card; the rest remains).

- [ ] **AC-STOP-05 — A stopped audit has the same card as other stopped work.** It has no page of its own, and its terminal command is in view on the card (STOP-001).
  - Added in refinement.
  - Replaces: AC-PAGE-06 in `docs/changes/kiln-run-it-again/kiln-run-it-again-prd.md`.
  - Replaces in part: AC-RETRY-03, AC-PAGE-01, AC-PAGE-02 and AC-PAGE-05 in `docs/changes/kiln-run-it-again/kiln-run-it-again-prd.md` (a card on the run page in place of a page of its own, with the terminal command in view, and marking the audit done offered as AC-WAIVE-01 says; the rest remains).
  - Replaces in part: AC-HOLD-03 in `docs/changes/kiln-run-it-again/kiln-run-it-again-prd.md` (the card for an instruction whose result Kiln doesn't know stands directly under the bar, not above everything else; the rest remains).

- [ ] **AC-WAIVE-01 — Going on without a fix is offered once Check again still finds something missing, or can't finish.** The choice then appears beside it: **Mark phase 3 done anyway** for a phase, in the same words for other work, or **Carry on without fixing it** for a problem with the phase plan or with getting an audit ready (mockups 5.6 and 5.7). At a preflight that found something, it is offered at once. What can be passed over is what can be today, so a feature branch that isn't current and a stopped merge have no such choice.

  A check that can't finish, as when it fails or can't read what it needs, never leaves a person stuck: the card says that Kiln couldn't check and why, and offers the choice. A phase plan Kiln couldn't read any of is the exception, since there is nothing to go on with.

  - Replaces in part: AC-WAIVE-02 and AC-WAIVE-04 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md` (the choice's name, that it isn't shown until then, and that a check that can't finish no longer holds it back; the rest remains, with the exceptions for the preflight, a stop that is only Kiln's record and a final pull request stopped only by its description).
  - Replaces in part: AC-PREFLIGHT-03 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (the choice's name; the rest remains).
  - Replaces in part: AC-STAGE-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the name of **Mark {stage} complete**, and that it isn't shown until then; the rest remains).

- [ ] **AC-WAIVE-02 — Going on without a fix says exactly what will happen, and asks once.** The question names the checks being passed over, says when Kiln couldn't finish checking, and says what Kiln does next. For a phase, that includes which phases start without its work, what the final pull request will lack, where that work stays, and that resuming would finish it instead (mockup 5.6). For a problem with the phase plan, it includes which phase document Kiln builds from and which it leaves out (mockup 5.7). It asks for no reason.
  - Replaces in part: AC-WAIVE-03 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md` (it asks once before anything is waived; the rest remains).
  - Replaces in part: AC-PREFLIGHT-03 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (it asks once before going on; the rest remains).

### Look Closer at One Session

One press leads to everything a session said and did, and the way back is easy to see.

- [ ] **AC-SESSION-01 — The session page shows what the agent said and did, in order.** **Watch the session** opens it while a session runs; **Read the session**, or the finished row in the plan, once it has ended. It repeats the card's strip, with the start time added. Times are on at first, and command output is a press away, or all shown. The message field is under it. Beside it are the steps, Pause, the commits and **Take it over in a terminal** (mockups 6.3 and 6.4).
  - Replaces in part: AC-WATCH-05, AC-WATCH-06 and AC-LOOK-02 in `docs/prds/kiln-v1/kiln-v1-prd.md`, and AC-LIVE-01 and AC-LIVE-03 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (the page's header, what is shown at first, where the pause choices and the message field stand, the field also on the run page's card, and **Watch the session** in place of **Control live session**; the rest remains).

- [ ] **AC-SESSION-02 — Phases in progress have a tab each on the session page.** Its **Pause now** pauses that phase alone, and says which phases carry on and which wait for it (mockup 6.3).

- [ ] **AC-SESSION-03 — A command that reopens a conversation shows only once Kiln has let go of the work.** Kiln has let go when it runs no session on the work and won't go on with it by itself, so two sessions never work on the same files. Finished work often shares a folder with the rest of the run, and then Kiln must have let go of all of that too. Until then, every page says in the command's place when it will show (mockups 2.4, 6.3 and 6.4).

  | The work | When its command shows |
  |---|---|
  | Running, and Kiln can pause it | Once it is paused or needs the person |
  | Running, and Kiln can't pause it, as on Codex | Once it needs the person |
  | Finished, in a folder it shares with the rest of the run | Once nothing in the run is working or will start by itself, as when the run is paused, has finished or waits for the person |
  | A finished phase whose own folder Kiln removes once the phase is merged back | Never, and a line says so |

- [ ] **AC-MESSAGE-01 — A message field stands where Kiln can deliver a message, and a line says so where it can't.** Phases and audits running on Claude Code, Cursor CLI or Antigravity CLI can be sent a message wherever they can today, and the page shows whether the agent received it. A phase on Codex says it can't be messaged (mockup 4.7). A requirements stage takes feedback whichever agent it runs on, and also while it isn't running, as today (mockup 5.5). While the session that refreshes a review after **Recheck the documents** is paused or stopped, its card has only the note or reply that goes with **Resume**, and the page has the feedback field again once the review is ready. The preflight, the session that opens the final pull request, the merge and the session that pushes the plan of new phases can be neither messaged nor paused, and one line says so (mockup 7.3).
  - Replaces in part: AC-TALK-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (no feedback field while the session that refreshes a review after **Recheck the documents** is paused or stopped; the rest remains).

- [ ] **AC-BACK-01 — Every way back looks the same, and the browser's back button works.** **All work** above a PRD's pages, **Back to the run** on the session page and the way back from Model defaults are the same button at the top left. The browser's back button returns to the page and tab the person came from.
  - Replaces in part: AC-LOOK-02 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-VIEW-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` and AC-NAV-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (how the way back looks and where it stands; the rest remains).

### See How Close an Account Is to Its Limit

The accounts a run uses stay in view beside its work.

- [ ] **AC-ACCOUNTS-01 — The Accounts card stands in the same place on the start page and the run page.** It is in the right-hand column from before the start to the merged page (mockups 1.1, 4.5, 7.1 and 7.5). Every named account shows its plan, reported credit status, usage bars, reset times and applicable fallback threshold without a click. The label above the first bar names the next agent and lines up with the threshold mark. The last fallback says below what percentage it is eligible. Unreported limits have no bar. Antigravity shows Gemini bars and smaller Claude and GPT figures. **Details** opens billing facts. **Unused accounts** gives the count and opens only the remaining accounts. Warnings stay visible. The card says when the limits were last read, with **Refresh**.
  - Replaces in part: AC-ACCT-01, AC-ACCT-03 and AC-ACCT-04 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md`, AC-WATCH-08 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-LIMIT-01 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` and AC-CARD-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (what an entry shows before **Unused accounts** is pressed, and where an account the PRD doesn't use is listed; the rest remains).

- [ ] **AC-ACCOUNTS-02 — An account close to its fallback says so and offers another account.** Only the accounts the next work would use say so, whether or not work runs on them now. Once the fullest limit that counts for that work is at 80%, or within 5 points of its fallback mark if that comes first, the account's entry says how many points are left, and which agent new work then goes to. Past the mark, it says where the next work starts. **Use another Claude account**, named for the agent, shows the command that signs in to one (mockups 4.11 and 6.7).
  - Replaces in part: AC-NEXT-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` and AC-CARD-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (how the line is worded, when it first shows and which entry has it; the rest remains).
  - Replaces in part: AC-NEXT-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the line saying the next work starts on a fallback shows whether or not work is running, worded as here; the rest remains).
  - Replaces in part: AC-THRESH-02 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (whether an account is close to or past its mark is judged by the figure the next work would meet, not the one in force now; the rest remains).

### Watch the Merge Happen

The pull request waits, merges and finishes on the same page as everything before it.

- [ ] **AC-MERGE-01 — A pull request that waits for the person says so.** With **Wait for me** chosen, the run reads **Needs you** once the pull request is open. The card says which pull request is ready and how long it has waited, and has **Merge with Claude**, named for the agent, and a link to the pull request on GitHub. One sentence says what the merge will do and that it may start a deployment. Kiln merges only when that button is pressed (mockup 7.1). When **Merge automatically** was chosen and Kiln holds the merge back, the card says why (mockup 7.7).
  - Replaces in part: AC-MERGE-01 and AC-MERGE-11 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (how the card is arranged and worded; the rest remains).

- [ ] **AC-MERGE-02 — A merge shows its work like the rest of the run.** Pressing the button starts the merge on the same card, which shows what AC-NOW-01 says and the last three actions, with **Watch the session** as its main button (mockups 7.2 to 7.4). Once it has merged, the card says when, with the session's own summary if Kiln confirmed the merge as that session ended (mockup 7.5). A merge confirmed later, by **Check again**, **Resume** or reopening Kiln, shows none.
  - Replaces in part: AC-MERGE-05 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (where a merge's work shows, in place of today's paragraph about how the merge session works; the rest remains).
  - Replaces in part: AC-MERGE-04 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (no summary when the merge is confirmed after its session ended; the rest remains).

- [ ] **AC-MERGE-03 — What GitHub says stands beside what the agent says.** While the pull request waits and while it merges, the card shows three facts that Kiln reads from GitHub itself, never from the agent's words: whether the pull request is up to date with its base branch or conflicts with it; how the checks on its last push stand, each listed on request; and whether it is merged. Kiln reads them again every few minutes while the merge runs, and shows when it last did; when GitHub can't be read, the card says so and keeps the last reading (mockups 7.2 and 7.3). A repository without checks has no line for them. With several pull requests, each has its own facts, in the order they merge (mockup 7.6).

  Once the pull request is merged, the card keeps what GitHub said then: that it had no conflicts, how the checks on its last push stood, and when and into which branch it merged (mockup 7.5).

  - Replaces in part: AC-MERGE-07 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (Kiln also reads the checks, and reads each pull request while it waits and while it merges; the rest remains).

### The Same Thing Is Always in the Same Place

A person who has learned one page of a PRD knows the others.

- [ ] **AC-SAME-01 — The choices don't depend on how a run started or how far it has got.** From before the start until the pull request is merged, the tabs, their rows, and the order, names and controls of those rows are the same whichever way the run started. What no longer applies stays in its place, says so and can't be changed.
  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-LOOK-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md`, AC-SHOW-01 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md`, and AC-SEE-04 and AC-SEE-05 in `docs/changes/kiln-find-repositories-anywhere/kiln-find-repositories-anywhere-prd.md` (the pages this change draws follow its mockups; the rest remains).

- [ ] **AC-SAME-02 — Each shared part is built once and used wherever it appears.** The bar, the plan, the Models tab, the Settings tab, the model editor, the choice of how many phases run at once, the card of work in progress, the Accounts card, and a command with its copy icon are one control each. A PRD has three pages, the start page, the run page and the session page, in different states.

- [ ] **AC-SAME-03 — The pages work on a phone.** At 390 pixels wide, the start page, the run page, the session page and Model defaults show everything in one column, with no sideways scrolling (any mockup, narrowed). At any width, only four things are shortened to fit, each with its full text a press away: a label in the bar, a terminal command, a line about what an agent is running or did, and, except on a phone, a long last message. A last message over 8,000 characters is cut there at any width, a phone included, and pressing it opens the session page at that message. What the person sent, such as a review reply pasted as feedback, is never cut: past about ten lines it scrolls in a box of its own, so what stands under it stays near. What their feedback changed shows in full.
  - Replaces in part: AC-STOP-02 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-PAGE-01 in `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-prd.md` and AC-MERGE-06 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (a long last message is shortened on the card, with its full text a press away; the rest remains).

- [ ] **AC-KEEP-01 — The parts of today's pages listed here keep a place.** Each stands where the table says and keeps today's controls and words, except that words naming a control or place this change renames or removes name what takes its place.

  | Today's | Stands |
  |---|---|
  | Source files, the commit they are at, a plan being read, unreadable or changed | In the Plan tab's Requirements section |
  | A draft's key statements, and feedback waiting, read or applied, with what it changed | Under the stage's card |
  | That a PRD's own model choices can't be read, and the way back to the defaults | On its Models tab |
  | Why a branch can't be used, which checkout is used, and bringing a branch up to date | In the Settings tab's Branch section |
  | Linked documents Kiln didn't follow, the commit Kiln started from, and what had changed by then | In the Settings tab's Branch section |
  | What a setting does | Under its name, or behind the icon beside it |
  | The warning that names the phases at which the run would stop because early merges aren't allowed | Under **Allow early merges** on the Settings tab |
  | Early merges: the branches they are allowed into, how many are made or waiting, which have a problem and why, and **Merge details** | Under **Allow early merges** on the Settings tab until the pull request is open, then under the pull request |
  | What skipping a step or an audit costs | In view under it on the Settings tab, while it is skipped |
  | The refinement tick at a final review, when Kiln didn't run every refinement | On the start card |
  | **Start anyway**, with what changed since the page was drawn | In the start button's place |
  | A phase's file, repositories, skipped steps, commit and waiting time, and why it has its kind of work | On its row in the plan |
  | **Changed by you**, that a phase needs the person there, and that an audit was done by hand | On its row in the plan |
  | What a preflight found, or why none ran | On its row in the plan |
  | A finished phase's folder that Kiln couldn't remove, and why | On that phase's row in the plan |
  | That an older run has no audit history | In the Plan tab's Audits section |
  | **Use this for {skill} on every PRD**, that a stage's model is **Saved for every PRD**, and that a saved choice no longer applies | On that stage's row in the plan, the tick in the editor **Change** opens |
  | That a stopped phase was planned as needing the person, and for what | On that phase's card |
  | Where a stopped phase's work is, and what marking it done does with it | On that phase's card |
  | What an early merge is doing now (merging, deploying or verifying) and in which repository, and the request for permission when work stops to ask for one | On the card of that work |
  | Items for the person, refused actions, messages not delivered, and checks that couldn't finish | On the card of that work |
  | Where a stopped session's model choice came from, and where to change it | On the card of that work |
  | Work that is already complete, starting again, and any other choice a stop offers | On the card of that work |
  | An account's name, plan, billing, credits, problems and unknown limits, and separate charges | In that agent's entry on the Accounts card |
  | That Kiln's terminal has to stay open | Under the run page's Accounts card |
  | An audit's results, the session's ID, how and when it ended, why it ran on a fallback, and what was waived | On the session page |
  | That nothing is left for Kiln to do, and that the worktree stays until the person removes it | On the merge's card, once everything is merged |
  | Repositories whose work is already merged while others still have a pull request | Under the pull requests, before **Closing audits** |
  | **For you** | Under the pull request, or directly under the merge's card when it lists a critical finding (mockup 7.7) |
  | Closing audits, bringing the local base branch up to date, checking for new phases, and the offer to go on with them and its **Start from** | Under the pull request |
  | Delivery history | Under the pull request, after **For you** and before Earlier deliveries |
  | Earlier deliveries | Below the tabs on the run page until the pull request is open, then under the pull request |
  | The Folder missing page, the notices across the top, **Reset Kiln for this PRD** and **Exit Kiln** | Where they are, with this change's models table and Accounts card on the Folder missing page |

  - Replaces in part: AC-OFFER-01 in `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-prd.md` (the offer stands under the pull request; the rest remains).
  - Replaces in part: AC-DISPLAY-02 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` (a session's page no longer repeats the whole run's early merges; the rest remains).
  - Replaces in part: AC-ATTEND-03 and AC-ATTEND-05 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (where the page says that a phase was planned as needing the person, and where the warning about phases that would stop the run stands; the rest remains).
  - Replaces in part: AC-ITEM-03 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` (with a critical finding, **For you** stands directly under the merge's card, not first; the rest remains).
  - Replaces in part: AC-LINK-04 in `docs/changes/kiln-linked-documents/kiln-linked-documents-prd.md` (the links stand in the Settings tab's Branch section; the rest remains).
  - Replaces in part: AC-SETUP-01 in `docs/changes/kiln-missing-worktree-recovery/kiln-missing-worktree-recovery-prd.md` (the page has the new models table and Accounts card, and its other settings no longer follow the start page; the rest remains).
  - Replaces in part: AC-DISPLAY-01 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` (a stop shows only the permission its work asks for, and the branches early merges are allowed into stand on the Settings tab, then under the pull request; the rest remains).
  - Replaces in part: AC-SAFE-01 in `docs/changes/kiln-missing-worktree-recovery/kiln-missing-worktree-recovery-prd.md` (a choice in the models table is saved as it is made; the rest remains).

- [ ] **AC-CLI-01 — What is new during a run also works from a terminal.** With a run under way, the `kiln` command can save its settings as the person's defaults, go back to them, and resume every phase a pause stopped. `kiln status` gives each stop's command and what GitHub last said of each pull request. Choosing settings before a run starts stays in the browser.

- [ ] **AC-GUIDE-01 — The guides describe the new pages.** The README and `docs/kiln-command-line-and-bot-control.md` name things as the pages do, and cover saving settings as defaults and AC-CLI-01's commands. The README keeps the list of what Kiln may do with a person's code, and its picture shows the new run page.
  - Replaces in part: AC-GUIDE-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (one PRD's models are changed on its Models tab, with no switch on Model defaults; the rest remains).

## Design to Build

- [Phase summary](mockups/kiln-phase-summary.html) — **Summary** on a phase's card and its plan row, closed and open, and the document's panel.
- [Accounts card](mockups/kiln-account-meters.html) — use the proposed card on every run page at both widths. The comparison controls, current card and sample values are context only. Earlier drawings show the surrounding page.
- Across Kiln, use **Antigravity** and **Grok Build** in place of Antigravity CLI and Cursor CLI. Keep the commands and saved choices compatible.

The mockups start from the design the owner approved on 2026-12-22.

**Design.** These are built in the mockups' arrangement, on the pages named:

- The header's state line and the bar: on the start, run and session pages.
- The tabs, their order and the start card: on the start page. The same tabs below the cards: on the run page.
- The Models tab: on the start and run pages, and as the table of Model defaults. The model editor: in that table and on the plan's rows.
- The Settings tab: on the start and run pages. Its choice of how many phases to build at once: also over the run page's cards.
- The plan: on the start and run pages.
- The Review tab: on the start page at a review.
- The card of work in progress in each of its states, with Pause and its two choices: on the run page, and in the Review tab while feedback is worked in or a review is refreshed. Pause is also on the session page.
- The card for a stop of the whole run and the card after a restart: where the cards of work in progress stand.
- A terminal command with its copy icon: on the run page, in the Review tab, on the session page and in the Accounts card.
- The Accounts card: on the start and run pages.
- The merge's card with GitHub's three facts, and the pull request beneath it: on the run page.
- The session page as a whole, and the button that leads back.

**Context.** These are drawn only to show where the design sits:

- Kiln's header across the top of every page, which stays as it is.
- All sample content: the project, its phases, the agents' sentences, every time, count and percentage, the pull request and its checks. The nine stage names stand for the list Kiln reads from the installed method, and the models for what each provider offers. The models chosen are one person's saved defaults; the ones Kiln comes with don't change.
- The light strip across the top of the mockups, which is for the reviewer.

The mockups depart from the approved design in these places:

- A command that reopens a conversation doesn't show beside a session that is running, or in the Review tab while feedback is worked in (AC-SESSION-03). No page offers a prompt to copy in a command's place (AC-STOP-02).
- While feedback is worked in, the Review tab also holds the card of the session doing it (AC-REVIEW-02).
- **Save as my defaults** leaves out **Merge automatically** (DEFAULTS-002) and an audit limit of 0 (DEFAULTS-005). It also leaves out the extra steps and **Allow early merges**, which the owner ruled are chosen on each PRD (2026-12-04 and 2026-10-30). The start card says when early merges are allowed.
- A line under a skipped step or audit says what skipping it costs, and the question before deliverable review is skipped has today's words (AC-KEEP-01).
- A stage's model editor on the plan has the tick that saves its model for every PRD, and a plan row whose model was changed there says so (AC-KEEP-01 and AC-PLAN-02).
- The token figures shown before the phases are planned are lower, and every time figure says that the audits and the merge aren't counted (AC-SETTINGS-02 and AC-SETTINGS-03).
- The pages are set a little closer, the cards of phases at once can be narrower, and the note about a phase being brought in stands below the agent's message, so that more shows without scrolling (AC-NOW-03).
- A paused run says that nothing is running and the conversations are kept, not that the sessions are still open (AC-PAUSE-03). It isn't called paused while a phase on Codex is still finishing, and **Pause now** stays while a later pause is set (AC-PAUSE-02).
- After a restart, a phase that was waiting for usage has the command that signs in to another account, not the one that reopens its conversation (AC-STOP-04).
- An account that none of the PRD's choices name shows under **Unused accounts** (AC-ACCOUNTS-01). Signing in to another Claude account uses the command Kiln gives today.
- The facts from GitHub are only what GitHub itself says, so they don't count the files that conflict (AC-MERGE-03).
- Picking Antigravity CLI or Cursor CLI doesn't start on a model for that kind of work (AC-MODELS-03). Kiln recommends one Antigravity CLI model for all work, and a Cursor CLI model is always the person's to pick.
- A plan row says why a phase runs alone, and **Waits for you** leaves a row once Kiln gets there (AC-PLAN-04). A setting that can no longer be changed says why, and isn't only greyed out (AC-SETTINGS-01). Work that is over keeps its row when **One for everything** is chosen (AC-MODELS-04).

They also draw states the approved design left out: a PRD without audits (1.5), the early review (2.5), a start that is held back (3.3), several repositories (3.4 and 7.6), a wait for usage (4.11), a stopped requirements stage (5.5), going on without a fix (5.6 and 5.7), a paused run (5.8 and 5.9), choosing how to pause (6.8), Model defaults (6.9), an automatic merge held back (7.7), and the tabs at the merge (7.8 and 7.9). A stopped audit isn't drawn: its card is the one in 5.2 (AC-STOP-05), and Kiln Run It Again's mockups draw what that change adds to it. Nor are a preflight that found something and a stop for a step before the PRD: AC-STOP-01 says how their cards differ from the ones drawn. Nor is a check that couldn't finish, which adds its line and the choice to the card in 5.6 (AC-WAIVE-01).

## Out of Scope

- Logos of the agents. Their owners' permission would be needed, and nobody has asked, so agents are named in words.
- One control that sets a whole column of models at once.
- What Kiln Run It Again, a change of its own, adds. It merged second and put its additions in place: having Kiln run a stopped audit again goes on that audit's card, in the reply's place, and the card for an instruction whose result Kiln doesn't know goes directly under the bar.
- A stop when an audit has used all its loops. Kiln goes on to deliver, as today.
- Which phases run together, how they merge back and how Kiln picks what runs next.
- The home screen beyond the words in AC-JOURNEY-04, and the update notice.
- The models and settings Kiln comes with.
- Starting a run, or choosing its settings beforehand, from a terminal.
- Any change to an Enso Method skill.
- Left to the technical design: how often exactly GitHub is read, how a session says that it is asking a question, how a command that starts a new session carries all that the session is told, how far work in progress moves the bar's marker, and the names of the new terminal commands.
