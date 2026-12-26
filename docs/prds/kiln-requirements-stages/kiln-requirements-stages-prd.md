# PRD: Kiln Requirements Stages

**Source:** Doug's request and decisions, 2026-11-22 and 2026-11-23: let Kiln carry the requirements half of the Enso Method as well as the build, from writing the PRD to the phase plan, stopping only where a person's review is worth the wait.

**Changes:** [Kiln v1](../kiln-v1/kiln-v1-prd.md), which starts only from a PRD that is already refined, designed and split into phases. Builds on Kiln Phase Model Tiers (`docs/changes/kiln-phase-model-tiers/` on `develop`), which owns the model shown on every plan row and the Model defaults page.

**Assumptions:** [Kiln Requirements Stages assumptions](kiln-requirements-stages-assumptions.md)

**Review alongside:** the mockups of [the home screen](mockups/kiln-requirements-stages-1-home.html), [the home screen with nothing found](mockups/kiln-requirements-stages-2-home-nothing-found.html), [the home screen from a folder of repositories](mockups/kiln-requirements-stages-3-home-folder-of-repositories.html), [before Start](mockups/kiln-requirements-stages-4-before-start.html), [before Start while the plan is read](mockups/kiln-requirements-stages-5-before-start-reading-the-plan.html), [before Start when the plan can't be read](mockups/kiln-requirements-stages-11-before-start-plan-not-read.html), [before Start for a PRD started by hand](mockups/kiln-requirements-stages-15-before-start-prd-started-by-hand.html), [running while the PRD is refined](mockups/kiln-requirements-stages-6-running-prd-refinement.html), [running after the method was updated](mockups/kiln-requirements-stages-7-running-after-method-update.html), [Needs you for a requirements stage](mockups/kiln-requirements-stages-13-needs-you-for-a-stage.html), [the early review](mockups/kiln-requirements-stages-8-early-review.html), [the early review again after feedback](mockups/kiln-requirements-stages-12-early-review-after-feedback.html), [the final review and Start](mockups/kiln-requirements-stages-9-final-review-and-start.html), [the final review when the phase plan is missing](mockups/kiln-requirements-stages-14-final-review-no-phase-plan.html), [before Start when the branch name is taken](mockups/kiln-requirements-stages-16-before-start-branch-name-taken.html) and [Model defaults](mockups/kiln-requirements-stages-10-model-defaults.html)

## Summary

Kiln can start from source material instead of a finished set of requirements. It writes the PRD, refines it, writes and refines the technical design and writes the phase plan, each in a fresh agent session using the Enso Method skill for that stage. It waits for the person once, at an early review made from the refined PRD, and always stops at a final review before the build. The person can give feedback at any moment without stopping anything, and the build never starts by itself.

Kiln also gets a home screen that lists what it can work on: source material ready for a PRD, and every PRD under way with the stage it reached. A PRD started by hand can be handed to Kiln at any stage, and every stage can still be run by hand.

## Business Context

Kiln starts today where planning ends. A person writes the PRD, refines it, writes and refines the technical design, makes the stakeholder review and splits the work into phases, each in its own chat, and only then runs `kiln run`. Between those chats the person does little except start the next one. The two refinements each run for hours, so a person who is away when one finishes loses that time. This is the same waiting Kiln removed from the build.

The requirements are also where a person's attention pays most, and reading is a real cost. Kiln therefore asks for one good review, placed where a change is cheapest, and forces no reading anywhere else.

The Enso Method changes often: its stages are split, merged and renamed. Kiln aims to keep working with a method installed after it, without the two being updated together, by following what the method has done rather than holding a list of its skills. That aim stops where protecting against a change would add more complexity than it is worth: an occasional break is accepted and fixed in Kiln when it happens.

Six terms recur below:

- **Source material** is what a PRD is written from, committed in the repository: a brief with its mockups or prototype, a requirements intake record, or a planned PRD in an initiative.
- A **requirements stage** is one step of the Enso Method between source material and the build, such as writing the PRD or refining the design. Each runs in one agent session.
- The **requirements plan** is the list of requirements stages for one PRD, in order, shown before and during the run.
- The **installed method** is the copy of the Enso Method on the computer Kiln runs on. When Claude Code and Codex each have a copy, the plan is read from the copy of the agent that reads it (AC-MODEL-02), and each stage's session uses its own agent's copy.
- The **early review** and the **final review** are the two points where Kiln stops for the person: after the PRD is refined and before any design, and at the end of the requirements, before the build.
- The **shared branch** is the branch new work is cut from, which Kiln calls the base branch today.

## Acceptance Criteria

### Start from source material, or from wherever the work stands

A person points Kiln at what they have, and Kiln works out what comes next. There is no separate mode for requirements.

- [ ] **AC-BEGIN-01 — `kiln run` accepts source material.** `kiln run` followed by a source material folder opens Kiln's browser view on that work, as it does for a PRD folder today. A planned PRD is started from the home screen, or from a terminal by naming its initiative and the PRD.
  - Replaces in part: AC-START-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (`kiln run` also accepts a source material folder, and an initiative with one planned PRD named; the rest remains).
- [ ] **AC-BEGIN-02 — Kiln starts only from source material it can name.** Kiln starts from the three kinds in the table until a PRD or initiative is written from them (AC-HOME-13), and `kiln run` on source material Kiln started a PRD from opens that run. Otherwise it opens nothing, and says in the terminal either which document is missing or which PRD or initiative was written from the material.

  | Kind | What Kiln looks for |
  |---|---|
  | Brief | The brief file the Enso Method names for a folder under `source-material/` |
  | Intake record | `source-material/{name}/{name}-requirements-intake.md` |
  | Planned PRD | A row with status `planned` in `docs/initiatives/{name}/{name}-initiative-prds.md` |

- [ ] **AC-BEGIN-03 — Source material must be committed on the shared branch.** When the source material is not committed on the shared branch, Kiln says so in the same way, names what to commit and does not start.
- [ ] **AC-BEGIN-04 — A PRD started by hand continues from where it stands.** `kiln run` on a PRD folder whose requirements are not finished shows where the PRD stands, as the home screen does (AC-HOME-04, AC-HOME-13), and Start continues from there. The first session finds the next stage (AC-PLAN-06), so no stage whose result is already in the documents runs again. A PRD whose refinement or stakeholder-feedback round is part-way through, with work not yet committed, is the exception: Kiln opens nothing and says where that work is and that it must finish or stop first.
  - Replaces in part: AC-START-02 and AC-START-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a PRD folder whose requirements are unfinished isn't stopped for a missing design or phase documents, and before Start shows where the PRD stands in place of the phase plan; the rest remains).
  - Replaces in part: AC-FROM-02 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (before Start, a PRD whose requirements are unfinished shows where it stands in place of the phase plan; the rest remains).
- [ ] **AC-BEGIN-05 — A PRD that already has its phase plan starts as it does today.** For a PRD whose phase plan was written before Kiln was pointed at it, Kiln shows today's screen before Start, has no stakeholder review made and adds no stage or stop.
  - Superseded in part by: AC-START-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a PRD whose phase plan is already written starts from this page; the rest remains)
- [ ] **AC-BEGIN-06 — Source material gets its feature branch when the PRD draft starts.** Kiln cuts the feature branch and its worktree from the shared branch as the first stage starts. The branch is named from the source material's folder, or from a planned PRD's directory, and the person can change the name before Start, as today. When a branch of that name already exists, locally or on origin, and holds nothing the shared branch lacks, Kiln proposes the name with the next free numeric suffix (`-2`, `-3`) instead, and says beside the field which branch has the name and that it is merged. When the name in the field belongs to a branch that has commits the shared branch lacks, the field says where that branch is, how many such commits it has and its last commit, Start is held, and one button puts the next free name in the field. Kiln never builds on that branch, and every new name is cut from the shared branch, never from the branch that has the name ([mockup](mockups/kiln-requirements-stages-16-before-start-branch-name-taken.html)). Once cut, the branch and worktree keep their names, and the run stays with the PRD when the method renames the PRD's folder. Every requirements stage and every build phase lands on that branch, and one pull request closes it.
  - Replaces in part: AC-START-07 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a start from source material is named from the source folder or the planned PRD's directory; the rest remains).
  - Replaces in part: AC-SPACE-01 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (a start from source material is named from the source folder or the planned PRD's directory; the rest remains).
  - Replaces in part: AC-FROM-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (a start from source material always cuts a new branch; the rest remains).
  - Replaces in part: validated assumption UI-003 in `docs/prds/kiln-v1/assumptions.md` (for a start from source material, a merged branch's name is passed over for the next free one, and a taken name's message says what the branch holds and offers the next free name).
  - Superseded in part by: AC-START-03 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (before Start, the person can also choose the base branch, the worktree and a feature branch that already exists; the rest remains)
- [ ] **AC-BEGIN-07 — Before Start shows what Kiln found.** For source material, the screen before Start lists the documents Kiln will write the PRD from, the commit they are at and the feature branch it will cut. Nothing works on the PRD until Start. Until the PRD's folder exists, every screen of the run names the source material folder, or the initiative and planned PRD, where it would name the PRD folder. Above the title, the screen before Start says which shared branch the source material is on, and once Start has run every screen of the run names the feature branch there.
  - Replaces in part: AC-START-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` (for source material, the screen before Start shows what Kiln found in place of the PRD's documents and phase plan; the rest remains).
  - Replaces in part: AC-FROM-02 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (for source material, the screen before Start shows what Kiln found in place of the phase plan; the rest remains).
  - Replaces in part: AC-LOOK-05 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a run names its source until its PRD folder exists; the rest remains).
  - Superseded in part by: AC-STEPS-01 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md` (the screen before Start also shows Each implementation phase runs and the Audit loops settings; the rest remains)
- [ ] **AC-BEGIN-08 — A PRD started on a branch of its own continues on it.** For a PRD whose documents are on a branch that hasn't merged, such as the branch the method makes for a PRD started by hand, the screen before Start has that branch selected under **Start from**, and every stage and phase lands on it.
  - Replaces in part: AC-FROM-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (which branch is selected first; the rest remains).
  - Superseded in part by: AC-PICKUP-06 in `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md` (the branch the home screen's line reads is selected, not the newest holding the PRD's documents; when that line reads the base branch, AC-FROM-01 decides, even with an unmerged branch holding them).

  Added in refinement.

### See the whole plan before anything runs

A person sees every stage Kiln intends to run before pressing Start, as they see every phase of a build today. The list comes from the installed method, so it is right for the method the person actually has.

- [ ] **AC-PLAN-01 — The requirements plan lists every stage, then the build.** Before Start and while running, the plan shows each requirements stage in order, with the method's name for the skill it runs, followed by one row for the build. The two stops are marked on the stages they follow. Where the method makes no stakeholder review at a stop, the review Kiln has made there (AC-PLAN-08) is a row of its own.
  - Replaces in part: AC-WATCH-01 and AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the plan gains requirements-stage rows and Kiln's review rows before the build, and the changed screens follow this PRD's mockups; the rest remains).
  - Replaces in part: AC-LOOK-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (the changed screens follow this PRD's mockups; the rest remains).
  - Superseded in part by: AC-WHY-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the failing rows leave the side panel its Needs you mockup draws; the rest of the layout remains).
  - Superseded in part by: AC-PLAN-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the stages stand in a section, and the build has sections of its own in place of one row; the rest remains)
- [ ] **AC-PLAN-02 — The plan comes from the installed method, not from Kiln.** Kiln holds no list of the Enso Method's requirements stages or skills. With an installed method whose stages differ from today's, such as two stages merged into one or a skill renamed, Kiln shows and runs that method's stages with no change to Kiln.
- [ ] **AC-PLAN-03 — The plan is read once and kept until the installed method changes.** Kiln starts reading the plan when the home screen opens or `kiln run` starts, whichever is first. On a metered route needing billing approval, it waits until the person approves billing for a PRD before Start. Kiln reuses it for every PRD, and reads it again when the installed method changes. The screen says the plan was read from the installed method and when that method was last updated, never a version number. **Read again** reads it on request.
  - Replaces in part: AC-START-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a session that reads the requirements plan may run before Start; nothing works on the PRD until Start; the rest remains).
- [ ] **AC-PLAN-04 — While the plan is being read, the screen says so.** It shows that Kiln is reading the plan and how long it has taken, and states what holds whatever the plan turns out to be: the wait at the early review, the stop at the final review, and that the build never starts by itself.
  - Superseded in part by: AC-READING-03 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (on the home screen's list page, the progress line stands in for the line saying the plan is being read; the rest remains).
- [ ] **AC-PLAN-05 — Start never waits for the plan.** Start works while the plan is being read. When it can't be read, Kiln says so and why, Start still works, and the plan fills in as stages run.
- [ ] **AC-PLAN-06 — Each stage's session decides what runs, and reports it.** Each stage's session finds where the PRD stands with the installed method and runs the next requirements stage, never a step that comes before the PRD is written (Out of Scope). It ends with a report in a form Kiln owns, holding what the table lists. When what it ran or what comes next differs from the plan, Kiln corrects the plan and says what changed.

  | Session | The report says |
  |---|---|
  | Every stage or feedback session | What it ran, in the method's own name; what the method puts next, and which milestone (AC-PLAN-08) that step is expected to reach; which milestones the PRD has now reached; what it did with each message it read |
  | The session that drafted the PRD | The few statements the PRD hangs on, and what it leaves out (AC-NOTE-01) |
  | A session that applied feedback | What changed (AC-EARLY-04) |

- [ ] **AC-PLAN-07 — A method updated during a run changes the plan, not the work done.** When the installed method changes while a PRD is running, Kiln reads the plan again before the next stage starts; a stage already running finishes on the copy it started with. A notice says when the method was updated and what changed in the plan. Finished stages keep their record, and the run carries on.
- [ ] **AC-PLAN-08 — Kiln's stops follow milestones, not stages.** A milestone is a point the PRD has reached, whichever stage or person took it there. Kiln knows the four in the table, never which skill reaches them, and acts on each before any later stage runs, including one reached by hand before Kiln was pointed at the PRD, unless its phase plan was already written (AC-BEGIN-05).

  | Milestone | What Kiln does |
  |---|---|
  | The PRD is refined, and no design work has begun | The early review (AC-EARLY-01, AC-EARLY-05). When no stakeholder review has been made since the PRD was refined, Kiln first has the method make one from it |
  | The design is ready | No stop. The Refining the design row stops applying (AC-MODEL-02) |
  | A stakeholder review was made | Each stop opens the latest review |
  | The requirements are finished: the phase plan is written, or the method puts the build next | Stops at the final review (AC-FINAL-01). When what the latest review is made from changed after it was made, or the technical design changed after its overview was made, Kiln first has the method refresh them |

### Run each stage in its own session

Each requirements stage runs like a build phase: one fresh session, in the feature's worktree, checked before Kiln moves on.

- [ ] **AC-STAGE-01 — One fresh session for each stage.** Kiln starts a new agent session in the worktree for each requirements stage, and the session uses the installed method to run it.
- [ ] **AC-STAGE-02 — A stage is finished only when its work is on the feature branch.** Kiln acts on the first row of the table that fits, and whenever it moves on the branch is pushed: by the session, or by Kiln when the session has not pushed it.
  - Superseded in part by: AC-EXIT-04 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (while the home screen waits to exit, or a run started with `kiln run` waits on its own exit, a passing check pushes the stage's work and starts nothing more).
  - Superseded in part by: AC-RETRY-01 in `docs/changes/kiln-run-it-again/kiln-run-it-again-prd.md` (a requirements stage launch that ended before it began is launched again before it goes to Needs you).

  | How the stage ends | What Kiln does |
  |---|---|
  | Its session reports the stage finished, with everything it changed committed on the feature branch | Moves on |
  | Its session reports that the method puts a step before the PRD draft next, such as cutting the material into an initiative | **Needs you**, naming that step for the person's own session, with only **Reset Kiln for this PRD** |
  | At Needs you, **Check again** finds everything committed, whether or not the person finished the stage themselves | Moves on; the next session finds where the PRD stands (AC-PLAN-06) |
  | Any other way | **Needs you**, as a phase does |

  - Replaces in part: AC-GIT-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Kiln pushes the feature branch after each requirements stage; the rest remains).
  - Superseded in part by: AC-STOP-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a stop for a step before the PRD is a card on the run page and has a terminal command; the rest remains)
- [ ] **AC-STAGE-03 — The running screen shows every stage's state.** Each finished stage shows how long it took and the commit it pushed. The running stage shows the skill it is running, its model and how long it has run. The stages still to come are listed after it. The PRD's totals count, from Start, every requirements session Kiln runs for it as running time, and the time it stands at either review as waiting, as at Needs you. A plan read serves every PRD and counts toward none.
  - Replaces in part: AC-WATCH-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the header names the requirements stage running, or the review it waits at; the rest remains).
  - Replaces in part: AC-TOTAL-02 in `docs/changes/kiln-prd-time-totals/kiln-prd-time-totals-prd.md` (the counted sessions include the requirements sessions, and waiting time includes both review stops; the rest remains).
  - Superseded in part by: AC-JOURNEY-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (in the header, a running stage is named by its number, and a review the run waits at reads **Needs you** and is named beside the state; the rest remains)
- [ ] **AC-STAGE-04 — A stage session gets what a phase session gets.** Each control and safeguard in the table works for a requirements stage as it does for a phase.
  - Superseded in part by: AC-WHY-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the heading of a stage's Needs you page when its session finished and only Kiln's push failed; the controls are unchanged).

  | Today, for a phase | For a requirements stage |
  |---|---|
  | **Message Claude** | Delivers a message to the running stage's session as feedback (AC-TALK-01) |
  | **Pause now** and **Pause after** | Pause now stops the stage's session so it can be resumed. Pause after lets the session finish and Kiln push its work, then holds before Kiln starts its next session, whether a stage, feedback or a review. Neither is offered at a review or at Needs you, and a stop at either review ends a pause still pending, so none carries past Continue or into the build |
  | **Needs you**, with the reply box, the takeover command and **Resume** | The same screen. On **Resume** with everything committed, Kiln goes on and the reply is feedback (AC-TALK-02). With work left, Kiln names what to commit at a review (AC-EARLY-03), and elsewhere resumes the stopped session with the reply |
  | **Check again** and **Mark {stage} complete** at Needs you | Check again keeps the stop and the time Kiln stopped, and records a new check run, as at a phase's stop. Once a check run after the stop still fails, **Mark {stage} complete** is usable, as at a phase (AC-WAIVE-02 to AC-WAIVE-06): it waives every failing item, saves the waiver as the requirements stage's, and Kiln goes on as when Check again passes: it pushes the feature branch, unless the push is the item waived, and the next session finds where the PRD stands when the stage's report did not say. The waiver covers that stage's completion only: later stages and final delivery check their own work again. The stage's row, and its line in `kiln status`, then show "N check(s) waived". When the results changed since that check run, nothing is waived and the page says what changed. When Kiln's push fails, nothing is marked complete and the page says why. A stop naming a step before the PRD draft offers only **Reset Kiln for this PRD** (AC-STAGE-02) |
  | A usage limit reached | The same wait or fallback, by the person's settings |
  | The terminal closed or Ctrl+C | `kiln run` again continues from the stage that was running |
  | Billing checked before each launch, and approved before Start | Covers every session Kiln starts for the requirements, reading the plan (AC-PLAN-03) and applying feedback included |

  - Replaces in part: AC-WAIVE-04, AC-WAIVE-09 and AC-WAIVE-10 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md` (at a requirements stage, a waiver completes the stage as a passing Check again does, pushing the feature branch first unless the push is the item waived, and refuses when that push fails; it is not carried to later checks; the stage's row and status line show the waived count; the rest remains).
  - Replaces in part: AC-PAUSE-01 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (for a requirements session, the After choice names the stage and waits before Kiln's next session; the rest remains).
  - Replaces in part: AC-VIEW-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a stop at either review ends a pending end-of-activity pause, so none carries past Continue or into the build; the rest remains).
  - Replaces in part: AC-AUTO-01 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (a requirements session that hits a usage limit waits too, not only a phase or pull-request session; the rest remains).
  - Replaces in part: AC-BILL-05 in `docs/changes/kiln-billing-safeguards/kiln-billing-safeguards-prd.md` (an approval also covers the session that reads the requirements plan before Start, whose plan then serves every PRD; the rest remains).
  - Replaces in part: AC-RETURN-02 in `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-prd.md` (for a requirements stage, Resume with everything committed goes on without a separate advance, and the reply becomes feedback; the rest remains).
  - Replaces in part: AC-ACT-02 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (for a requirements stage, Resume with everything committed goes on without a separate advance, and the reply becomes feedback; the rest remains).
  - Superseded in part by: AC-STOP-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a stop for a step before the PRD is a card on the run page and has a terminal command; the rest remains)
  - Superseded in part by: AC-WAIVE-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the name of **Mark {stage} complete**, and that it isn't shown until then; the rest remains)
- [ ] **AC-STAGE-05 — The terminal shows and controls the same things.** `kiln status` shows the requirements stage a PRD is at and either review it is waiting at. Sending feedback, continuing past the early review and starting the build each have a command that does what the screen's control does.
  - Replaces in part: AC-ACT-01, AC-ACT-03, AC-SEE-01, AC-SEE-02 and AC-SEE-07 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (`kiln feedback` and `kiln start-build` join the commands, `kiln settings` takes the early review setting and `kiln model` a stage; `kiln continue` also continues past the early review; status and run commands take any path `kiln run` accepts, list a run from source material by its start path, and show the requirements stage, the review waited at and the feedback; the rest remains).
- [ ] **AC-STAGE-06 — The build never starts by itself.** No setting and no command given before the final review starts the build; only the person does, at the final review — either directly with **Start the build**, or by choosing **Start the build** when sending feedback there or while that feedback is being worked in (AC-FINAL-03, AC-FINAL-04, AC-BEGIN-05).

### Show what the PRD hangs on, without waiting

A person can catch a wrong turn minutes after the draft, before hours of refinement are spent on it, and is never made to read anything.

- [ ] **AC-NOTE-01 — The draft's key statements are shown while the refinement runs.** When the PRD is drafted, the running screen shows the key statements and what the PRD leaves out, from the drafting session's report (AC-PLAN-06), marked as not waiting for an answer. When the report gives none, nothing is shown. The run carries on whether or not the person reads them.
- [ ] **AC-NOTE-02 — The early review replaces them.** When the early review is ready, they are no longer shown.

### Give feedback at any time

There is one rule for the person: say it whenever it comes to mind, and never stop anything to say it.

- [ ] **AC-TALK-01 — The running screen takes feedback during every requirements stage.** A message sent while a stage's session is running is delivered to that session, which works it into its stage as the method directs for feedback. The screen shows when the session read it. A message too long to deliver to a running session, as a pasted review reply often is, and one the stage's report (AC-PLAN-06) says was not worked in, are applied as AC-TALK-02 says. So is one sent while the stakeholder review for a stop is being made: it is applied, and the review refreshed, before the stop.
  - Replaces in part: AC-MSG-01 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (feedback to a requirements session carries one line naming the message before the person's text, and feedback too long to deliver is applied by a fresh session, not rejected; the rest remains).
- [ ] **AC-TALK-02 — Feedback with no session to read it is applied before the next stage.** When no session is running, or a message can't be delivered to the running one, a fresh session applies the feedback before the next stage starts. The screen shows each message as waiting, sent, read or applied, and as read only when the session confirms it.
  - Replaces in part: AC-MSG-02, AC-MSG-03 and AC-MSG-05 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (feedback to a requirements session shows as waiting, sent, read or applied, and as read only when the session confirms it; one whose delivery is uncertain shows as waiting, takes no hold and is applied by a fresh session; the rest remains).
  - Replaces in part: AC-LIVE-02 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (during a requirements run, feedback can be sent while a Codex session runs, between sessions and at Needs you, and a fresh session applies it when it can't be delivered; the rest remains).
  - Superseded in part by: AC-MESSAGE-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (no feedback field while the session that refreshes a review after **Recheck the documents** is paused or stopped; the rest remains).
- [ ] **AC-TALK-03 — Sending feedback never stops the run.** Feedback does not pause the run or hold back the running stage.
- [ ] **AC-TALK-04 — Feedback reaches every document already written.** The session that applies feedback works on all of the PRD's requirements documents that exist, so a change made after the technical design or the phase plan is written reaches them too. The requirements plan shows the commit that applied it.

### Stop once for an early review

The early review comes after the PRD is refined and before any design work, when a change costs least. It is the one place Kiln waits by default.

- [ ] **AC-EARLY-01 — Kiln has the early review made, opens it and waits.** When the PRD is refined (AC-PLAN-08), Kiln opens the stakeholder review made from it for the person and waits. While it waits, no session runs.
- [ ] **AC-EARLY-02 — The screen says this is the early review.** It says the review comes before the technical design, links to the review, says since when it has been ready, and says the review comes back at the end as the final review.
- [ ] **AC-EARLY-03 — The person answers in one of three ways.** They send feedback, pasted from the review's reply or in their own words. Or they continue to the technical design without feedback. Or they open a session of their own with the command shown, commit their changes, exit it and press **Recheck the documents** (AC-STAGE-04), which counts as feedback. The button is named for what it does: it reopens no conversation; the command shown does that, in the person's own terminal. On pressing it, Kiln has the review refreshed if that session changed what it is made from, then goes on as after feedback (AC-EARLY-04, AC-FINAL-03).
  - Replaces in part: AC-VIEW-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Send feedback and Continue join the browser view's controls; the rest remains).
- [ ] **AC-EARLY-04 — One round of feedback, then on.** A fresh session works the feedback into the PRD, its assumptions and its mockups, refreshes the review and shows what changed. Kiln then carries on to the technical design without waiting, unless the person asked, when sending the feedback, to stop there again.
  - Superseded in part by: AC-REVIEW-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (both reviews offer the same two choices, where what comes next is shown and how each button is worded are as the mockups draw them, and the start card's button takes the place of **Nothing to change**; the rest remains)
- [ ] **AC-EARLY-05 — One setting turns the wait off.** **Wait for me at the early review** is on by default, is set before Start and can be changed until the PRD's refinement finishes. When it is off, Kiln still has the early review made and carries on to the technical design, and feedback is taken whenever it comes (AC-TALK-02).
  - Replaces in part: AC-START-06, AC-VIEW-08 and AC-WATCH-07 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a new setting, Wait for me at the early review, changeable until the PRD's refinement finishes; the rest remains).
  - Superseded in part by: AC-SETTINGS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (**Wait for me at the early review** becomes the row **Early stakeholder review**, with its two choices and the line under it as the mockups draw them; the rest remains)
  - Superseded in part by: AC-DEFAULTS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a PRD starts with the person's saved value, and with the value the criterion gives until there is one; the rest remains)

### Stop at the final review, and start the build from it

The final review is the last thing in the requirements and the place the build starts. One screen holds the review, the phase plan and the Start button, so there is no screen that only says continue.

- [ ] **AC-FINAL-01 — Kiln always stops before the build.** When the requirements are finished (AC-PLAN-08), Kiln stops at the final review (AC-STAGE-06), and the review it shows reflects the requirements as the last stage left them.
- [ ] **AC-FINAL-02 — The final review, the phase plan and Start are one screen.** The screen links to the refreshed stakeholder review, which shows only what is still open, as the method makes it, and, when the method made one, to the technical design overview beside it: the review for what is being built, the overview for how. Each opens in a new tab. It offers the same three ways to answer as the early review (AC-EARLY-03), and shows the phase plan with each phase's model and **Start the build**, as the screen before Start does for a build today.
  Superseded in part by: AC-MODE-01 and AC-EST-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (the final review also shows the Phases run choice, maximum and estimate beside Start the build).
  - Replaces in part: AC-VIEW-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Start the build joins the browser view's controls; the rest remains).
  - Superseded in part by: AC-STEPS-01 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md` (the screen also shows Each implementation phase runs and the Audit loops settings beside Start the build; the rest remains)
  - Superseded in part by: AC-REVIEW-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the links and the ways to answer are in the Review tab, the phase plan is in the Plan tab, and the start button is on the start card; the rest remains)
- [ ] **AC-FINAL-03 — Feedback here comes back to the same screen, or starts the build when chosen.** Feedback on either page goes in the same box, with a choice of what happens once it is worked in: **Show me this review again** (selected by default) or **Start the build**. The Send button names the choice (**Send feedback** or **Send feedback and start the build**). A fresh session works the feedback into the PRD, the design and the phase plan and refreshes the review and the technical design overview. While that session runs, its card says what comes next and offers one button to switch (**Stop at the final review instead** or **Start the build instead**) before it finishes. When **Show me this review again** is chosen, Kiln shows this screen again with the phase plan as it now stands. When **Start the build** is chosen, Kiln starts the build on the phase plan as the feedback leaves it, on the models and settings on the screen, even if the feedback changed the phase plan; if the build cannot start (a start check fails), Kiln stops at the final review and says why, as a refused **Start the build** does. **Nothing to change** beside it offers **Check the plan and start the build**, which leads to the phase plan and **Start the build**.
  - Superseded in part by: AC-REVIEW-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (both reviews offer the same two choices, where what comes next is shown and how each button is worded are as the mockups draw them, and the start card's button takes the place of **Nothing to change**; the rest remains)
- [ ] **AC-FINAL-04 — Starting the build is how the person says the review is done.** **Start the build** begins the build on the same feature branch, as Start does today. The build goes ahead on any assumption still unconfirmed, and the screen says how many there are.
  - Replaces in part: AC-PREFLIGHT-01 and AC-PREFLIGHT-08 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (when Kiln runs the requirements, the preflight comes at Start the build, not at Start, and its row sits just above the build; the rest remains).
- [ ] **AC-FINAL-05 — Kiln doesn't ask whether the PRD was refined when it ran the refinements.** Kiln asks for today's confirmation only when it didn't run every refinement the method called for on this PRD.
  - Replaces in part: AC-START-05 in `docs/prds/kiln-v1/kiln-v1-prd.md` (asked only when Kiln didn't run every refinement the method called for; the rest remains).
- [ ] **AC-FINAL-06 — Kiln builds only from a phase plan.** When the requirements finish without phase documents, as an older copy of the method or work finished by hand can leave them, the final review says the requirements finished without a phase plan and that Kiln builds from phase documents, and **Start the build** is unavailable for that reason (SCOPE-001). The person writes the phase plan in a session of their own with the command shown, commits it and presses **Recheck the documents** (AC-EARLY-03). Kiln then shows the final review with the phase plan as it now stands (AC-FINAL-03).
  - Replaces in part: AC-START-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (at the final review, missing phase documents are shown on the screen with Start the build unavailable and a way to add them, instead of stopping Kiln in the terminal; the rest remains).

### Run each stage on the right model

The design refinement is the longest stage and can use up a subscription's allowance on the most capable model, while the PRD stages are where a mistake costs most. Kiln's defaults follow that, and every one of them can be changed.

- [ ] **AC-MODEL-01 — Every stage row shows its model, with Change.** Each requirements stage shows the agent, model and effort it ran on, runs on or will run on. A stage that hasn't started can be changed from its row, exactly as a phase can, and a stage that has started keeps what it started with.
- [ ] **AC-MODEL-02 — Requirements stages default to the most capable model, and refining the design to one model down.** Model defaults gains the table's two rows, which work like its others and hold the choices shown until the person changes them. Kiln does not work out which family is most capable. A changed row reaches every stage that hasn't started and that the person hasn't changed.

  | Row | Applies to | First choice | Fallback |
  |---|---|---|---|
  | Requirements stages | Every requirements stage not on the row below, and the sessions that read the plan and apply feedback | Claude Code · Fable · high | Codex · GPT Astra · high |
  | Refining the design | From the stage that the plan, or the latest stage's report, expects to make the design ready (AC-PLAN-08), until a report says it is | Claude Code · Opus · high | Codex · GPT Sol · extra high |

  - Replaces in part: AC-DEFAULT-01, AC-DEFAULT-02 and AC-OTHER-01 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (Model defaults gains two rows, so the page shows seven including Model Modes’ Preflight and pull request row; requirements stages and the sessions that read the plan or apply feedback run on those rows, not on the Audits choice; the rest remains).
  - Superseded in part by: AC-SPLIT-01 in `docs/changes/kiln-preflight-and-pull-request-models/kiln-preflight-and-pull-request-models-prd.md` (Model defaults shows eight rows, the Preflight and Pull request rows in place of the Preflight and pull request row; the rest remains).
- [ ] **AC-MODEL-03 — A changed stage can be remembered for every PRD.** When changing a stage, the person can tick **Use this for {skill} on every PRD**, naming the skill the method names for that stage. Kiln remembers the choice against that skill and applies it to each stage the plan or the latest report says runs it, on every PRD on the computer using Recommended model selection. **One model for this PRD** takes precedence over remembered skill choices. If design review is saved as Claude and the PRD selects Codex, an untouched design review runs on Codex. Returning to Recommended makes the saved Claude choice apply again.
  - Superseded in part by: AC-MODELS-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (One model for this PRD is One model for everything saved for this PRD only on Model defaults; the rest remains).
  - Superseded in part by: AC-NAME-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the choice named Recommended model selection is Model for each kind of work; the rest remains).
- [ ] **AC-MODEL-04 — A remembered choice that no longer matches falls back, and says so.** When no stage in the plan runs the skill a remembered choice was saved against, the choice is not applied. A stage that replaced it runs on its row's default (AC-MODEL-02), and its row says a saved choice no longer applies, with Change beside it.
- [ ] **AC-MODEL-05 — Stage models can be changed from a terminal.** A stage's model, either requirements row of Model defaults and a remembered choice can each be set by a command.
  - Replaces in part: AC-ACT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (the stage model, remember and forget commands join the commands; the rest remains).
- [ ] **AC-MODEL-06 — Requirements stages follow the rules a phase follows for its model.** A choice that can't be used stops the run and nothing runs in its place, and the fallback to the other agent applies to a stage that hasn't started, as Kiln Phase Model Tiers states for a phase.

### A home screen for everything Kiln can work on

A person opens Kiln without knowing a folder name and sees what is ready, what is under way and what is waiting for them.

- [ ] **AC-HOME-01 — `kiln new`, or `kiln` with nothing named, opens the home screen.** It opens Kiln's browser view on the home screen for where the command was run. Above its heading it names the repository, or the folder and how many repositories are directly inside it.
  - Replaces in part: AC-LOOK-05 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the home screen names the repository or the folder of repositories in place of a PRD folder; the rest remains).
  - Replaces in part: AC-ACT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (`kiln` with no arguments, or `kiln new`, opens the home screen instead of pointing to `kiln --help`; the rest remains).
  - Replaces in part: AC-LOOK-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the home screen has no feature name; its heading leads instead; the rest remains).
- [ ] **AC-HOME-02 — Ready to start lists source material nothing was written from yet.** Each item shows a name taken from the source material itself, which of the three kinds it is (AC-BEGIN-02) and where it is, with **Review and start**, which opens the screen before Start. A planned PRD is ready to start whatever it depends on, and its line says when its build has to wait for another PRD: one it depends on that the initiative doesn't yet mark in production, even one Kiln has built. The line holds back neither Start nor the build.
  - Superseded in part by: AC-LINE-02 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (a ready source shows its folder under More).
- [ ] **AC-HOME-03 — Not ready yet says why.** Each line names the one step left: committing the source material on the shared branch, bringing the local shared branch up to date when the material is committed only on the remote's copy of it, or writing the intake record for material brought in.
  - Superseded in part by: AC-FOLDER-03 in `docs/changes/kiln-home-unrecognized-source-folders/kiln-home-unrecognized-source-folders-prd.md` (a Not ready yet line may name finishing a folder brought in without the intake skill as its one step left; the rest remains).
- [ ] **AC-HOME-04 — Under way lists every unfinished PRD, at the stage it reached.** Each line says the stage reached; where the documents can't tell two stages apart, such as a PRD drafted or refined, it names the documents that exist. It also says whether the PRD was started by hand. Under way comes first, with anything waiting for the person at the top.
  - Superseded in part by: AC-TRACK-03, AC-TRACK-04 and AC-GROUP-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (each line also says what comes next and, during the build, how many phases are built out of how many; no line says whether the PRD was started by hand; Under way becomes Needs you, Working now and Idle; the rest remains).
- [ ] **AC-HOME-13 — Each item is listed in one place, read from file names and Git.** Kiln reads only its own record of the PRDs it has run, the checkout and its worktrees, and Git on every branch, never the wording of commit subjects. It places each item by the first row that fits. A planned PRD's name is the directory its row gives.
  - Superseded in part by: AC-NEXT-03 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (to tell which stage a line has reached, Kiln may read the commits the method leaves for a stage that writes no file, their subjects included; the rest remains).
  - Superseded in part by: AC-FIN-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (Kiln may read commit subjects to find the pull request that brought a Finished line's build or final cancellation to the shared branch; the rest remains).
  - Superseded in part by: AC-GROUP-01, AC-DONE-02 and AC-ASIDE-03 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (Under way becomes Needs you, Working now and Idle; a PRD with every phase built is listed, as Ready to merge until it is merged and under Finished after; Kiln also reads the set-aside record kept on this machine; the rest remains).
  - Superseded in part by: AC-FOLDER-01 in `docs/changes/kiln-home-unrecognized-source-folders/kiln-home-unrecognized-source-folders-prd.md` (a folder under `source-material/` holding none of the names Kiln looks for is listed under Not ready yet unless it is feedback, instead of not listed; the rest remains).
  - Superseded in part by: AC-RECENT-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (the lines changed most recently are also listed under Recently changed, and each stays in its own group; the rest remains).

  | What Kiln finds | Where it is listed |
  |---|---|
  | Any folder under `source-material/` or planned PRD with a PRD or an initiative written from it: Kiln started a PRD from it, or a PRD or initiative folder of its name exists on any branch | Not listed; what was written from it is placed below |
  | Source material not committed on the shared branch, or a folder holding the method's `received/` folder and no intake record (HOME-004) | Not ready yet |
  | Any other source material | Ready to start |
  | Any other folder under `source-material/` (HOME-004) | Not listed |
  | A PRD with a Kiln run not finished, a Kiln run from source material whose PRD isn't written yet, a phase not yet built, the method's file for a refinement in progress or for feedback not yet applied, or documents only on a branch that hasn't merged | Under way |
  | A PRD with every phase built | Not listed |
  | Any other PRD | The folded group at the end (AC-HOME-12) |

  Added in refinement.

- [ ] **AC-HOME-05 — Each PRD opens in a Kiln of its own.** **Review and start**, **Review and continue** and **Open** each show the PRD in its own Kiln, at the PRD's own address, as `kiln run` would. The home screen stays open and starts nothing itself. Each Under way line shows its Kiln's state: working, waiting for the person, paused or not running. When a running Kiln's state can't be read, the line gives the address and says its state could not be read.
  - Replaces in part: AC-MULTI-01, AC-KEEP-01 and AC-START-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a PRD opened from the home screen needs no terminal of its own: its Kiln prints in the terminal the home screen runs in, so `kiln run` is no longer the only way to start; the rest remains).
  - Superseded in part by: AC-TRACK-04, AC-GROUP-02, AC-GROUP-03 and AC-GROUP-04 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the button is Open on every line with a PRD or a run; the state a Needs you, working or Idle line carries; the rest remains).
  - Superseded in part by: AC-NAV-01 and AC-NAV-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the run shows in the home screen's tab, and **All work** returns to the home screen).
- [ ] **AC-HOME-06 — The screen explains how to bring source material in.** A panel says what source material is, that other folders under `source-material/` are not listed (HOME-004), how much is enough, and that bringing it in is a conversation held in the person's own agent session. Each of its first two steps has something to copy, with a copy button. The first, when Kiln was run in one repository, is a command that changes to that repository and starts Claude Code there, with a line saying what to type for Codex instead. The second is a short prompt to paste into that session. The prompt names the Enso Method and its `requirements-intake` skill, asks the session to bring what the person has into `source-material/`, commit it on the shared branch and stop, and ends with a line for the person to finish, saying what they have and where it is. The panel says the item then appears under Ready to start and Kiln takes it from the PRD on.
  - Superseded in part by: AC-NAV-06 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (when anything is listed, the panel opens from **Bring in something new** instead of always showing beside the list).
  - Superseded in part by: AC-BRING-01 in `docs/changes/kiln-home-unrecognized-source-folders/kiln-home-unrecognized-source-folders-prd.md` (the panel says feedback folders are not listed, instead of other folders; the rest remains).
- [ ] **AC-HOME-07 — The list keeps itself current.** Source material committed while the home screen is open appears under Ready to start without the person reloading.
- [ ] **AC-HOME-08 — In a repository, the home screen covers the whole repository.** It lists the same items wherever in the repository the command was run.
- [ ] **AC-HOME-09 — In a folder of repositories, it covers each repository directly inside.** Run from a folder that is not a repository, the home screen shows one list across the repositories directly inside it. Each line names its repository, a row of filters narrows the list to one repository, and repositories with nothing found are named.
  - Superseded in part by: AC-TOP-02 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (while anything is listed, repositories with nothing found are counted, and named on request, instead of named in the row; the rest remains).
- [ ] **AC-HOME-10 — A PRD that changes several repositories is listed once.** It appears under the repository that holds its documents and names the others it changes.
- [ ] **AC-HOME-11 — With nothing found, the screen leads with bringing source material in.** The panel of AC-HOME-06 is the main content, with what a brief, raw material and something bigger than one PRD each become.
- [ ] **AC-HOME-12 — PRDs with nothing showing live work are folded away at the end.** The folded group holds the PRDs AC-HOME-13 puts there and says Kiln can't tell from the files whether they were built by hand or left unfinished (HOME-001). Opened, it lists them newest change first, each with the stage its documents reached and the date they last changed, and each opens like a PRD under way.
  - Superseded by: AC-GROUP-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the folded group goes; those PRDs are under Idle).

  Added in refinement.

### Explain it where people install Kiln

- [ ] **AC-GUIDE-01 — The public guide covers the requirements stages.** The README says Kiln can start from source material, what source material is and how to bring it in, where Kiln waits and stops, how to give feedback, and how stage models are chosen. It no longer says Kiln starts only where planning ends, and this repository's agent instructions no longer describe Kiln as driving only the implementation half.

## Out of Scope

- Running `requirements-intake` or `initiative-breakdown`. Gathering source material, sorting raw material and cutting an initiative stay with the person and their own session.
- Running a whole roadmap of PRDs, or several PRDs in one Kiln.
- A notification when a review is ready.
- A box in Kiln for typing a brief, and dropping a folder onto the page.
- Rewriting Kiln's public positioning, including its tagline and its "walk away" step. It is revisited once this is built; AC-GUIDE-01 adds to the README around it.
- Changes to the Enso Method. This work changes no skill, and each method change below is proposed to the method on its own. One is needed first: the method naming where a brief lives under `source-material/`, which AC-BEGIN-02 relies on. It goes to the technical design's Delivery section, "Before the build", and Kiln looks for the file name it sets, whichever copy of the method is installed. Nothing here waits for the other four: the PRD draft ending with its key statements, the entry skill bringing source material in on request, the final stakeholder review coming after the phase plan, and phase planning writing one phase document when the work fits one session, with a small change that skips the design still getting one before its build.
