# PRD: Kiln Home Next Step

**Source:** The product owner's report on 2026-12-07 after using the home screen, the prototype the owner approved on 2026-12-08, and [stakeholder feedback m-1, 2026-12-08](../../../source-material/kiln-home-reviewer-feedback-2026-12-08/kiln-home-next-step-feedback-m-1.txt).

**Changes:** the home screen's lines, its Finished group and its list command from [Kiln Home Status and Navigation](../kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md), and what the home screen reads from a repository from [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md).

**Assumptions:** [Kiln Home Next Step assumptions](kiln-home-next-step-assumptions.md)

**Review alongside:** [the home screen](mockups/kiln-home-next-step-home-screen.html), one page to click through. Hover a bar for its tip, and press More, Set aside, Finished and Set aside. The strip above the page switches between a completed check, a check in progress and an unavailable plan, and between one repository and a folder of repositories.

## Summary

Every unfinished line on Kiln's home screen leads with its next step: the step in plain words and, where Kiln can name one, the skill its next session would run. For work done by hand, Kiln names the next step when the project’s files and history establish it. For a Kiln run, it shows the run’s next action when that is known. You can use Home while it checks. If the evidence cannot settle the next step, the line says so. A line Kiln is working on says what is running now, or that it waits for usage, and what follows.

Under that, a track shows where the work stands, from source material to merge. Each stage is cut into its steps, each step says what it is when hovered, and a stage's width says roughly how long it takes. The track replaces the five bars and the sentence the line has today.

Work that is finished reads as finished. A PRD built in one session, and a plan whose only open phase was cancelled, are listed under Finished once merged, and each Finished line identifies where its build or final cancellation reached the shared branch (AC-FIN-01 and AC-FIN-02).

## Business Context

The home screen was built to show where each piece of work stands without an explanation. Using it two days after it merged, the product owner found it does not.

Some lines are wrong. Two PRDs that were built whole and are on the shared branch sit under Idle as if their requirements were part-written: the sessions that built them never wrote the line the method uses to mark a whole PRD built. A plan with eleven phases built and one cancelled says "11 of 12 phases built. Next: phase 9."

Lines that are right still don't say where the work is. The owner could not tell what Source or Plan stand for, and did not understand a line that read "Phase plan of 1 written". For work whose requirements were written by hand, a drafted PRD and a refined one read the same.

What the owner asked for instead is the method's own answer. The Enso Method always has one specific next step: the next session would run one skill to do one thing. The line should say which when Kiln can establish it. The reviewer wants to see where the answer is unknown and to use the rest of Home during a slow check.

Terms used below:

- A **line** is one piece of work on the home screen: a PRD, or source material a PRD has not been written from yet.
- A **step** is one session's worth of the method, such as writing the PRD, reviewing the design, building one phase or one audit; the track's two ends, bringing in the source material and the merge, are steps too. A **stage** is a group of steps that belong together, such as the four that make the technical design.
- The **next step** is the step the method would run next for that work.
- The **track** is the row of marks and bars on a line that shows every step, done or not.
- The **installed method's plan** is the list of requirements stages Kiln reads from the Enso Method installed on the machine, each with the skill it runs and the method's own title for it (AC-PLAN-01 to AC-PLAN-03 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`).
- The **method's map** is the table in the Enso Method's `using-the-enso-method` skill that names the skill to run next from what a PRD's folder and its commits show.
- The **shared branch** is the branch new work is cut from, such as `develop`.

## Acceptance Criteria

### Say what runs next on every line

A person looking at a line should know what would happen if they started a session on that work now. The line says it first, by the skill's name.

- [ ] **AC-NEXT-01 — Every unfinished line leads with its next step.** For a known next session, the line leads with **Next session runs** (AC-NEXT-04 to AC-NEXT-06 give other lines their lead), the name of the skill that session would run, and beside it, more quietly, the step in plain words. A step that is not a session, such as a merge, is in plain words with no skill name. This replaces the sentence the line has today.
  - Replaces: AC-TRACK-03 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md`
- [ ] **AC-NEXT-02 — The next step is named in the method's words.** The line names it as the table says. The skill and the plain words for a requirements stage are the ones the installed method's plan gives, so a method with a renamed or added stage shows that stage with no change to Kiln.

  | Where the work stands | The line names |
  |---|---|
  | Source material ready to start | The plan's first stage, which today is `prd-writing-standards` |
  | A requirements stage is next | That stage's skill and the method's title for it, as in `technical-design-overview`, "Write the design overview" |
  | The requirements are finished and a phase is not built | The skill that builds a phase, and the first phase not built in the plan's order with its place in the plan, as in "Phase 4a: Printing from the handheld (5 of 7)". A plan of one phase says it is the only phase |
  | Every phase is built and an audit is left to run (AC-PATH-09) | That audit's skill and name |
  | Only the merge is left (AC-READ-02) | "Merge {branch} into {shared branch}", or "Merge the finished build into {shared branch}" for work whose documents are on the shared branch |

- [ ] **AC-NEXT-03 — Work done by hand shows the next step its records support.** For example, when the project history records the PRD draft and no later step, the next session refines the PRD. Once that same project records completed refinement, the next session writes the technical design. Use the installed method’s rules and the files, markers and commits for the selected copy. The evidence must distinguish one next step and cover the relevant history. A PRD file alone, conflicting records or an incomplete history that could hide a later step leave the answer unknown (AC-NEXT-07). Apply the same rule to manual work between Kiln sessions, except for audit decisions (AC-PATH-09).
  - Replaces in part: AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (to tell which stage a line has reached, Kiln may read the commits the method leaves for a stage that writes no file, their subjects included; the rest remains).
- [ ] **AC-NEXT-04 — A working line says the step it is on, then what follows.** A working line (AC-GROUP-03) says **Running now**, the skill of the step it is on, that step in plain words as the run's own page says it, such as "Pass 2 of the technical design refinement", and then the skill of the step that follows, where that step has one. While its run waits for a usage limit it says **Waiting for usage** in place of Running now, and names the interrupted step. Its tip also says **Waiting for usage**. The limit and reset time stay beside the buttons, and the run resumes automatically at reset (NEXT-003). The spinner, the words beside it and the time on the step stay as AC-GROUP-03 has them; the track's bar does not move.
  - Replaces in part: AC-GROUP-03 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the step the work is on is outlined instead of moving; the rest remains).
  - Superseded in part by: AC-PAGE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (while more than one phase holds a place, the step it is on names the phases being implemented, as in "Phases 3 and 4", each of them is outlined on the track, and the step that follows is the one the run's page marks Next; the rest remains).
- [ ] **AC-NEXT-05 — A Needs you line leads with what the person does.** In place of the next session it says **Needs you** and the action: for a merge, the merge as AC-NEXT-02 names it and what is done, as in "All 9 phases are built and both audits are done."; for the other rows of AC-GROUP-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md`, what that row's sentence says today.
- [ ] **AC-NEXT-06 — A line that is one step from ready says that step.** A line under Not ready yet names the one step left, in the words it has today: writing the intake record follows **Next session runs** `requirements-intake`, and a step the person takes, such as "Commit the brief on develop and it moves up.", follows **Next step**.
  - Superseded in part by: AC-FOLDER-03 in `docs/changes/kiln-home-unrecognized-source-folders/kiln-home-unrecognized-source-folders-prd.md` (a line for a folder Kiln can't start from leads with Needs you instead of Next step; the rest remains).
- [ ] **AC-NEXT-07 — Show what Kiln knows when it cannot name the next step.** Once checks finish without a reliable answer, the line says **Next step unknown**, gives the last fact it can establish (for example, “PRD draft recorded”) and briefly says what is missing or conflicts. Omit the skill and leave the track without a next-step highlight. When the plan is unavailable, use a run’s reported next skill only if its last accepted result still covers the selected work and identifies a known requirements step unambiguously. An older recommendation or one Kiln cannot place leaves the next step unknown. A working or usage-limited run still shows its current or interrupted activity. Omit an uncertain following skill.
- [ ] **AC-NEXT-08 — Home stays usable during slow checks.** Show available lines, facts and controls as soon as they are ready, even on the first visit to a folder of repositories. Where a slower check is needed, show **Checking next step…** on the affected line. Update it in place when the check finishes, including when it ends unknown. A delayed check must not hold up another ready line, block its controls or require a page reload.
  - Superseded in part by: AC-READING-04 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (a line being checked also shows a moving mark; the rest remains).

### Show where the work stands on one track

One track runs from source material to merge on every unfinished line. A person sees what is done, what is next and how much is left, and can ask any bar what it is.

- [ ] **AC-PATH-01 — Every unfinished line carries the same track.** It shows, in order and by these names: Source material, PRD, Technical design, Review & plan, Build, Audits, Merge. Source material and Merge are small marks at its two ends; the five between are bars. Set aside lines carry the track too; Finished lines do not (AC-FIN-01).
  - Replaces: AC-TRACK-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md`
  - Superseded in part by: AC-FOLDER-03 in `docs/changes/kiln-home-unrecognized-source-folders/kiln-home-unrecognized-source-folders-prd.md` (a line for a folder Kiln can't start from carries no track; the rest remains).
  - Superseded in part by: AC-TRACK-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (source material under Ready to start or Not ready yet, set aside or not, carries no track, so it shows no Source material mark or tip; the rest remains).
- [ ] **AC-PATH-02 — Each stage's bar is cut into its steps.** One piece per step, as the table says, and one piece while a stage's steps aren't known, as before the phase plan is written or while the installed method's plan is not read. When only some steps can be placed, their pieces stay and each affected bar keeps one piece for its unknown steps. A review Kiln makes at one of its own stops is not a step on the track.

  | Stage | Its steps |
  |---|---|
  | PRD | The plan's stages up to the PRD being refined. Today: write, refine |
  | Technical design | The plan's stages after that, up to the design being ready. Today: write, review, overview, refine |
  | Review & plan | The plan's stages after that, up to the requirements being finished. Today: the stakeholder review, the phase plan |
  | Build | One per phase in the plan, phases added later included, or one for a PRD built whole |
  | Audits | The delivery audit, then the test audit, as AC-PATH-09 has them |

- [ ] **AC-PATH-03 — A step is done when the work shows it ran.** That is when Kiln's record of the run says the step finished, or the repository shows it (AC-NEXT-03), and for an audit only while AC-PATH-09 counts it done. Source material is done once it is ready to start or a PRD exists, and the phase plan of a PRD built whole once its build is. A step the method leaves no record of for Kiln to read is done once the work has gone past it in the method's order. Highlight the next step only when the evidence establishes which one will run (AC-NEXT-07 and AC-NEXT-08).
  - Replaces: AC-TRACK-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md`
  - Amended 2026-12-09 by the delivery audit to match the technical design ("Drawing the track"): a step the method leaves nothing to read for is done once the work has gone past it.
- [ ] **AC-PATH-04 — Done, next and to come never look alike.** A done step is filled. The next step is a hollow outline in Kiln's red, or in green on a line Kiln is working. A step to come is faint. The name of the stage the next step is in is bold. The track has no key and no tick beside a stage's name.
- [ ] **AC-PATH-05 — A step that did not run, or will not, is never shown as done.** A step the work goes past without running, such as the technical design of a PRD built without one or the audits of a PRD built whole, and an audit turned off (AC-PATH-09), are drawn like a step to come, and their tip says Skipped and why: "The method doesn't run it for this PRD.", or "Turned off in this PRD's settings." (TRACK-002). Neither is ever named as the next step.
- [ ] **AC-PATH-06 — A stage's width says how long it usually takes.** The five bars share the track's width in these proportions: PRD 4, Technical design 5, Review & plan 2.4, Build 8, Audits 3. Build is the same width however many phases it holds, so the tracks of every line align.
- [ ] **AC-PATH-07 — Build says how many phases are built.** While the next step is a phase, the stage's name reads as in "Build · 4 of 7 phases".
- [ ] **AC-PATH-08 — Every bar and mark says what it is.** Hovering a bar or mark, or moving keyboard focus to it, opens a tip with the step's name, the skill it runs where it has one, and one of Done, Next, To come or Skipped (AC-PATH-05). On a working line the step it is on says the line's lead (AC-NEXT-04), and on a Needs you line waiting for its merge the Merge mark says Needs you. The marks' steps are as the table says. Every bar and mark can be reached with the keyboard, and a screen reader is given the same words.
  - Superseded in part by: AC-TRACK-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (source material under Ready to start or Not ready yet, set aside or not, carries no track, so it shows no Source material mark or tip; the rest remains).

  | Mark | Its step | Its skill |
  |---|---|---|
  | Source material | Bring in the source material | Done: `requirements-intake` for material that has an intake record. Next: the skill the line leads with (AC-NEXT-06), if any |
  | Merge | The merge, as AC-NEXT-02 names it | None |

- [ ] **AC-PATH-09 — The Audits steps show which audits still cover the work.** After the last phase of a phase plan come the delivery audit, then the test audit. Each is done only while the table says so. An audit turned off in a started run shows Skipped (AC-PATH-05). If the method builds the PRD in one session without splitting it into phases, it schedules neither the delivery audit nor the test audit. Both tips say Skipped. Once that build finishes, the next action is for someone to merge it into the shared branch.
  - Superseded in part by: AC-HAND-03 in `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md` (in a run Kiln holds, an audit the run counted from work done by hand is also done, while it still covers the work; on a finished run's own branch, once every phase is built and one was added since the run, the audits are read as for work Kiln holds no run of, and one turned off stays Skipped).

  | The work | An audit is done when |
  |---|---|
  | Kiln holds a run of it (a started run, finished or not), and the line reads the run's own work: its worktree or branch, or the shared branch once the build is merged | The run has finished it, passed, marked complete (AC-WAIVE-12) or with its loops run out (AC-LAST-03), and will not run it again, as its record says. So a phase added after the run delivered leaves it not done, and a fix pushed after delivery leaves it done (READ-002) |
  | Kiln holds no run of it, or the run finished and the line reads another branch, such as one with phases built by hand after the run's branch merged or was deleted | The delivery audit: a clean one is current, as `delivery-audit` defines currentness, and no phase was added after it. The test audit: the delivery audit is done, and the test audit last ended Done after it |
  - Added in refinement.

### Read finished and cancelled work correctly

Three lines the owner checked were wrong. Each came from something in the repository that Kiln didn't read, or that was never written.

- [ ] **AC-READ-01 — A cancelled phase is out of the plan.** A phase document with a `**Cancelled:**` line before its first section is neither built nor left to build. Wherever Kiln reads a phase plan, on the home screen and in a run, the phase is left out of the count and the track, is never named as next and is never started. A plan whose other phases are all built is built, and its Finished line says so, as in "11 phases built, 1 cancelled". If every phase was cancelled before any was built, the Finished line says how many were cancelled, as in "0 phases built, 2 cancelled" (PHASE-002).
  - Replaces in part: AC-DONE-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a cancelled phase counts as neither built nor open; the rest remains).
  - Replaces in part: AC-START-04, AC-RUN-01, AC-RUN-04 and AC-WATCH-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (cancelled phases are excluded from the displayed plan count, pending rows and next-phase selection, including after a split).
  - Replaces in part: AC-WORK-01 in `docs/prds/kiln-codex-support/kiln-codex-support-prd.md` (a cancelled leaf never starts a Codex session).
  - Replaces in part: AC-BACK-01 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (an unclosed cancelled phase is never counted or offered as additional work).
  - Superseded in part by: AC-FINISHED-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (a Finished line no longer says how many phases were built or cancelled, as in "11 phases built, 1 cancelled" or "0 phases built, 2 cancelled"; the rest remains).
- [ ] **AC-READ-02 — Ready to merge means only the merge is left.** A line is under Needs you as Ready to merge when its build is not merged, every phase is built (AC-DONE-02) and no audit is left to run (AC-PATH-09). Work with an audit left to run is listed by the group its other facts give. Work that is built and merged stays under Finished whether or not an audit ran.
  - Replaces in part: AC-GROUP-01 and AC-GROUP-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (for work Kiln holds no run of, "only the merge is left" also needs no audit left to run; the rest remains).
- [ ] **AC-READ-03 — The three PRDs the owner found wrong are listed as finished.** This work adds to Kiln Phase Progress Steps and Kiln Start Uncommitted Files the `**Closed:**` line their builds left out, the one the method writes under the title of a PRD built whole. Kiln's own home screen then lists both under Finished as built whole, by AC-DONE-02's rule alone, and Kiln Continue Added Phases with one phase cancelled (AC-READ-01).

### Show finished work as finished, with where it was merged

A Finished line is a record. It says what was built and leads to the pull request, and carries nothing a person could act on.

- [ ] **AC-FIN-01 — A Finished line says what was built and links its pull request.** It shows the title, the summary with More and Less, how it was built ("2 phases", "Built whole, not split into phases"), the shared branch with the date its build reached it, and a link named for the pull request that brought the build there, as in "Pull request #36", which opens that pull request. It has no track and no other button. For a plan cancelled in full before any build, the date and reference identify where the cancellation reached the shared branch (PHASE-002).
  - Replaces in part: AC-DONE-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a Finished line has no steps, names its repository only in a folder of repositories, as today, and gains its summary's place under the title and the link; the rest remains).
  - Replaces in part: AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (Kiln may read commit subjects to find the pull request that brought a Finished line's build or final cancellation to the shared branch; the rest remains).
  - Superseded in part by: AC-FINISHED-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (no summary, More or Less, or how it was built; the rest remains).
- [ ] **AC-FIN-02 — Work that reached the shared branch without a pull request says so.** In place of the pull request, the line says there was none and links what put the build there, by its short commit id: the merge made on the machine, or the commit made straight on that branch. Work committed straight to the shared branch is said to be on it, with the date, not merged into it. When the history cannot distinguish a direct commit from a pull request, the line says “No pull request recorded” beside the commit. Where Kiln can't make an address for the repository's origin, the same words show without a link.
  - Replaces in part: AC-DONE-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a direct commit is shown as on the shared branch, with the date it reached it).

### Lay each line out in the order a person asks

A line reads from the top: what the work is, what runs next, where it stands. What a person rarely needs opens on request.

- [ ] **AC-LINE-01 — The summary sits directly under the title, with More where it is cut.** The summary of AC-TRACK-05 is cut at the end of its first line, and **More** follows the cut on that line. Outside Finished every line has More, even when its summary fits. Source material, which has no summary, shows there what it shows beside its title today, such as "Brief".
  - Replaces in part: AC-TRACK-05 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (one line in place of two throughout, with More at the cut, and outside Finished More shows even when the summary fits; the rest remains).
  - Replaces in part: AC-ASIDE-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a Set aside line also has More and Less to read its details).
  - Superseded in part by: AC-FOLDER-03 in `docs/changes/kiln-home-unrecognized-source-folders/kiln-home-unrecognized-source-folders-prd.md` (a line for a folder Kiln can't start from shows its summary where source material shows its kind; the rest remains).
  - Superseded in part by: AC-FACTS-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (source material shows its kind first among its facts instead of in the summary's place; AC-FACTS-02 gives the other part).
  - Superseded in part by: AC-FACTS-02 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (More no longer shows when the summary fits, and opens only the summary).
  - Superseded in part by: AC-FINISHED-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (a Finished line shows no summary, so no More; the rest remains).
- [ ] **AC-LINE-02 — Branch, documents and last change open with More.** More also shows three labelled facts: **Branch**, with the marks of AC-BRANCH-02 beside its name, **Documents**, the folder the line's documents are in, and **Last changed**. They show nowhere else on the line. Everything else a line says today, such as its repository in a folder of repositories and the reason it did not open, stays in view without More.
  - Replaces in part: AC-BRANCH-02 and AC-GROUP-04 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the branch, its marks and the time since the documents changed show once More is opened; the rest remains).
  - Replaces in part: AC-HOME-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a ready source shows its folder under More).
  - Superseded in part by: AC-WHY-04 in `docs/changes/kiln-home-why-is-this-here/kiln-home-why-is-this-here-prd.md` (the Why is this here? panel may give the line's branch, documents and last change among its facts; the rest remains).
  - Superseded in part by: AC-FACTS-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (the three facts show on the line instead of opening with More; the rest remains).
- [ ] **AC-LINE-03 — A Needs you line stands out from the list.** It is drawn as a tinted, outlined panel. Its Needs you label and its state, such as **Ready to merge**, are filled, its action is in larger bold words, and its **Open** button is solid.
- [ ] **AC-LINE-04 — An Idle line with nothing to say carries no state.** A line whose run is not running shows no state beside its buttons; the Idle heading says it. A line whose run is paused, open with Start not yet pressed, held until the home screen exits, or can't be read still says so there, in the words it has today (LINE-001).
  - Replaces in part: AC-GROUP-04 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (a line whose run is not running no longer says so).
  - Superseded in part by: AC-PAGE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (while more than one phase holds a place, a Needs you or paused line names the phases in that state, or the stop of the whole run, as the run's header does, and, with In parallel chosen, adds the line's additions while any phase holds a place; the rest remains).

### Say the same from a terminal and in the guide

A script sees what a person sees, and the guides describe the screen as built.

- [ ] **AC-CLI-01 — The list command gives each line's next step and track.** In place of today's sentence and five steps, the command that lists the home screen's lines gives each line's next step as the page shows it (its lead, any skill and the plain words) and its track's steps, each with its stage and status (AC-PATH-08). A Finished line gives its pull request or commit, and the address where it has one.
  - Replaces in part: AC-CLI-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (each line also gives its next step and track, which replace the sentence and five steps the command gives today, though AC-CLI-02 names neither; the rest remains).
  - Superseded in part by: AC-CLI-01 in `docs/changes/kiln-home-unrecognized-source-folders/kiln-home-unrecognized-source-folders-prd.md` (a line for a folder Kiln can't start from gives no track; the rest remains).
  - Superseded in part by: AC-CLI-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (source material gives no track; the rest remains).
- [ ] **AC-GUIDE-01 — The guides describe the line as built.** The README, `docs/kiln-command-line-and-bot-control.md` and the changelog's Unreleased entry describe the line as built: its next step, the track by its stage names, what opens with More, and the pull request link on Finished lines. None still describes it as it was, such as its five steps or sentence.
  - Replaces in part: AC-GUIDE-01 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the guide describes the next step and the track in place of the five steps; the rest remains).
  - Superseded in part by: AC-GUIDE-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (the guides describe the facts on the line, More as opening a long summary only, and the one-row Finished line; the rest remains).

## Design to Build

The mockup starts from the prototype the owner approved on 2026-12-08. The parts on the design list are built in the mockup's arrangement on the home screen. Everything else stays as Kiln has it.

**Design list**, all on the home screen:

- The line, in every group but Finished: the title with its buttons, the summary with More at the cut, the three labelled facts under More, the next-step line (including Checking and Unknown), and the track with its tips.
- The Needs you panel around a line that waits for the person.
- The working line's spinner, words and time beside its buttons.
- The Finished line.

**Context**, drawn only to show where the design sits:

- The top bar, the line that says what Kiln read, the heading and its paragraph, **Bring in something new**, the group headings and the folds.
- Kiln's own colors, type, and the style of its buttons and badges.
- The lines themselves. Kiln Cursor CLI and Ordered Fallbacks and the Kiln Finished lines are real. Print Order Slips is an invented Finished line in the folder view. Kiln delivery check recovery is real work drawn in an invented state, and the rest are invented to show a state.
- The strip above the page that switches between completed, checking and unread examples, and the page between one repository and a folder of repositories. It is the mockup's, not Kiln's.

The mockup departs from the approved prototype in four places, each to keep what Kiln does today: the groups are in today's order, with Idle before Ready to start; Finished is folded shut; a Set aside line is a whole line with **Put back**; and source material keeps **Review and start**. It also adds the states the prototype did not draw.

## Out of Scope

- Changes to the Enso Method. A rule for cancelling a phase is proposed to the method on its own. Until it has one, Kiln reads the line a person writes by hand, and Kiln still writes nothing into a repository.
- A board with one column per stage.
- Any change to what Open, Review and start, Set aside, Put back, Fetch, Exit Kiln and Bring in something new do, or to a run's own pages, apart from a run leaving out a cancelled phase (AC-READ-01).
- Which group a line is in, beyond AC-READ-01 and AC-READ-02.
- A pull request's state, reviews or checks. A Finished line only links it.
- Measuring the stage widths from recorded runs.
- Time spent, sessions or cost on a line. They stay on the run's own pages.
