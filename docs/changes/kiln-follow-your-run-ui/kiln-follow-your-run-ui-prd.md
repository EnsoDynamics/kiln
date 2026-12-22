# PRD: Kiln Follow Your Run UI

**Source:** The product owner's requests from 2026-12-15 to 2026-12-22, and the design the owner approved on 2026-12-22. An earlier version of that design, approved on 2026-12-16, was held until Kiln Parallel Phases was built, because both change the same pages.

**Changes:** how a run is started, shown, paused, stopped and merged ([Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md), [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md), [Kiln Run Restart](../kiln-run-restart/kiln-run-restart-prd.md), [Kiln Pause Now](../kiln-pause-now/kiln-pause-now-prd.md), [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-prd.md)); where models are chosen and how accounts show ([Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md)); how phases at once are chosen and shown ([Kiln Parallel Phases](../kiln-parallel-phases/kiln-parallel-phases-prd.md)); and what a PRD's settings start from ([Kiln Optional Implementation Steps](../kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md), [Kiln Deliver When Audit Loops Run Out](../kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md)). Each criterion names every earlier one it changes, in these PRDs and others.

**Assumptions:** [Kiln Follow Your Run UI assumptions](kiln-follow-your-run-ui-assumptions.md)

**Review alongside:** [the mockups](mockups/kiln-follow-your-run-ui.html), 52 numbered states in one file, picked from the strip at the top: a new PRD (1.1 to 1.5), the stakeholder reviews (2.1 to 2.5), finished documents (3.1 to 3.4), a run under way (4.1 to 4.11), stops and pauses (5.1 to 5.9), sessions and choices during a run (6.1 to 6.9), and the merge (7.1 to 7.9).

## Summary

The pages a person uses to start a PRD, answer its reviews and watch Kiln build it become one design. However a run starts, one bar at the top shows the whole way from the requirements to the merge, and the same Plan, Models and Settings tabs hold the same choices in the same places until the pull request is merged.

While Kiln works, each card shows what the agent last said, what it is running now, and the agent and model it runs on. A stop says what Kiln needs and gives a terminal command that goes on from there. The merge shows its work like any other part of the run, beside what GitHub itself says about the pull request.

Three things are new: a person can save a PRD's settings as their defaults, the merge page reads the pull request's checks from GitHub, and every choice is offered before the PRD is written. Nearly everything else is what Kiln does today, arranged so that a person can find it.

## Business Context

These pages grew one feature at a time, and each part was designed on its own. For the people who use them:

- **There is no view of the whole way.** The requirements and the build are one journey, and nothing shows how far along it a PRD is.
- **The current work is hard to follow.** Its card shows a line of output, not what the agent is saying, and a merge looks as if nothing is happening.
- **What matters is hard to find.** Building phases at once sits behind a small link, and the link to a closer view of the session is called Control live session.
- **The choices depend on how a run starts.** Starting from source material leaves out several that starting from finished documents offers.

What matters most to the product owner is a PRD's settings, and that the same choices stand in the same places wherever a run starts and however far it has got. The goal is that a person can tell at a glance, without scrolling, how far a PRD has got, what each phase in progress is doing and on which model, and how close the account is to its fallback, and that they start a run knowing which models and settings it will use. If the build has to be cut short, what the merge page reads from GitHub goes first (SCOPE-001).

Kiln stays an optional way to run the Enso Method: this change adds no step to the method and writes nothing into a repository that the method doesn't.

Terms used below:

- **The start page** is where a person starts a run and answers a stakeholder review. **The run page** shows a run from its start to its merge. **The session page** is a closer view of one session.
- Work is **in progress** from when it starts until it is done: while it is running, paused, waiting for usage, interrupted or stopped for the person.
- A **stop** is a point where Kiln can't go on without the person. When **the whole run is stopped**, nothing new starts until it is resolved.
- **No phase can still start** when none is left to start and no audit can add one.
- A **kind of work** is a row of the Models tab. Its **first choice** and **fallbacks** are the agents Kiln runs it on, in that order. A **fallback mark** is how much of a limit can be used before new work goes to the next fallback, as [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md) and [Kiln Parallel Phases](../kiln-parallel-phases/kiln-parallel-phases-prd.md) work it out.
- **The person's defaults** are the models and settings a new PRD starts with. Until a person saves their own, they are the ones Kiln comes with.
- **Done before Kiln** marks what was finished, or passed over, before Kiln's run began.
- The **base branch** is the branch a pull request merges into; in the mockups it is develop.

## Acceptance Criteria

### See How Far the PRD Has Got

One bar across the top shows the whole way from the requirements to the merge: what is done, what is happening now and what is still to come.

- [ ] **AC-JOURNEY-01 — One bar shows the whole way, on every page of a PRD.** The start page, the run page and the session page show the same bar under the PRD's name and state, headed **Overall progress for this PRD**, with four equal parts: Requirements, Phases, Audits and Merge. It is the same whichever way the run started. Beside its heading are the PRD's running time, its waiting time and when it started, or **Not started yet** (mockups 1.1, 3.1, 4.5, 6.3 and 7.5).
  - Replaces: AC-TOTAL-04 in `docs/changes/kiln-prd-time-totals/kiln-prd-time-totals-prd.md`.
  - Replaces in part: AC-TOTAL-01 in `docs/changes/kiln-prd-time-totals/kiln-prd-time-totals-prd.md` (the totals stand beside the bar's heading, on the session page too, with when the PRD started even once it is complete; the rest remains).

- [ ] **AC-JOURNEY-02 — Each part of the bar says where it stands, and opens its section of the plan.** Each part says what the table gives. Pressing it opens the Plan tab at that section.

  | Part | Before it starts | While it is under way |
  |---|---|---|
  | Requirements | How many stages, as in "9 stages" | "2 of 9 done" |
  | Phases | "Planned at the end of requirements", then "8 planned" | "3 of 8 done" |
  | Audits | Which will run, as in "Delivery audit, then test audit", or **Skipped** | The audit that is running, or what is being built or fixed because of one, as in "Building 3 phases the audit added" |
  | Merge | "Final pull request", or "Merges by itself" when that is chosen | The same |

  A part that is over says **Done** and how long it took, or **Done before Kiln** (mockups 3.1, 4.10 and 7.1).

- [ ] **AC-JOURNEY-03 — A marker names what is happening now.** The bar is filled as far as the PRD's work is done. A marker at the end of the fill names what is in progress or waited for, and its state, as in "Now · phases 3 and 4", "Needs you · phase 3" or "Paused · before phase 4"; pressing it goes to that work's card (mockups 4.5, 5.1 and 5.9). The fill stands for work done, not time left, and never gets shorter, including when a phase is split or an audit adds phases (mockup 4.10).

- [ ] **AC-JOURNEY-04 — The header says the state and what Kiln next needs from the person.** Beside the state, as in "Running phases 3 and 4", it says what Kiln is waiting for the person to do; when it waits for nothing, where it will next stop for them, or that nothing is needed from them (mockups 4.5, 7.1 and 7.3). A run whose pull request waits for the person reads **Needs you**. The run's line on the home screen and in the terminal names a state as the header does, except that the home screen keeps **Waiting for your review** and **Ready to merge**.
  - Replaces in part: AC-WATCH-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (how a state is named, and what stands beside it in place of the count of phases done, when a phase stopped, and Complete's times, which the bar and the cards give; the rest remains).
  - Replaces in part: AC-WAIT-02 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` and AC-GROUP-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the header of a run whose pull request waits for the person reads **Needs you**, not **PR ready for review**; the rest remains).

### Start Every Run From One Page

A new PRD, a stakeholder review and documents that are already finished all start from the same page, with every choice on it.

- [ ] **AC-START-01 — One page starts every run.** Source material, the early and the final stakeholder review, and finished documents, including a branch on which some phases are already built, use the start page: the tabs on the left, a card with the start button on the right, and the Accounts card under it. While the two sit side by side, the start card stays in view as the page scrolls (mockups 1.1, 2.1, 2.5 and 3.1).
  - Replaces in part: AC-BEGIN-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a PRD whose phase plan is already written starts from this page; the rest remains).

- [ ] **AC-START-02 — Plan, Models and Settings are the same three tabs, in that order.** A run that hasn't started opens on Models. At a review, a **Review** tab comes after the three and is the one that opens, so the others never move (mockup 2.1). On the run page the tabs are below the cards, and Plan opens (mockup 4.5).

- [ ] **AC-START-03 — Every choice is offered before anything runs.** The start page offers everything on the Models and Settings tabs whichever way the run starts, and the run uses what was chosen through to its merge. At a review, all of it can still be changed except what AC-SETTINGS-01 says is over or fixed (mockups 1.1, 1.3 and 2.2).
  - Replaces in part: AC-MODE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md`, AC-MERGE-10 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md`, AC-PERMIT-01 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` and AC-AUTO-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (each is also offered before a run from source material starts; the rest remains).
  - Replaces in part: AC-BEGIN-06 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (before Start, the person can also choose the base branch, the worktree and a feature branch that already exists; the rest remains).

- [ ] **AC-START-04 — The start card sums up what the run will use.** It asks the person to look over the models and settings first. For models it says that they are the person's defaults, or how many changes this PRD has. For settings it says, in short lines, how many phases at once, with the time that saves once the phases are planned; the most audit loops; any step that is turned off; where Kiln waits for the person; and, when early merges are allowed, that Kiln may merge during the build. **Change models** and **Change settings** open those tabs; the link for the open tab isn't shown, and nothing else on the card moves (mockups 1.1 to 1.3).

  | Starting from | The card's heading | Its button |
  |---|---|---|
  | Source material | Ready to start? | Start the requirements |
  | The early review | Happy with it? | Continue to the technical design |
  | The final review | Happy with it? | Start the build |
  | Finished documents | Ready to build? | Start the build |

- [ ] **AC-START-05 — The pages no longer list what starting lets Kiln do.** The list leaves the start page, the settings and the page of a stop. The README keeps it (AC-GUIDE-01), and each choice that lets Kiln merge says what it allows where it is made (AC-SETTINGS-04).
  - Replaces in part: AC-START-08 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-PRS-04 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md`, AC-FROM-04 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md`, AC-DISPLAY-01 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` and AC-MERGE-08 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (where a person reads what Kiln may do; what Kiln may do is unchanged).

- [ ] **AC-START-06 — For finished documents, the start card says what Kiln checked.** It says that every check passed, counts the criteria, phases and open assumptions, and lists the documents on request. It holds the tick that they have been through requirements refinement, and the start button waits for it (mockup 3.1).
  - Replaces in part: AC-START-04 and AC-START-05 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the start card's counts, list and tick, with the phases in the Plan tab, take the place of What Kiln found and its explanation of the tick; the rest remains).

- [ ] **AC-START-07 — Whatever holds a start back is said on the start card.** A check that fails, a repository or checkout to choose, an agent that isn't ready, separate charges to accept, or a branch field that can't be used is shown above the start button with what settles it. The button can't be pressed until nothing is left (mockup 3.3).

### Read the Review and Answer It

At a stakeholder review the start page shows what there is to read and takes the person's answer.

- [ ] **AC-REVIEW-01 — The Review tab holds what there is to read.** It links to the stakeholder review, with how many assumptions are still open and since when it has been ready. At the final review it also links to the technical design overview, when there is one (mockup 2.1). The early review is the same page without the overview, and says the person sees the review again at the end (mockup 2.5, REVIEW-001).
  - Replaces in part: AC-FINAL-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the links and the ways to answer are in the Review tab, the phase plan is in the Plan tab, and the start button is on the start card; the rest remains).

- [ ] **AC-REVIEW-02 — Feedback says what happens once it is worked in.** It is sent with **Show me this review again** or **Go on to the build** (at the early review, **Go on to the technical design**). The final review starts on the first and the early review on the second, as today. While the feedback is worked in, the tab shows what was sent and what comes next, the models and settings can still be changed, and the start button reads **Start when my feedback is in** (at the early review, **Continue when my feedback is in**). Until the feedback is in, the person can change what comes next (mockup 2.4).
  - Replaces in part: AC-FINAL-03 and AC-EARLY-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (both reviews offer the same two buttons, and the start card's button takes the place of **Nothing to change**; the rest remains).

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
  - Replaces in part: AC-DEFAULTS-02, AC-THRESH-01 and AC-NAME-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md`, and AC-MODE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the groups and the names of the choices; the rest remains).
  - Replaces in part: AC-DEFAULT-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (the table is also on each PRD's Models tab; the rest remains).

- [ ] **AC-MODELS-02 — A choice is changed where it stands.** Pressing one opens its provider, model and effort beneath its row. Each provider shows how much of its limit is used. One the row already uses says which position it holds and can't be picked again. A fallback can be removed, and an empty one filled (mockup 1.2).

- [ ] **AC-MODELS-03 — Picking a provider starts on the model Kiln recommends from it.** Picking Claude Code or Codex for a kind of work starts on the model and effort Kiln's own defaults give that provider for that work, not on the first model in its list. Antigravity CLI and Cursor CLI start as they do today.

- [ ] **AC-MODELS-04 — A kind of work that is over stays in its row.** Once nothing left in the plan can run on a kind of work, its row is marked **Done**, or **Done before Kiln**, and can't be changed (mockups 3.1 and 6.5). The three kinds of phase are done when no phase can still start, and Audits when no audit is left to run.

- [ ] **AC-MODELS-05 — The table keeps its shape at every width.** Each choice shows its provider on one line and its model with the effort on the next, and the three choices in a row are the same height. As the tab narrows, the name of the work moves from beside its choices to above them before any name has to wrap; narrower still, each choice takes a full line of its own, labeled First choice, Fallback 1 or Fallback 2. The change follows the tab's own width, not the window's (mockup 1.1, narrowed).

- [ ] **AC-MODELS-06 — Model defaults sets the person's defaults, and nothing about one PRD.** It has the Models tab's groups, rows and names, every account in full, and **Restore Kiln's defaults**. **Open Model defaults** on the Models tab leads to it, and it leads back to the PRD (mockup 6.9, MODELS-001).
  - Replaces in part: AC-VIEW-01, AC-VIEW-02 and AC-VIEW-08 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md`, and AC-SAVE-05 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the page has no switch to one PRD: a PRD's own choices are made, shown and given up on its Models tab; the rest remains).

### Change Any Setting in One Place

Every setting of a PRD stands in a row of its own on one tab, and says until when it can be changed.

- [ ] **AC-SETTINGS-01 — Every setting has its own row, and none is folded away.** Each row has a name and one line saying what it does. A change made during a run applies to what hasn't started. A row that can no longer be changed stays in its place and says why: **Done**, **Done before Kiln** or **Set when the run started** (mockups 1.3, 3.2, 6.6 and 7.8).

  | Row | Choices | Can be changed until |
  |---|---|---|
  | Early stakeholder review | Wait for me, Carry on without me | The PRD's refinement is done |
  | Final stakeholder review | None: it always waits | |
  | Final pull request | Wait for me, Merge automatically | The pull request is open |
  | How many phases to build at once | One at a time, Up to 2 at once, Up to 3 at once | No phase can still start |
  | Extra steps in each phase | Deliverable review, Test hardening, Refactor pass, each on or off | No phase can still start |
  | Allow early merges | On or off | Every phase is done and no audit can add one |
  | Max delivery audit loops, Max test audit loops | A number, where 0 skips the audit, and never below the loops already run | That audit is over |
  | Resume after a usage limit, Keep this computer awake | On or off, offered where Kiln offers them today | The merge starts |
  | Branch | A new branch or one that exists, its base branch and its worktree. With several repositories, a base branch for each and the workspace folder (mockup 3.4) | The run starts |

  - Replaces in part: AC-WATCH-07, AC-VIEW-08 and AC-KEEP-06 in `docs/prds/kiln-v1/kiln-v1-prd.md`, and AC-AUTO-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (the settings are shown and changed in this tab, and none can be changed once the merge starts; the rest remains).
  - Replaces in part: AC-STEPS-01 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md` (the optional steps are one row, without the steps that always run; the rest remains).
  - Replaces in part: AC-EARLY-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` and AC-MERGE-10 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (**Wait for me at the early review** and **Auto merge when done** become the two rows above with those choices, and no line names the model a merge would run on; the rest remains).

- [ ] **AC-SETTINGS-02 — Each number of phases at once says what it saves and what it costs.** Beside each choice stand the time it saves and the tokens it adds, worked out for the phases that haven't started as AC-EST-02 in [Kiln Parallel Phases](../kiln-parallel-phases/kiln-parallel-phases-prd.md) does, or for the whole plan once none are left. With 2 or 3 chosen, a diagram shows which phases would run together. One line says that the audits and the merge aren't counted and that more at once reaches a usage limit sooner. Where no two of the phases can run together, a choice says **No change** (mockups 2.2, 6.2 and 7.8).
  - Replaces: AC-THRESH-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (the Accounts card gives the figures, AC-ACCOUNTS-01).
  - Replaces in part: AC-MODE-01, AC-MODE-02 and AC-MODE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (one row of three choices, with no line about worktrees; the rest remains).
  - Replaces in part: AC-EST-01, AC-EST-02 and AC-EST-04 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (time and tokens beside each choice, with no count of phases; the rest remains).

- [ ] **AC-SETTINGS-03 — Before the phases are planned, the row says the most each number can do.** Up to 2 reads as little as half the time and up to 10% more tokens; Up to 3 reads as little as a third of the time and up to 15% more tokens (FIGURES-001). A line says that this is at best, that some plans can't run any phases together, and that the PRD's own figures show once its phases are planned (mockups 1.3 and 6.1).
  - Replaces in part: MODE-002 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-assumptions.md` (the choice is also offered before the phases are planned; the rest remains).

- [ ] **AC-SETTINGS-04 — Letting Kiln merge asks once, under its own row.** Choosing **Merge automatically** or turning on **Allow early merges** asks first, naming the base branch in each repository and saying that a merge may start a deployment. It asks the same way before a run and during it. Turning either off asks nothing (mockup 1.3, once either is pressed).
  - Replaces in part: AC-PERMIT-02 and AC-DISPLAY-01 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md`, and AC-MERGE-10 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (before a run starts, the question names the branches in place of a summary that is always shown; the rest remains).

### Keep a Choice for This PRD or for Every New One

A choice belongs to the PRD it is made on until the person makes it one of their defaults.

- [ ] **AC-DEFAULTS-01 — A change is saved as it is made, for this PRD only.** The top of the Models and Settings tabs says so: "These are your defaults. A change saves right away, for this PRD only.", and once something differs, "Saved for this PRD only." (mockups 1.1 and 1.2). There is no Save button. A Cursor CLI choice is saved once its model is picked.
  - Replaces in part: AC-VIEW-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a choice in the table is saved at each pick, not when **Done** is pressed; the rest remains).

- [ ] **AC-DEFAULTS-02 — A PRD's choices can become the person's defaults, or go back to them.** Once a tab differs from the person's defaults, **Save as my defaults** and **Go back to my defaults** stand beside that line, each for its own tab. Going back changes only what can still be changed (mockup 1.2). Saved settings have no page of their own: they are seen and changed from any PRD's Settings tab (DEFAULTS-003).
  - Replaces in part: AC-STEPS-02 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md`, AC-CHOICE-01 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md`, AC-MODE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md`, AC-MERGE-10 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md`, AC-EARLY-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`, AC-KEEP-06 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-AUTO-04 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (a PRD starts with the person's saved value, and with the value the criterion gives until there is one; the rest remains).

- [ ] **AC-DEFAULTS-03 — Saved defaults reach PRDs that haven't started, and never allow early merges.** The table says what each tab's defaults reach, and what neither saving nor going back touches. What they never touch doesn't count as a difference from the defaults.

  | Saved on | Reaches | Never touches |
  |---|---|---|
  | The Models tab | Every PRD without model choices of its own, from the next thing it starts, as today | |
  | The Settings tab | Every PRD that hasn't started (DEFAULTS-001) | **Allow early merges**, which is off on every new PRD (DEFAULTS-002), and Branch |

### Follow the Plan

The plan has the same four sections before a run, during it and at the merge.

- [ ] **AC-PLAN-01 — Requirements, Phases, Audits and Merge are the plan's four sections, and they never move.** Preflight is the first row of Phases, and Merge has one row for opening the final pull request and merging it. A section is open until everything in it is done; Requirements is also closed at the final review. A person can open or close any of them (mockups 1.4, 2.3, 4.5 and 7.1).
  - Replaces in part: AC-WATCH-01 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-PLAN-01 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`, AC-PREFLIGHT-08 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md`, AC-RUN-01 in `docs/changes/kiln-completion-audits/kiln-completion-audits-prd.md` and AC-MERGE-05 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (where a row stands, and one row in place of the final pull request's and the merge's; the rest remains).

- [ ] **AC-PLAN-02 — Every row says what it runs on.** A row that hasn't started shows its provider, model and effort with **Change**, which opens the Models tab's editor beneath it. Once it has started, what it runs on stays in the same place, without **Change**. When usage would send the next phase to a fallback, its row shows that fallback (mockups 2.3 and 4.11).
  - Replaces in part: AC-MODELS-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (an audit's row has **Change** before a run starts too; the rest remains).
  - Replaces in part: AC-FALLBACK-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` and AC-ROUTE-04 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (the next row shows the fallback in place of the first choice; the rest remains).

- [ ] **AC-PLAN-03 — A phase that hasn't started says what it waits for.** With 2 or 3 at once chosen, its row says so from the moment the phases are planned, before the build as well as during it (mockup 2.3). While the run is paused, stopped or waiting to be resumed, no row says **Next** (mockups 5.3, 5.4 and 5.8).
  - Replaces in part: AC-PAGE-04 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (also before the build, and which rows say **Next**; the rest remains).

- [ ] **AC-PLAN-04 — What is different about a row is said on it.** The table gives each case.

  | The row | What it says, or where it stands |
  |---|---|
  | A stakeholder review or final pull request at which Kiln stops | **Waits for you** |
  | An audit with no loops | **Skipped**, in its place (mockup 1.5) |
  | A phase an audit added | It stands under Audits, below the audit that added it, so Phases stays complete (mockup 4.10) |
  | A phase that runs alone | **Runs alone** and why, and the time and token figures count it that way (mockup 4.9) |
  | Work marked done with a check waived | What was waived (AC-WAIVE-02) |

### See What Is Happening Now

The cards at the top of the run page say what each agent is doing, in its own words.

- [ ] **AC-NOW-01 — A card leads with what the agent last said.** It shows the agent's last message and how long ago that was, then the command it is running and for how long. Command output never shows on a card. A strip names the agent, model, effort and running time, and a phase's steps show which one it is on (mockups 4.1, 4.2, 4.4, 4.5 and 4.8).
  - Replaces in part: AC-WATCH-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-PROG-02 in `docs/changes/kiln-phase-progress-steps/kiln-phase-progress-steps-prd.md` (the last message and the running command, shown from when it starts, in place of the latest lines of output; the rest remains).

- [ ] **AC-NOW-02 — One thing in progress has a large card, and phases at once have a card each, side by side.** Both have the last message, the running command, the strip, the steps, a message field and **Watch the session** (mockups 4.3 to 4.6). They differ as the table says.

  | | One thing in progress | Phases at once |
  |---|---|---|
  | The agent's last three actions | On the card | Not shown |
  | Pause | On the card | **Pause the run**, over the cards |

  - Replaces in part: AC-PAGE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (what a card holds, and **Watch the session** in place of **Control live session**; the rest remains).

- [ ] **AC-NOW-03 — What matters most shows without scrolling.** In a page area 1440 by 900 pixels, with up to two phases in progress, the bar, each card down to the agent's last message, and the limits of the account in use are all on screen when the run page opens (VIEW-001).

### Run Phases at Once From the Same Page

How many phases run at once is chosen and read where the phases are.

- [ ] **AC-PARALLEL-01 — How many phases run at once is changed over the cards.** From the first requirements stage until no phase can still start, a button over the cards names the current choice in the start card's words, as in **Up to 2 phases at once**. It opens the Settings tab's choice in place, and a change in one shows in the other (mockups 4.1, 6.1 and 6.2).
  - Replaces in part: AC-MODE-04 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (where the choice is shown and changed during a run; the rest remains).

- [ ] **AC-PARALLEL-02 — A heading over the cards says how many phases are in progress and what comes next.** It counts the phases in progress, paused or to resume, and says what starts next and when, or what is held up and by what, as in "Phase 6 starts when one finishes" or "Phases 5 and 7 wait for phase 3" (mockups 4.5, 4.9, 5.1 and 5.8).
  - Replaces in part: AC-PAGE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (what comes next stands over the cards, not beside the state, and the maximum on the button there; the rest remains).

### Pause and Go On

Pausing says what it does before it is chosen, and one press goes on from it.

- [ ] **AC-PAUSE-01 — Pause explains its two choices, and choosing one acts at once.** **Pause**, or **Pause the run** when phases run at once, opens **Pause now** and a pause after what is in progress, as in **Pause after these phases**. A line says what each does or, for a session Kiln can't stop at once, such as one on Codex, what happens instead. There is no further question (mockup 6.8).
  - Replaces in part: AC-PAUSE-01 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (where the choices open and how they are worded; the rest remains).

- [ ] **AC-PAUSE-02 — A pause can be taken back until it takes hold.** While Kiln is stopping what runs, the page says so and offers **Cancel**. While it lets what is in progress finish, the page says what it is finishing and offers **Keep going instead** (mockup 6.8, once **Pause after these phases** is pressed).
  - Replaces in part: AC-PAUSE-03 and AC-PAUSE-04 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (how the page words a pause that hasn't taken hold; the rest remains).

- [ ] **AC-PAUSE-03 — One press goes on with everything a pause stopped.** After **Pause now**, one line over the cards says the run is paused and has **Resume them all**. Each card can also resume its own phase alone, as today, with a note to the agent if the person wants (mockup 5.8). When the run was paused with nothing in progress, the next phase's card says why nothing is running and has **Resume** (mockup 5.9).
  - Replaces in part: AC-STOP-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (one press also resumes every phase the run's pause stopped; the rest remains).
  - Replaces in part: AC-PAUSE-05 and AC-PAUSE-06 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (how a paused card is arranged and worded; the rest remains).

### Know What Kiln Needs and How to Go On

A stop says what is missing, in the place where the work was, and gives every way on.

- [ ] **AC-STOP-01 — Stopped work keeps its card, which says what is missing and offers two ways on.** The card is marked **Needs you**. It lists each thing the work still lacks and gives the agent's last message in its own words. When the session itself said it was asking something, the question stands in place of the list; Kiln never guesses that one was asked. Below them are a reply with **Resume**, and a terminal command with **Check again** (mockups 5.1, 5.2 and 5.5). A requirements stage, a phase, an audit, the final pull request and a merge all use this card, and so does the preflight, without the reply. The rest of the page stays as it was.
  - Replaces in part: AC-STOP-02 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-PAGE-02 in `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-prd.md`, AC-NEXT-01 and AC-NEXT-02 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md`, and AC-CASE-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (a card on the run page, with these headings and this order, in place of a page of its own; the rest remains).

- [ ] **AC-STOP-02 — Every stop has a terminal command that goes on from it.** It is on the card or, at a review, in the Review tab, never behind a link. Every command looks the same, with an icon that copies all of it.

  | Kiln waits because | The command |
  |---|---|
  | A session asked something, ended early, was paused or was interrupted | Reopens that conversation in the agent it ran on (mockups 5.1, 5.2, 5.4 and 5.8) |
  | A stakeholder review or the final pull request is waiting for the person | Reopens the conversation that wrote it (mockups 2.1 and 7.1) |
  | Kiln itself found a problem, such as a phase plan it can't read, a feature branch that isn't current or a session it couldn't start | Starts a new session that is told what Kiln found, and a line says so (mockup 5.3) |
  | The conversation can't be reopened | Starts a new session that is told where the work stands, and a line says so |
  | Kiln's billing rules don't allow a terminal session | None; the reason stands in its place, as today |
  | The run was paused with nothing in progress | None; **Resume** starts what is next (mockup 5.9) |

  - Replaces in part: AC-STOP-05 and AC-STOP-06 in `docs/prds/kiln-v1/kiln-v1-prd.md`, and AC-CASE-02 and AC-CARRY-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (a command that starts the new session takes the place of a prompt to copy, and a phase Kiln couldn't start has one too; the rest remains).
  - Replaces in part: AC-PAGE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` and AC-MERGE-01 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (a stop of the whole run and a pull request waiting for the person have a command; the rest remains).

- [ ] **AC-STOP-03 — A stop of the whole run has one card above the others.** It says what Kiln found, that nothing new starts, which phases carry on, the command, and **Check again** (mockup 5.3). After Kiln is reopened, a card in the same place says how each session goes on, with one **Resume Kiln** for all of them (mockup 5.4).
  - Replaces in part: AC-PAGE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (the same card shows when no phase is in progress; the rest remains).

- [ ] **AC-STOP-04 — A wait for usage says when it ends.** The card of the waiting work says which limit is used up and when it resets, and that the work then goes on by itself. It has **Resume now**, and the command that signs in to another account of that agent (mockup 4.11).

- [ ] **AC-WAIVE-01 — Going on without a fix is offered once Check again still finds something missing.** The choice then appears beside it: **Mark phase 3 done anyway** for a phase, in the same words for other work, or **Carry on without fixing it** for a problem with the phase plan (mockups 5.6 and 5.7). What can be passed over is what can be today, so a feature branch that isn't current and a stopped merge have no such choice.
  - Replaces in part: AC-WAIVE-02 and AC-WAIVE-04 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md` (the choice isn't shown until then, and its name; what they say of the preflight and of a stop that is only Kiln's record remains, with the rest).

- [ ] **AC-WAIVE-02 — Going on without a fix says exactly what will happen, and asks once.** It names what Kiln will do, such as which phase document it builds from and which it leaves out, or that uncommitted work will be missing from the final pull request. It asks for no reason. What was waived stays marked on its row in the plan (mockups 5.6 and 5.7).
  - Replaces in part: AC-WAIVE-03 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md` (it asks once before anything is waived; the rest remains).

### Look Closer at One Session

One press leads to everything a session said and did, and the way back is easy to see.

- [ ] **AC-SESSION-01 — The session page shows what the agent said and did, in order.** **Watch the session** opens it while a session runs, and **Read the session** once it has ended. It keeps the PRD's header and bar, and repeats the card's strip with the start time added. Times are on at first, and command output is a press away, or all shown. The message field is under it. Beside it are the steps, Pause, the commits and the terminal command (mockups 6.3 and 6.4).
  - Replaces in part: AC-WATCH-05, AC-WATCH-06 and AC-LOOK-02 in `docs/prds/kiln-v1/kiln-v1-prd.md`, and AC-LIVE-01 and AC-LIVE-03 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (the page's header, what is shown at first, and where the message field and the pause choices stand; the rest remains).

- [ ] **AC-SESSION-02 — Phases in progress have a tab each on the session page.** Its **Pause now** pauses that phase alone, and says which phases carry on and which wait for it (mockup 6.3).

- [ ] **AC-SESSION-03 — The command that takes a session over shows once the session has stopped.** While the session runs, its place says to pause it first, so two sessions never work on the same files (mockup 6.3, SESSION-001).

- [ ] **AC-MESSAGE-01 — A message field stands where Kiln can deliver a message, and a line says so where it can't.** Phases and audits running on Claude Code, Cursor CLI or Antigravity CLI can be sent a message wherever they can today, and the page shows whether the agent received it. A phase on Codex says it can't be messaged (mockup 4.7). A requirements stage takes feedback whichever agent it runs on, as today. The preflight, the session that opens the final pull request and the merge can be neither messaged nor paused, and one line says so (mockup 7.3).

- [ ] **AC-BACK-01 — Every way back looks the same, and the browser's back button works.** **All work** above a PRD's pages, **Back to the run** on the session page and the way back from Model defaults are the same button at the top left. The browser's back button returns to the page and tab the person came from.
  - Replaces in part: AC-LOOK-02 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-VIEW-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` and AC-NAV-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (how the way back looks and where it stands; the rest remains).

### See How Close an Account Is to Its Limit

The accounts a run uses stay in view beside its work.

- [ ] **AC-ACCOUNTS-01 — The Accounts card stands in the same place on the start page and the run page.** It is in the right-hand column from before the start until the merge is over; on the session page the steps and Pause stand there instead. It shows every limit of each account in use, with how much is used, when it resets and its fallback mark; one line for each fallback; when the limits were last read, with **Refresh**; and **Show every limit** (mockups 1.1, 4.5 and 7.1). An agent that none of the PRD's choices name isn't listed.
  - Replaces in part: AC-ACCT-01, AC-ACCT-03 and AC-ACCT-04 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md`, AC-WATCH-08 in `docs/prds/kiln-v1/kiln-v1-prd.md`, AC-LIMIT-01 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` and AC-CARD-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (which agents are listed, and what an entry shows before **Show every limit** is pressed; the rest remains).

- [ ] **AC-ACCOUNTS-02 — An account close to its fallback says so and offers another account.** Once the limit that decides is at 80% or more, its entry says how many points are left before new work falls back and to which agent, or, once it is past the mark, where the next work starts. **Use another Claude account**, named for the agent, shows the command that signs in to one (mockups 4.11 and 6.7).
  - Replaces in part: AC-NEXT-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (how the line is worded; the rest remains).

### Watch the Merge Happen

The pull request waits, merges and finishes on the same page as everything before it.

- [ ] **AC-MERGE-01 — A pull request that waits for the person says so.** With **Wait for me** chosen, the run reads **Needs you** once the pull request is open. The card says which pull request is ready and how long it has waited, says in one sentence what the merge will do, and has **Merge with Claude**, named for the agent, and a link to the pull request on GitHub. Kiln merges only when that button is pressed (mockup 7.1). When **Merge automatically** was chosen and Kiln holds the merge back, the card says why (mockup 7.7).
  - Replaces in part: AC-MERGE-01 and AC-MERGE-11 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (how the card is arranged and worded; the rest remains).

- [ ] **AC-MERGE-02 — A merge shows its work like the rest of the run.** Pressing the button starts the merge on the same card, which shows what AC-NOW-01 says and the last three actions, with **Watch the session** as its main button (mockups 7.2 to 7.4). Once it has merged, the card says when, with the session's own summary (mockup 7.5). The Models and Settings tabs show what the PRD ran with: while the pull request waits, only what the merge uses can still be changed, and once the merge starts nothing can (mockups 7.8 and 7.9).
  - Replaces in part: AC-MERGE-05 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (where a merge's work shows; the rest remains).

- [ ] **AC-MERGE-03 — What GitHub says stands beside what the agent says.** While the pull request waits and while it merges, the card shows three facts Kiln reads from GitHub itself, never from the agent's words: whether the pull request is up to date with its base branch, its checks, each listed on request, and whether it is merged. Kiln reads them again every few minutes while the merge runs, and shows when it last did; when GitHub can't be read, the card says so and keeps the last reading (mockup 7.2). A repository without checks has no line for them. With several pull requests, each has its own facts, in the order they merge (mockup 7.6).
  - Replaces in part: AC-MERGE-07 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (Kiln also reads the checks, and reads each pull request while it waits and while it merges; the rest remains).

### The Same Thing Is Always in the Same Place

A person who has learned one page of a PRD knows the others.

- [ ] **AC-SAME-01 — The choices don't depend on how a run started or how far it has got.** From before the start until the pull request is merged, the tabs, their rows, and the order, names and controls of those rows are the same whichever way the run started. What no longer applies stays in its place, says so and can't be changed.
  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-LOOK-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (the pages this change draws follow its mockups; the rest remains).

- [ ] **AC-SAME-02 — Each shared part is built once and used wherever it appears.** The bar, the plan, the Models tab, the Settings tab, the model editor, the choice of how many phases run at once, the card of work in progress, the Accounts card, and a command with its copy icon are one control each. A PRD has three pages, the start page, the run page and the session page, in different states.

- [ ] **AC-SAME-03 — The pages work on a phone.** At 390 pixels wide, the start page, the run page, the session page and Model defaults show everything in one column, with no sideways scrolling. Only a line too long for its place, such as a label in the bar or a command, is shortened, and what it says in full is a press away (any mockup, narrowed).

- [ ] **AC-KEEP-01 — What today's pages show and the mockups don't draw keeps a place.** Each keeps today's words and controls and stands where the table says.

  | Today's | Stands |
  |---|---|
  | Source files, the commit they are at, a plan being read, unreadable or changed | In the Plan tab's Requirements section |
  | A draft's key statements, and feedback waiting, read or applied | Under the stage's card |
  | Why a branch can't be used, which checkout is used, linked documents Kiln didn't follow, bringing a branch up to date | In the Settings tab's Branch section |
  | What a setting does, and what skipping a step or an audit costs | Under its row, or behind the icon beside its name |
  | The refinement tick at a final review, when Kiln didn't run every refinement | On the start card |
  | A phase's file, repositories, skipped steps, commit, waiting time and why it has its kind of work, **Changed by you**, and that a phase needs the person there | On its row in the plan |
  | Items for the person, refused actions, messages not delivered, checks that couldn't finish, work that is already complete, starting again, permission for an early merge asked for late, and any other choice a stop offers | On the card of that work |
  | An account's name, plan, billing, credits, problems and unknown limits, and separate charges | In that agent's entry on the Accounts card |
  | An audit's results, the session's ID, how and when it ended, why it ran on a fallback, and what was waived | On the session page |
  | Early deliveries, closing audits, **For you**, bringing the local base branch up to date, checking for new phases, and earlier deliveries | Under the pull request |
  | The Folder missing page, the notices across the top, **Reset Kiln for this PRD** and **Exit Kiln** | Where they are, with this change's models table and Accounts card on the Folder missing page |

- [ ] **AC-CLI-01 — What is new during a run also works from a terminal.** With a run under way, the `kiln` command can save its settings as the person's defaults, go back to them, and resume every phase a pause stopped. `kiln status` gives each stop's command and what GitHub last said of each pull request. Choosing settings before a run starts stays in the browser.

- [ ] **AC-GUIDE-01 — The guides describe the new pages.** The README and `docs/kiln-command-line-and-bot-control.md` name things as the pages do, and cover saving settings as defaults and AC-CLI-01's commands. The README keeps the list of what Kiln may do with a person's code, and its picture shows the new run page.

## Design to Build

The mockups start from the design the owner approved on 2026-12-22, after going through the start page, the three tabs, the start card, the run page, a phase that needs the person and the merge over several rounds.

**Design.** These are built in the mockups' arrangement, on the pages named:

- The header's state line and the bar: on the start, run and session pages.
- The tabs, their order and the start card: on the start page. The same tabs below the cards: on the run page.
- The Models tab: on the start and run pages, and as the table of Model defaults. The model editor: in that table and on the plan's rows.
- The Settings tab: on the start and run pages. Its choice of how many phases to build at once: also over the run page's cards.
- The plan: on the start and run pages.
- The Review tab: on the start page at a review.
- The card of work in progress in each of its states, the card for a stop of the whole run and the card after a restart: on the run page.
- Pause and its two choices: on the run page and the session page.
- A terminal command with its copy icon: on the run page, in the Review tab, on the session page and in the Accounts card.
- The Accounts card: on the start and run pages.
- The merge's card with GitHub's three facts, and the pull request beneath it: on the run page.
- The session page as a whole, and the button that leads back.

**Context.** These are drawn only to show where the design sits:

- Kiln's header across the top of every page, which stays as it is.
- All sample content: the project, its phases, the agents' sentences, every time, count and percentage, the pull request and its checks. The nine stage names stand for the list Kiln reads from the installed method, and the models for what each provider offers. The models chosen are one person's saved defaults; the ones Kiln comes with don't change.
- The light strip across the top of the mockups, which is for the reviewer.

The mockups depart from the approved design in these places: the command that takes a session over shows only once the session has stopped (SESSION-001); **Allow early merges** isn't part of the saved defaults (DEFAULTS-002), and the start card says when it is on; the time figures say that the audits and the merge aren't counted; and signing in to another Claude account uses the command Kiln gives today. They also draw states the approved design left out: a PRD without audits (1.5), the early review (2.5), a start that is held back (3.3), several repositories (3.4 and 7.6), a wait for usage (4.11), a stopped requirements stage (5.5), going on without a fix (5.6 and 5.7), a paused run (5.8 and 5.9), choosing how to pause (6.8), Model defaults (6.9), an automatic merge held back (7.7), and the tabs at the merge (7.8 and 7.9).

## Out of Scope

- Logos of the agents. Their owners' permission would be needed, and nobody has asked, so agents are named in words.
- One control that sets a whole column of models at once.
- What else a person can do at a stopped audit, beyond its reply, its command and **Check again**. That is a change of its own, Kiln Run It Again.
- A stop when an audit has used all its loops. Kiln goes on to deliver, as today.
- Which phases run together, how they merge back and how Kiln picks what runs next.
- The home screen beyond the words in AC-JOURNEY-04, and the update notice.
- The models and settings Kiln comes with.
- Starting a run, or choosing its settings beforehand, from a terminal.
- Any change to an Enso Method skill.
- Left to the technical design: how often exactly GitHub is read, how a session says that it is asking a question, how far work in progress moves the bar's marker, and the names of the new terminal commands.
