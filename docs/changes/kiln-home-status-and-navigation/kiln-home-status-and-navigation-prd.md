# PRD: Kiln Home Status and Navigation

**Source:** The product owner's first use of the home screen and the decisions that followed, 2026-12-02.

**Changes:** the home screen, and the heading of a stage's Needs you page, of [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md), Exit Kiln and its command from [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-prd.md), the spending card of [Kiln Cursor CLI and Ordered Fallbacks](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md), the Needs you page of [Kiln Checks at a Stop](../kiln-checks-at-a-stop/kiln-checks-at-a-stop-prd.md), and the commands of [Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-prd.md).

**Assumptions:** [Kiln Home Status and Navigation assumptions](kiln-home-status-and-navigation-assumptions.md)

**Review alongside:** [the home screen, a run opened from it and Exit Kiln](mockups/kiln-home-status-and-navigation-prototype.html), which is one page to click through with a row of links to each state, and [the billing cards on a run's pages](mockups/kiln-home-status-and-navigation-billing-cards.html).

## Summary

Kiln's home screen shows where every piece of work stands without an explanation. Each line carries the same five steps, a sentence naming the exact stage, and the branch its documents are on. The list is grouped by what the person does next: what needs them, what is working now, what is idle, and what is ready to start. Finished work folds away by itself, and work that is going nowhere can be set aside.

Opening a run no longer opens a new tab. The run shows in the same tab, its pages lead back to the list while a home screen lists it, and the header counts what needs the person and what is working. Every page's header also carries Exit Kiln, which first says exactly which runs it stops. The home screen's list, and setting work aside, fetching and exiting, can also be reached from a terminal.

On a run's own pages, the card headed "Spending for this execution" goes away. The warning before separate charges moves into the card of the account that would be charged, and Cursor CLI gets an account card like Claude Code's and Codex's.

When Kiln stops a run because a step of its own failed, such as a push Git refused, the run's Needs you page says that first. It no longer says the session ended before it was done.

## Business Context

Kiln now runs the requirements stages as well as the build, and its home screen lists everything it found in a repository or a folder of repositories. Using it for the first time, the product owner could not tell where each piece of work stood: which had not started, which had a PRD, which were part-way through the requirements. The list also held work finished long ago, could not say which branches it had read, and opened a new browser tab for every run with no way back.

The owner's test for the result: it is understood by looking at it, not by reading an explanation of it. That covers where each piece of work stands, which branches were read, what is working right now, and what exiting will stop.

The spending card fails the same test. It lists every stage once for each agent that could run it and ends in a button whose name says nothing. When every stage runs on a subscription it asks for nothing, and the account cards above it already say how each account is billed.

So does the Needs you page, in one case found the same day. A Draft PRD session finished and committed its work, and Kiln stopped because a hook on the machine refused Kiln's push of the feature branch. The page was headed "Draft PRD ended before it was done" and said Kiln doesn't try to interpret why. Kiln had recorded exactly why, and showed it in a panel that a narrow window puts at the foot of a long page.

Terms used below:

- The **home screen** is the page `kiln` opens when no PRD is named. It lists the work in one repository, or in each repository directly inside a folder.
- A **line** is one piece of work on the home screen: a PRD, or source material a PRD has not been written from yet.
- A **run** is one piece of work open in Kiln, whether it is working, paused, waiting for the person or open with Start not yet pressed. Each run is still a Kiln of its own; the home screen and the run pages are views of them.
- A run is **working** while it carries out a step: a session works on it, Kiln checks or pushes its work, or it waits for a usage limit to reset.
- The **home screen's tab** is the browser tab the home screen is in (AC-NAV-01). A run started with `kiln run` in its own terminal also has **its own tab**, which that command opens.
- A run's **current step** is what its session is working on: a phase, a requirements stage, an audit, or the pull request, merge or push. It is smaller than the five steps of AC-TRACK-01.
- The **shared branch** is the branch new work is cut from, such as `develop`.
- An **account card** is the card on a run's pages that names one signed-in account and says how it is billed.

## Acceptance Criteria

### See where each piece of work stands

Every line shows the same five steps, so a person sees how far the work has got at a glance. A sentence beside the steps gives the detail.

- [ ] **AC-TRACK-01 — Every line shows the same five steps.** Every line, in the folded groups too, shows Source, PRD, Design, Plan and Build, in that order (TRACK-001). Finished steps are filled, the step the work is on is marked and part-filled, and later steps are empty. During the build, the Build step is filled by the share of phases built.
  - Superseded by: AC-PATH-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (every unfinished line carries a track of seven stages, Source material to Merge, in place of the five steps).
- [ ] **AC-TRACK-02 — The step the work is on is the first one not finished.** A step is finished as the table says. Kiln reads this from the documents that exist, the milestones recorded for the work and the phases built, and holds no list of the method's stages (AC-PLAN-02 and AC-PLAN-08 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`). A milestone reached outside Kiln counts once a Kiln session has found it reached. Until then, a step the documents can't show finished, such as a PRD's refinement, stays the step the work is on, whoever did the work.
  - Superseded by: AC-PATH-03 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (a step is done on its own evidence, and the next step is highlighted only where the evidence establishes it).

  | Step | Finished when |
  |---|---|
  | Source | The source material is ready to start, or a PRD exists |
  | PRD | The PRD is refined and no early review is waiting, or a technical design exists |
  | Design | The design is ready, or a phase plan exists |
  | Plan | The requirements are finished and no final review is waiting, or a phase is started or built |
  | Build | Every phase is built and merged, when the line moves to Finished |

- [ ] **AC-TRACK-03 — One sentence says the stage and what comes next.** Outside Finished, the line of every PRD or run says the exact stage the work has reached, in the installed method's name for it, and what comes next. During the build it also says how many phases are built out of how many. Where Kiln can't tell which stage within a step the work has reached (AC-TRACK-02), the sentence names the documents that exist, as in "PRD written", and says Kiln continues from there. Source material nothing was written from keeps the sentence AC-HOME-02 and AC-HOME-03 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` give its line.
  - Superseded by: AC-NEXT-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (each unfinished line leads with its next step, the skill its next session runs and the step in plain words, in place of the sentence).
  - Replaces in part: AC-HOME-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (on the home screen's lines, the sentence also says what comes next and, during the build, how many phases are built out of how many; the rest remains).
- [ ] **AC-TRACK-04 — How the work was started doesn't show.** No line says whether the work was started by hand or by Kiln. A line with a PRD or a run has one button, **Open**. Source material under Ready to start keeps **Review and start**. **Review and continue** goes away.
  - Replaces in part: AC-HOME-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (no line says whether the PRD was started by hand).
  - Replaces in part: AC-HOME-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the button names).
- [ ] **AC-TRACK-05 — A line with a PRD says what the work is.** Under its title, the line shows the first paragraph of the PRD's Summary as plain text, cut to two lines. **More** shows the whole paragraph and **Less** cuts it back to two lines. A paragraph that fits in two lines has neither. A PRD without a Summary shows nothing there, and source material keeps the line it has.
  - Superseded in part by: AC-LINE-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (one line in place of two throughout, with More at the cut, and outside Finished More shows even when the summary fits; the rest remains).
  - Superseded in part by: AC-FINISHED-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (a Finished line shows no summary; the rest remains).

### Group the list by what the person does next

The list is ordered by who has to act. Work waiting for the person comes first, because it is stalled until they act; work that is running comes second, and idle work third.

- [ ] **AC-GROUP-01 — Each piece of work is in one group.** Kiln places each by the first row that fits. Groups appear in the order Needs you, Working now, Idle, Ready to start, Not ready yet, then the two folded groups, Finished and Set aside. Each heading shows how many lines it holds, and a group with none is not shown.
  - Superseded in part by: AC-SEARCH-02 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (while text is typed and something matches, each group's heading counts only its matches, a group with no match is not shown, and Finished and Set aside open to show their matches; the rest remains).
  - Superseded in part by: AC-RECENT-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (the lines changed most recently are also listed under Recently changed, and each stays in its own group; the rest remains).

  | What is true of the work | Group |
  |---|---|
  | Its run's Kiln is running but the run's state can't be read | Idle (AC-GROUP-04) |
  | Every phase in its plan is built (AC-DONE-02 says how a PRD built without a plan counts) and merged into the shared branch, its run is neither working nor stopped at Needs you, and no round of refinement or feedback is part-way through. A stop saved in the record of a run whose Kiln isn't running doesn't count here once its own branch is merged into the shared branch, since the merge settled the work it stopped; a stop at a push of the plan, which comes after the merge, still counts | Finished, folded (AC-DONE-01) |
  | It waits for the person, and the person hasn't set it aside: a review is ready, every phase is built and only the merge is left while its run isn't working (LIST-002), Kiln stopped at Needs you, or the folder Kiln set the run up in is missing | Needs you |
  | Its run is working | Working now |
  | The person set it aside | Set aside, folded (AC-ASIDE-01) |
  | Any other PRD, or a Kiln run from source material whose PRD isn't written yet | Idle |
  | Source material nothing was written from | Ready to start or Not ready yet, as AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` places it |

  - Replaces in part: AC-HOME-04 and AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (Under way becomes Needs you, Working now and Idle; a PRD with every phase built is listed, under Finished once merged).
  - Replaces: AC-HOME-12 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the folded group of PRDs with nothing showing live work goes; those PRDs are under Idle).
  - Superseded in part by: AC-READ-02 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (for work Kiln holds no run of, "only the merge is left" also needs no audit left to run; the rest remains).
- [ ] **AC-GROUP-02 — A Needs you line says what is needed.** Where other lines carry a state, it carries the state of the first row that fits, and its sentence says what that row says.
  - Superseded in part by: AC-JOURNEY-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a run whose pull request waits for the person, or was closed without merging, reads **Needs you** in the header, not **PR ready for review**; the rest remains)

  | It waits for | State | Its sentence says |
  |---|---|---|
  | A missing folder | Folder missing | That the folder Kiln set the run up in is gone, before the run is opened |
  | A review | Waiting for your review | Since when the review has been ready |
  | The person, after Kiln stopped at Needs you | Needs you | Where the work stopped and, where Kiln recorded a check that failed, which one, as in "Draft PRD is committed. Kiln couldn't push the branch." |
  | A merge (LIST-002) | Ready to merge | That every phase is built, and any audit Kiln runs after them is done, and that its branch is not merged yet |

  The run's own page keeps its header for the merge, **PR ready for review**, as AC-WAIT-02 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` has it (LIST-002).

  - Replaces in part: AC-HOME-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the state a Needs you line carries in place of "waiting for the person").
  - Superseded in part by: AC-READ-02 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (for work Kiln holds no run of, "only the merge is left" also needs no audit left to run; the rest remains).
  - Superseded in part by: AC-PAGE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (while more than one phase holds a place, a Needs you or paused line names the phases in that state, or the stop of the whole run, as the run's header does, and, with In parallel chosen, adds the line's additions while any phase holds a place; the rest remains).
- [ ] **AC-GROUP-03 — A working line shows what its run is doing, where the eye lands.** In the place where other lines carry a state, a working line says what its run is doing: the phase or stage its session is on, such as "Implementing phase 3", or the usage limit it waits for and when that resets, as the run's own page says. Under it is how long the run has been at it. While a session works, the moving mark Kiln's run pages show on a phase being implemented sits beside the words, and the step the work is on moves too. Nothing moves while the run waits, or for a person who has asked for reduced motion.
  - Superseded in part by: AC-NEXT-04 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (the line also says Running now or Waiting for usage, the skill of the step it is on and the skill that follows; the step the work is on is outlined instead of moving; the rest remains).
  - Replaces in part: AC-HOME-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a working line names what it is doing in place of the state "working").
  - Superseded in part by: AC-PAGE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (while more than one phase holds a place, the working line's words follow the run's header, and, with In parallel chosen, the line's additions while any phase holds a place; the rest remains).
  - Superseded in part by: AC-JOURNEY-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a working line names the phase or stage as the run's header does, as in "Running phase 3"; the rest remains)
- [ ] **AC-GROUP-04 — An Idle line says its state and how long it has been quiet.** It says whether its run is paused, open with Start not yet pressed, held until the home screen exits (AC-EXIT-04), or not running, and how long ago its documents last changed. A line whose run's state can't be read says so and gives the address.
  - Replaces in part: AC-HOME-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the states an Idle line carries).
  - Superseded in part by: AC-LINE-02 and AC-LINE-04 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (the time since the documents changed shows once More is opened, and a line whose run is not running no longer says so; the rest remains).
- [ ] **AC-GROUP-05 — Opening a line moves nothing.** Opening a line never moves it to another group. A run whose Kiln, once started, carries on work it had left unfinished, such as a Pause now not yet released, is under Working now once its Kiln answers, while that work runs, as any working run is. The setup Start began, if left unfinished, is finished before the Kiln answers, so no answer comes while it runs.
  - Amended by the test audit, 2026-12-05, to match the technical design: `kiln run` finishes an unfinished setup before it serves, because a setup that fails is undone and Kiln then serves Documents found instead (Kiln v1 technical design, the startup order).

### Let finished work leave the list by itself

Work that is built and merged needs nothing, so it is out of the way without anyone tidying up.

- [ ] **AC-DONE-01 — Built and merged work is under Finished.** The group is folded shut at the end of the page. Opened, it lists the newest merge first, each line with its title, its repository, how many phases it had or that it wasn't split into phases, the branch it merged into and the date. These lines have every step filled and no buttons, apart from More and Less on a long summary (AC-TRACK-05).
  - Superseded in part by: AC-FIN-01 and AC-FIN-02 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (a Finished line has no steps, names its repository only in a folder of repositories, and links the pull request or commit that brought its build to the shared branch; work committed straight to the shared branch is on it, with the date it reached it; the rest remains).
  - Superseded in part by: AC-SEARCH-02 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (while text is typed and something matches, each group's heading counts only its matches, a group with no match is not shown, and Finished and Set aside open to show their matches; the rest remains).
  - Superseded in part by: AC-FINISHED-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (no count of phases, More or Less; the rest remains).
- [ ] **AC-DONE-02 — Built work is placed by its phase documents and Git.** Whether every phase is built, and whether the work is merged, is read from the phase documents and Git, whatever Kiln's own record of the run says and whether or not the folder Kiln set it up in still exists. A PRD with no phase document counts as built when the PRD itself carries a `**Closed:**` line before its first section, the line the Enso Method writes when it builds a whole PRD in one session; once the PRD has a phase document, its phase documents decide.
  - Replaces in part: AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a PRD with every phase built is listed, under Finished once merged and as Ready to merge before that, instead of not listed).
  - Superseded in part by: AC-READ-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (a cancelled phase counts as neither built nor open).
  - Superseded in part by: AC-PICKUP-06 in `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md` (a run's work also counts as merged when Kiln confirmed its pull request merged, by any merge method, and the base branch holds that merge; commits added to its branch after that merge count only when they add or change a phase document).

### Show which branches Kiln read

A person should see where Kiln looked, and where each line's documents are, without asking.

- [ ] **AC-BRANCH-01 — The top of the page says what was read.** One quiet line above the heading names the repository or folder, says that Kiln reads every branch, on this machine and on origin, and says when origin was last fetched (AC-FETCH-02).
- [ ] **AC-BRANCH-02 — Each line names its branch.** Every line outside Finished names the branch its documents are on, marked as the table says.
  - Superseded in part by: AC-LINE-02 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (the branch and its marks show once More is opened; the rest remains).

  | Mark | When |
  |---|---|
  | Not merged | The documents are on a branch that hasn't merged into the shared branch |
  | On origin only | What the line shows is on origin and not on this machine |
  | Not committed | Source material has changes that are not committed on the shared branch |

### Fetch origin without being asked, and only fetch

The list is current without the person thinking about it, and Kiln never changes their branches to get there.

- [ ] **AC-FETCH-01 — Kiln fetches each repository's origin whenever the home screen is shown.** That is when it opens and each time the person comes back to it. The fetch runs in the background. The list shows at once from what is already on this machine, and updates when the fetch brings something new.
  - Replaces in part: AC-GIT-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Kiln also fetches each repository's origin from the home screen; it changes no local branch, checkout or worktree).
- [ ] **AC-FETCH-02 — The top line says the fetch happened.** It says "Fetching origin" while a fetch runs, and afterwards how long ago origin was fetched. A **Fetch** link in that line fetches again. It is a link in the line, not a button of its own.
- [ ] **AC-FETCH-03 — Fetching changes nothing local.** Kiln never pulls, merges or changes a local branch, the checkout or a worktree. What the fetch finds shows in the list: work that is only on origin is marked On origin only, and source material the local shared branch lacks is under Not ready yet, saying to pull that branch.
- [ ] **AC-FETCH-04 — An origin that can't be reached doesn't hold the list back.** The top line names each repository that has an origin Kiln could not reach. That repository's work on this machine is listed as usual.

### Set aside work that is going nowhere

Kiln can't know that unfinished work was abandoned. The person can move it out of the way, and get it back.

- [ ] **AC-ASIDE-01 — A line known not to be working can be set aside.** Each line under Needs you, Idle, Ready to start and Not ready yet has **Set aside**, so work the person has already dealt with outside Kiln can leave Needs you. Pressed, the line moves to a Set aside group, folded shut at the end of the page. Lines under Working now, Finished lines, and a line whose run's state can't be read have none.
  - Superseded in part by: AC-SEARCH-02 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (while text is typed and something matches, each group's heading counts only its matches, a group with no match is not shown, and Finished and Set aside open to show their matches; the rest remains).
- [ ] **AC-ASIDE-02 — Setting aside can be undone at once, and later.** Right after a line is set aside the page offers **Undo**. Each line in the Set aside group has only **Put back**. Either returns the line to its group.
  - Superseded in part by: AC-LINE-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (a Set aside line also has More and Less to read its details).
- [ ] **AC-ASIDE-03 — Set aside is remembered on this machine only.** It holds after Kiln restarts, on every home screen on the machine that lists the work. Kiln writes nothing into a repository for it and changes no run.
  - Replaces in part: AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (Kiln also reads the set-aside record kept on this machine; the rest remains).
- [ ] **AC-ASIDE-04 — Work that becomes active comes back.** A set-aside line whose run starts working, or has worked since it was set aside, is listed in the group its facts give and is no longer set aside; a run that comes to need the person again has worked since, so it is listed under Needs you. Otherwise it stays set aside, even while it waits for the person.

### Move between runs in one tab

One tab serves every run. The person opens a run, comes back to the list and opens another, while all of them keep working.

- [ ] **AC-NAV-01 — Opening a line shows the run in the same tab.** **Open** and **Review and start** show the run in the tab the home screen is in. No other tab or window opens, blank or otherwise.
  - Replaces in part: AC-HOME-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the run takes the home screen's tab, and **All work** returns to the home screen).
- [ ] **AC-NAV-02 — Every run page has a way back.** While a home screen that lists the run is running, each of the run's pages shows **All work**, which leads to that home screen, in whichever tab the page is (NAV-001).
  - Superseded in part by: AC-BACK-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (how the way back looks and where it stands; the rest remains)
- [ ] **AC-NAV-03 — The header counts what needs the person and what is working.** On the home screen, and on a run's pages while a home screen lists the run, the header says how many lines are under Needs you and how many under Working now, as in "2 need you · 2 working". It counts everything that home screen lists, whatever repository filter is chosen, and pressing it shows the home screen. When both counts are zero, it says nothing needs the person or is working. AC-EXIT-07 says what it shows after an exit.
  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a run page's top bar also carries the counts and Exit Kiln, with **All work** beneath it, all of which the mockups predate; the rest remains).
- [ ] **AC-NAV-04 — Runs keep working wherever the person is.** Moving between pages, returning to the home screen and closing the tab neither pause nor stop any run.
- [ ] **AC-NAV-05 — Both ways of starting stay.** `kiln run` in its own terminal opens the run in a tab of its own, as today. That run is also listed on the home screen of a folder that holds it, and opened from there it shows in the home screen's tab.
- [ ] **AC-NAV-06 — Bringing source material in is behind a button.** When anything is listed, the panel that explains how to bring source material in opens from **Bring in something new** beside the heading, and closes again. It says what it says today. With nothing found it is still the page's main content.
  - Replaces in part: AC-HOME-06 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the panel opens on request instead of always showing beside the list).

### Exit Kiln from any page, knowing what stops

Exit Kiln is in every page's header. It stops what Ctrl+C would stop in the terminal that page's run was started from: the home screen with the runs it started, or one run started in its own terminal. Before anything stops, one short page says exactly which runs that is.

- [ ] **AC-EXIT-01 — Exit Kiln is in the header of every page, and no page has another.** It stops what the table says, which is what Ctrl+C would stop in the terminal the page's run was started from (EXIT-001). Pressing it stops nothing: it opens the exit page for what it would stop, which also offers **Keep Kiln open**. A finished run's pages no longer have an Exit Kiln of their own.

  | Page | What exiting from it stops |
  |---|---|
  | The home screen, and any page of a run it started | The home screen and every run it started |
  | Any page of a run started with `kiln run` in its own terminal, in either tab, or of a run whose home screen is no longer running | That run alone (AC-EXIT-08) |

  - Replaces in part: AC-EXIT-01 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (where Exit Kiln is and when it is offered: in the header of every page of every run, finished or not, opening the exit page, in place of the finished run's own button).
- [ ] **AC-EXIT-02 — The exit page lists exactly the runs it will stop.** Its heading says how many runs stop. Under it are the runs this home screen started that are working, each by name with what it is in the middle of and for how long, and those it started whose state can't be read, each saying so; on this page such a run counts as working. Each is marked with an X that is not a control, so nobody takes the list for a choice of runs. A long list scrolls by itself, so the choices under it stay in view.
- [ ] **AC-EXIT-03 — The page lists nothing that isn't interrupted.** Runs the home screen started that are not working end with it and are not listed, including runs waiting for the person. A run started in its own terminal is not stopped. When one of those is working, one quiet line under the list, set apart from it, names it and says it keeps running.
- [ ] **AC-EXIT-04 — With runs working, there are two ways to exit.** The page offers the choices in the table.

  | Choice | What happens |
  |---|---|
  | Exit after the current step | Each listed run finishes its current step, waiting out any usage limit, and nothing more starts from this home screen, in a listed run or any other. A run whose usage-limit wait ends when Kiln's build preflight is due stops before the preflight instead, and runs it and then finishes its step the next time it runs. The home screen exits once none of the runs it started is working |
  | Exit now | Each listed run is interrupted as Ctrl+C in its terminal would interrupt it, with the interruption recorded so the run picks up there next time. The home screen exits at once |

  However the home screen exits, here or by AC-EXIT-06, no agent process is left behind for the runs it stops, and no pull request, branch or worktree changes. The terminal's last line says where it was exited from, as today.

  - Replaces in part: AC-KEEP-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Kiln also ends, with the runs the home screen started, when the person exits from the home screen's Exit Kiln; the rest remains).
  - Replaces in part: AC-VERIFY-01 in `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-prd.md`, AC-STAGE-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`, AC-WAIVE-04 in `docs/changes/kiln-completion-waivers/kiln-completion-waivers-prd.md` and AC-STOP-07 in `docs/prds/kiln-v1/kiln-v1-prd.md` (while the home screen waits to exit, or a run started with `kiln run` waits on its own exit (AC-EXIT-08), a passing check or a saved waiver starts nothing; of AC-STOP-07, only the broken-plan part).
  - Replaces in part: AC-AUTO-02, AC-RESUME-02 and AC-LIMIT-02 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (while the home screen, or a run started with `kiln run`, waits to exit after the current step, a wait that ends with the build preflight due resumes nothing: the run holds before the preflight).
  - Amended by the delivery audit, 2026-12-03, to match the technical design ("Exit after the current step", What is not held): a preflight due at the end of a usage-limit wait is not started.

- [ ] **AC-EXIT-05 — While the home screen waits to exit, it says so.** After **Exit after the current step**, the home screen says it is exiting and what it is waiting for, and each run it waits for says on its line that the home screen exits after this. **Keep Kiln open** there cancels the exit, and the runs carry on past their current step.
- [ ] **AC-EXIT-06 — With nothing working, the exit page offers one way out.** The page says nothing is interrupted and offers one **Exit Kiln**.
- [ ] **AC-EXIT-07 — After an exit, the page and its header name what exited.** That is the home screen, or a run started with `kiln run` by its name; neither says Kiln has exited or that nothing is running. The header shows no counts and no Exit Kiln.

  | Exited with | The page also says |
  |---|---|
  | The home screen's Exit Kiln | Each run interrupted, with where; each run started in its own terminal that is working and keeps running (AC-EXIT-03); and the command that opens the home screen again |
  | The Exit Kiln of a run started with `kiln run` (AC-EXIT-08) | Where the run was interrupted, when Exit now interrupted it; the command that opens it again; and that the page no longer updates, as today. Where a home screen listed the run, it keeps All work as it was at the exit |

  - Replaces in part: AC-EXIT-02 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (the page and header name the run instead of saying Kiln has exited, the page says where a working run was interrupted, and it keeps All work where a home screen listed the run; the rest remains).
- [ ] **AC-EXIT-08 — A run started with `kiln run` exits the same way, alone.** Its header's Exit Kiln opens the same exit page, for that run only. While the run is working, the page lists it by name with what it is in the middle of and for how long, marked as AC-EXIT-02 marks a run, and offers **Exit after the current step** and **Exit now**, each doing to that one run what AC-EXIT-04 says. Otherwise the page says nothing is interrupted and offers one **Exit Kiln** (AC-EXIT-06). When a home screen lists the run, one quiet line, set apart as in AC-EXIT-03, says that home screen and the runs it started keep running. After **Exit after the current step**, the run's pages say it exits after its current step and offer **Keep Kiln open**, which cancels the exit (AC-EXIT-05); the run exits once it is no longer working, including when that step ends by stopping for the person. The run ends as AC-EXIT-04 says a home screen does, with no agent process left behind and nothing changed in a pull request, branch or worktree.
  - Replaces in part: AC-KEEP-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a run started with `kiln run` also ends when the person exits it from its header's Exit Kiln, whether or not it is finished; the rest remains).
  - Added from stakeholder feedback, 2026-12-03 (EXIT-001).

### Say why Kiln stopped when Kiln knows

A page that blames the session when the session did its job sends the person looking for a problem that isn't there.

- [ ] **AC-WHY-01 — A stop caused by Kiln's own step is headed by that step.** When a requirements stage's session reported its work finished, everything is committed, and Kiln stopped only because a step Kiln takes itself failed, such as a push of the feature branch that Git refused, the stage's Needs you page is headed by that step, as in "Kiln couldn't push the feature branch", with what Git said under it. The page does not say the session ended before it was done, or that Kiln doesn't try to interpret why. The session's last message still shows, after the reason. The page says only what Kiln recorded about its own step, never a guessed cause (AC-STOP-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` is unaffected).
  - Replaces in part: AC-STAGE-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the heading of a stage's Needs you page when its session finished and only a step of Kiln's failed; the controls are unchanged).
- [ ] **AC-WHY-02 — The reason is in view before the session's last message.** On the standard Needs you page, the failing rows under **Why Kiln stopped** show without scrolling past the session's last message: above it, in the main card, at any width.
  - Replaces in part: AC-STOPCHECK-01 in `docs/changes/kiln-checks-at-a-stop/kiln-checks-at-a-stop-prd.md` (where the failing rows show: no longer in the side panel that a narrow window puts at the foot of the page; what they say is unchanged).
  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-PLAN-01 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the failing rows leave the side panel their Needs you mockups draw; the rest of the layout remains).
  - Superseded in part by: AC-STOP-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the card lists only what is missing, without the checks that passed, a count or the headings this criterion gives; the rest remains)

### Take the spending card off a run's pages

A run's pages say how each account is billed in that account's card. A second card repeating every stage for every agent told the person nothing more, so it goes.

- [ ] **AC-BILL-01 — The spending card is gone.** A run's pages no longer show the card headed "Spending for this execution" or its **Recheck spending** button, and nothing on them, such as the reason Start is held, sends the person to review spending. The rules for what may start are unchanged.
  - Replaces in part: AC-ROUTE-05, AC-SPEND-02 and AC-SPEND-03 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (where the choices, the warning and the acceptance are shown; what they require is unchanged).
- [ ] **AC-BILL-02 — Separate charges are warned about in the card of the account that pays (BILL-001).** The warning, the choice and the acceptance that AC-SPEND-02 and AC-SPEND-03 of Kiln Cursor CLI and Ordered Fallbacks require for a route billed separately from a subscription show in the card of the account that would be charged, which also names the activities that would use the route.
  - Superseded in part by: AC-PAY-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the warning and the choice are in the account's entry in the Accounts card; what they require is unchanged).
- [ ] **AC-BILL-03 — A run on subscriptions shows no spending wording.** When every activity in the plan runs on a subscription, no page of the run shows a separate-charges warning, a tick or a spending list. Each account card says how that account is billed, as today.
  - Superseded in part by: AC-ACCT-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (what an account's card says is said in its entry; the rest remains).
- [ ] **AC-BILL-04 — Cursor CLI has an account card like the others.** Wherever a run's pages show Claude Code's and Codex's account cards, a run whose plan uses Cursor CLI shows one for it too. It names the signed-in account and plan, says how the account is billed, and shows the usage reading with the time it was read, telling a reading Kiln couldn't get apart from 0%. Once Cursor CLI has run, it also shows the billing used at its last launch, as the others do.
  - Replaces in part: AC-USAGE-02 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (where the usage reading and the time it was read are shown; which reading a threshold decision may use is unchanged).
  - Superseded by: AC-ACCT-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (Cursor CLI has an entry like the others whenever it is signed in, with its usage as AC-READ-01 says).
- [ ] **AC-BILL-05 — Each activity's choices are on its own row.** Before Start, an activity's row in the plan shows its first choice and its fallbacks in order, and says of each choice whether it will be used, is an alternative or will be skipped, and why. Each activity says this once, on its row, and no card repeats it for each account.
  - Superseded in part by: AC-PLAN-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a row shows the one choice it runs on, without its fallbacks or the words **Will run on**, **Running on** and **Ran on**; the rest remains)
- [ ] **AC-BILL-06 — An account Kiln can't use says why in its card, and one model it can't use says why on the row (BILL-002).** When Kiln can't identify what an account charges, or is still checking, that account's card says so. A reason that concerns one model on an account, such as a model whose payer Kiln can't identify in Cursor, shows once, on the row of each activity that chose it (AC-BILL-05). No account card states that reason, and no card names an activity for a route that won't be used.
  - Superseded in part by: AC-ACCT-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (what an account's card says is said in its entry; the rest remains).

### Do the same from a terminal

A script or chat bot can do what a person can click, so the home screen's new controls have commands too.

- [ ] **AC-CLI-01 — The home screen's controls have commands.** **Set aside**, **Put back**, **Fetch**, and the exit choices (**Exit after the current step**, **Exit now**, the one **Exit Kiln** of AC-EXIT-06, and **Keep Kiln open**) have a command with the control's effect and eligibility, for the home screen of the folder the command is run in. A command names a line by the path `kiln run` takes for it. Opening a line has no command: it only changes what the tab shows. `kiln exit` naming a run the home screen started stops nothing and says to exit the home screen instead (AC-EXIT-01). Naming a run started with `kiln run`, `kiln exit` offers that run's exit choices, and a command cancels an exit that is waiting, each with the control's effect and eligibility (AC-EXIT-08).
  - Replaces in part: AC-ACT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (the home screen's commands join the commands; the rest remains).
  - Replaces in part: AC-BOT-01 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (`kiln exit` no longer stops a run the home screen started; for a run started with `kiln run` it also exits one that is working, by either choice).
  - Added in refinement.
- [ ] **AC-CLI-02 — A caller can see the home screen's list and what each line allows now.** A command lists what the home screen of the folder it is run in lists: each line's group, state and branch, and which of its controls are available now, with the reason one is not, as AC-ACT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` has run detail do. The list, Set aside, Put back and Fetch work whether or not a home screen is running there. With none running, the exit commands stop nothing and say so.
  - Added in refinement.
  - Superseded in part by: AC-CLI-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (each line also gives its next step and track, which replace the sentence and five steps; the rest remains).

### Explain it where people install Kiln

- [ ] **AC-GUIDE-01 — The public guide describes the home screen as built.** The README describes the groups, opening a run in the same tab with All work to return, Set aside, and Exit Kiln from the header. It no longer mentions **Review and continue** or the spending card.
  - Superseded in part by: AC-GUIDE-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (the guide describes the next step and the track in place of the five steps; the rest remains).

## Out of Scope

- Showing a run's output, sessions or cost on the home screen. They stay on the run's own pages; the home screen shows only what is needed to decide whether to open a run.
- Choosing which runs to stop on the exit page. It stops every run the home screen started, or none.
- Stopping a run that was started in its own terminal from the home screen. It is exited from its own pages or its terminal (AC-EXIT-08).
- Any change to a run's own pages beyond the header, the All work link, the billing cards and the wording that sent the person to the spending card (AC-BILL-01), the choices on each plan row (AC-BILL-05), Exit Kiln, the exit page of a run started with `kiln run` and the page after an exit (AC-EXIT-01, AC-EXIT-07, AC-EXIT-08), nothing starting from them while the home screen, or the run itself, waits to exit (AC-EXIT-04, AC-EXIT-08), and the Needs you page's heading and where its reason shows (AC-WHY-01, AC-WHY-02).
- Changing when Kiln pushes, or what it does when a push is refused. Kiln still stops at Needs you (AC-STAGE-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`); only what the page says changes.
- Changing what the billing rules allow or when Start is held. Only where the warning and the choices are shown changes.
- Waiting for the test audit of Kiln Cursor CLI and Ordered Fallbacks to finish before the billing cards change. That audit holds tests on the spending card's wording and was still running on 2026-12-02. It goes to the technical design's Delivery section, "Before the build".
- Changes to the Enso Method. Set aside is remembered by Kiln on the person's machine, and nothing here writes into a repository.
