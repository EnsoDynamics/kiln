# PRD: Kiln Home Next Step

**Source:** The product owner's report on 2026-12-07 after using the home screen, and the prototype the owner approved on 2026-12-08.

**Changes:** the home screen's lines, its Finished group and its list command from [Kiln Home Status and Navigation](../kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md), and what the home screen reads from a repository from [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md).

**Assumptions:** [Kiln Home Next Step assumptions](kiln-home-next-step-assumptions.md)

**Review alongside:** [the home screen](mockups/kiln-home-next-step-home-screen.html), one page to click through. Hover a bar for its tip, and press More, Set aside, Finished and Set aside. The strip above the page switches between the method's plan read and not read.

## Summary

Every line on Kiln's home screen says what its next session would run: the skill by name, and the step in plain words. A person who runs the Enso Method by hand would name the same step. A line Kiln is working on says what is running now and what follows.

Under that, a track shows where the work stands, from source material to merge. Each stage is cut into its steps, each step says what it is when hovered, and a stage's width says roughly how long it takes. The track replaces the five bars and the sentence the line has today.

Work that is finished reads as finished. A PRD built in one session, and a plan whose only open phase was cancelled, are listed under Finished, and each Finished line links the pull request that merged it.

## Business Context

The home screen was built to show where each piece of work stands without an explanation. Using it the day after it merged, the product owner found it does not.

Some lines are wrong. Two PRDs that were built whole and are on the shared branch sit under Idle as if their requirements were part-written. A plan with eleven phases built and one cancelled says "11 of 12 phases built. Next: phase 9."

Lines that are right still don't say where the work is. The owner could not tell what Source or Plan stand for, and did not understand a line that read "Phase plan of 1 written". For work whose requirements were written by hand, a drafted PRD and a refined one read the same.

What the owner asked for instead is the method's own answer. The Enso Method always has one specific next step: the next session would run one skill to do one thing. The line should say which.

Terms used below:

- A **line** is one piece of work on the home screen: a PRD, or source material a PRD has not been written from yet.
- A **step** is one session's worth of the method: writing the PRD, reviewing the design, building one phase, one audit. A **stage** is a group of steps that belong together, such as the four that make the technical design.
- The **next step** is the step the method would run next for that work.
- The **track** is the row of marks and bars on a line that shows every step, done or not.
- The **installed method's plan** is the list of requirements stages Kiln reads from the Enso Method installed on the machine, each with the skill it runs and the method's own title for it (AC-PLAN-01 to AC-PLAN-03 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`).
- The **shared branch** is the branch new work is cut from, such as `develop`.

## Acceptance Criteria

### Say what runs next on every line

A person looking at a line should know what would happen if they started a session on that work now. The line says it first, by the skill's name.

- [ ] **AC-NEXT-01 — Every unfinished line leads with its next step.** Each line outside Finished says **Next session runs**, the name of the skill that session would run, and beside it, more quietly, the step in plain words. A step that is not a session, such as a merge, is in plain words with no skill name. This replaces the sentence the line has today.
  - Replaces: AC-TRACK-03 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md`
- [ ] **AC-NEXT-02 — The next step is the one the method puts next.** The line names it as the table says. The skill and the plain words for a requirements stage are the ones the installed method's plan gives, so a method with a renamed or added stage shows that stage with no change to Kiln.

  | Where the work stands | The line names |
  |---|---|
  | Source material ready to start | The plan's first stage, which today is `prd-writing-standards` |
  | A requirements stage is next | That stage's skill and the method's title for it, as in `technical-design-overview`, "Write the design overview" |
  | The requirements are finished and a phase is not built | The skill that builds a phase, and the first phase not built in the plan's order with its place in the plan, as in "Phase 4a: Printing from the handheld (5 of 7)". A plan of one phase says it is the only phase, and a PRD not split into phases says the whole PRD is built in one session |
  | Every phase is built and an audit has not finished | That audit's skill and name, the delivery audit before the test audit |
  | The phases and audits are done and the branch is not merged | "Merge {branch} into {shared branch}", in plain words |

- [ ] **AC-NEXT-03 — Work done by hand reads the same as work Kiln ran.** For work with no Kiln run, or with stages run outside Kiln, the next step is the one the method's own map gives from what the repository shows: the documents that exist, the lines the method writes in them, and the commits the method leaves for a stage that writes no file. So a PRD that was drafted names its refinement as next, and one that was refined names the technical design.
  - Replaces in part: AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (to tell which stage a line has reached, Kiln also reads the commits the method leaves for a stage that writes no file; the rest remains).
- [ ] **AC-NEXT-04 — A working line says what is running, then what follows.** A line under Working now says **Running now**, the skill its session is running, what it is doing in plain words as the run's own page says it, such as "Pass 2 of the technical design refinement", and then the skill that follows. When what is running is a step of Kiln's own, such as a merge, it is in plain words with no skill name. The spinner, the words beside it and the time on the step stay as AC-GROUP-03 has them; the track's bar does not move.
  - Replaces in part: AC-GROUP-03 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the step the work is on is outlined instead of moving; the rest remains).
- [ ] **AC-NEXT-05 — A Needs you line leads with what the person does.** In place of the next session it says **Needs you** and the action: for a merge, "Merge {branch} into {shared branch}" and what is done, as in "All 9 phases are built and both audits are done."; for the other rows of AC-GROUP-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md`, what that row's sentence says today.
- [ ] **AC-NEXT-06 — A line that is one step from ready says that step.** A line under Not ready yet says **Next step** and the one step left, in the words it has today, such as "Commit the brief on develop and it moves up." (NEXT-001).
- [ ] **AC-NEXT-07 — Without the method's plan, a line says what stands.** While the plan is being read, or when it can't be read, a line whose next step is a requirements stage names the documents that exist, as in "PRD written", and says Kiln continues from there, in place of a skill. Its track shows each requirements stage as one bar. Lines in the build, the audits or the merge are unchanged.

### Show where the work stands on one track

One track runs from source material to merge on every unfinished line. A person sees what is done, what is next and how much is left, and can ask any bar what it is.

- [ ] **AC-PATH-01 — Every unfinished line carries the same track.** It shows, in order and by these names: Source material, PRD, Technical design, Review & plan, Build, Audits, Merge. Source material and Merge are small marks at its two ends; the five between are bars. Set aside lines carry it too (LINE-002); Finished lines do not (AC-FIN-01).
  - Replaces: AC-TRACK-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md`
- [ ] **AC-PATH-02 — Each stage's bar is cut into its steps.** One piece per step, as the table says. A review Kiln makes at one of its own stops is not a step on the track.

  | Stage | Its steps |
  |---|---|
  | PRD | The plan's stages up to the PRD being refined. Today: write, refine |
  | Technical design | The plan's stages after that, up to the design being ready. Today: write, review, overview, refine |
  | Review & plan | The plan's stages after that, up to the requirements being finished. Today: the stakeholder review, the phase plan |
  | Build | One per phase in the plan, phases an audit added included. One piece before the plan is written, and for a PRD not split into phases |
  | Audits | The delivery audit, then the test audit |

- [ ] **AC-PATH-03 — A step is done when the work shows it ran.** That is when Kiln's record of the run says the step finished, or the repository shows it (AC-NEXT-03). The next step is the first one not done that will run. When an audit adds phases, they join Build as steps to come and that audit is to come again.
  - Replaces: AC-TRACK-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md`
- [ ] **AC-PATH-04 — Done, next and to come never look alike.** A done step is filled. The next step is a hollow outline in Kiln's red, or in green on a line Kiln is working. A step to come is faint. The name of the stage the next step is in is bold. The track has no key and no tick beside a stage's name.
- [ ] **AC-PATH-05 — A step that did not run, or will not, is never shown as done.** A step the work went past without running, such as the technical design of a PRD built without one, and an audit turned off for the PRD, are drawn like a step to come, and their tip says so: "Not run", or "Turned off for this PRD" (TRACK-002). Neither is ever named as the next step.
- [ ] **AC-PATH-06 — A stage's width says how long it usually takes.** The five bars share the track's width in these proportions: PRD 4, Technical design 5, Review & plan 2.4, Build 8, Audits 3 (TRACK-001). Build is the same width however many phases it holds, so the tracks of every line align.
- [ ] **AC-PATH-07 — Build says how many phases are built.** While the next step is a phase, the stage's name reads as in "Build · 4 of 7 phases".
- [ ] **AC-PATH-08 — Every bar and mark says what it is.** Hovering a bar or mark, or moving keyboard focus to it, opens a tip with the step's name, the skill it runs where it has one, and one of Done, Next or To come. On a working line the running step says Running now, and on a Needs you line the outlined step says Needs you. Every bar and mark can be reached with the keyboard, and a screen reader is given the same words.

### Read finished and cancelled work correctly

Three lines the owner checked were wrong. Each came from something in the repository that Kiln didn't read, or that was never written.

- [ ] **AC-READ-01 — A cancelled phase is out of the plan.** A phase document with a `**Cancelled:**` line before its first section is neither built nor left to build (PHASE-001). Wherever Kiln reads a phase plan, on the home screen and in a run, the phase is left out of the count and the track, is never named as next and is never started. A plan whose other phases are all built is built, and its Finished line says so, as in "11 phases built, 1 cancelled".
  - Replaces in part: AC-DONE-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a cancelled phase counts as neither built nor open; the rest remains).
- [ ] **AC-READ-02 — Only the merge is left once the audits are done too.** A line is under Needs you as Ready to merge when every phase is built, each audit is done or turned off for the PRD, and its branch is not merged. Work with every phase built and an audit still to run, whoever built it, is listed by the group its other facts give, with that audit as its next step. Work that is built and merged stays under Finished whether or not an audit ran.
  - Replaces in part: AC-GROUP-01 and AC-GROUP-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (for work Kiln holds no finished run of, "only the merge is left" also needs each audit done; the rest remains).
- [ ] **AC-READ-03 — The two PRDs built whole before this change are listed as finished.** On the home screen of Kiln's own repository, Kiln Phase Progress Steps and Kiln Start Uncommitted Files are under Finished, each as built whole and not split into phases, and Kiln Continue Added Phases is under Finished with one phase cancelled.

### Show finished work as finished, with where it was merged

A Finished line is a record. It says what was built and leads to the pull request, and carries nothing a person could act on.

- [ ] **AC-FIN-01 — A Finished line says what was built and links its pull request.** It shows the title, the summary with More and Less, how it was built ("2 phases", "Built whole, not split into phases"), the branch it merged into with the date, and a link named for the pull request that merged it, as in "Pull request #36", which opens that pull request. It has no track and no other button. In a folder of repositories it still names its repository.
  - Replaces in part: AC-DONE-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a Finished line has no steps, and gains its summary's place under the title and the link; the rest remains).
- [ ] **AC-FIN-02 — Work that reached the shared branch without a pull request says so.** Work merged on the machine says "No pull request" and links the merge by its short commit id. Work committed straight to the shared branch says it is on that branch, with the date, and links the commit the same way. Where Kiln can't make an address for the repository's origin, the same words show without a link.

### Lay each line out in the order a person asks

A line reads from the top: what the work is, what runs next, where it stands. What a person rarely needs opens on request.

- [ ] **AC-LINE-01 — The summary sits directly under the title, with More where it is cut.** The summary of AC-TRACK-05 is cut at the end of its first line, and **More** follows the cut on that line. A line with no summary, such as source material, has More in the same place.
  - Replaces in part: AC-TRACK-05 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the summary is cut to one line with More at the cut; the rest remains).
- [ ] **AC-LINE-02 — Branch, documents and last change open with More.** More also shows three labelled facts: **Branch**, with the marks of AC-BRANCH-02 beside its name, **Documents**, the folder the line's documents are in, and **Last changed**. They show nowhere else on the line. Everything else a line says today, such as its repository in a folder of repositories and the reason it did not open, stays in view without More.
  - Replaces in part: AC-BRANCH-02 and AC-GROUP-04 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the branch, its marks and the time since the documents changed show once More is opened; the rest remains).
- [ ] **AC-LINE-03 — A Needs you line stands out from the list.** It is drawn as a tinted, outlined panel. Its Needs you label and its state, such as **Ready to merge**, are filled, its action is in larger bold words, and its **Open** button is solid.
- [ ] **AC-LINE-04 — An Idle line with nothing to say carries no state.** A line whose run is not running shows no state beside its buttons; the Idle heading says it. A line whose run is paused, open with Start not yet pressed, held until the home screen exits, or can't be read still says so there (LINE-001).
  - Replaces in part: AC-GROUP-04 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a line whose run is not running no longer says so).

### Say the same from a terminal and in the guide

A script sees what a person sees, and the guide describes the screen as built.

- [ ] **AC-CLI-01 — The list command gives each line's next step.** The command that lists the home screen's lines gives, for each, the next step the page shows: the skill where there is one, and the plain words.
  - Replaces in part: AC-CLI-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the list also gives each line's next step; the rest remains).
- [ ] **AC-GUIDE-01 — The public guide describes the line as built.** The README describes the next step on each line, the track by its stage names, and the pull request link on Finished lines. It no longer describes five steps.
  - Replaces in part: AC-GUIDE-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the guide describes the track in place of the five steps; the rest remains).

## Design to Build

The mockup starts from the prototype the owner approved on 2026-12-08. The parts on the design list are built in the mockup's arrangement on the home screen. Everything else stays as Kiln has it.

**Design list**, all on the home screen:

- The line, in every group but Finished: the title with its buttons, the summary with More at the cut, the three labelled facts under More, the next-step line, and the track with its tips.
- The Needs you panel around a line that waits for the person.
- The working line's spinner, words and time beside its buttons.
- The Finished line.

**Context**, drawn only to show where the design sits:

- The top bar, the line that says what Kiln read, the heading and its paragraph, **Bring in something new**, the group headings and the folds.
- Kiln's own colors, type, and the style of its buttons and badges.
- The lines themselves. Kiln Cursor CLI and Ordered Fallbacks and the Finished lines are real; the rest are invented to show a state.
- The strip above the page that switches the plan between read and not read. It is the mockup's, not Kiln's.

The mockup departs from the approved prototype in four places, each to keep what Kiln does today: the groups are in today's order, with Idle before Ready to start; Finished is folded shut; a Set aside line is a whole line with **Put back** (LINE-002); and source material keeps **Review and start**. It also adds the states the prototype did not draw.

## Out of Scope

- Changes to the Enso Method. A rule for cancelling a phase is proposed to the method on its own. Until it has one, Kiln reads the line a person writes by hand, and Kiln still writes nothing into a repository.
- A board with one column per stage. The owner chose reworking the line over it on 2026-12-08.
- Any change to what Open, Review and start, Set aside, Put back, Fetch, Exit Kiln and Bring in something new do, or to a run's own pages.
- Which group a line is in, beyond AC-READ-01 and AC-READ-02.
- A pull request's state, reviews or checks. A Finished line only links it.
- Measuring the stage widths from recorded runs (TRACK-001).
- Time spent, sessions or cost on a line. They stay on the run's own pages.
