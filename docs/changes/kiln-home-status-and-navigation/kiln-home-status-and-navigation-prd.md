# PRD: Kiln Home Status and Navigation

**Source:** The product owner's first use of the home screen and the decisions that followed, 2026-12-02.

**Changes:** the home screen of [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md), Exit Kiln from [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-prd.md), the spending card of [Kiln Cursor CLI and Ordered Fallbacks](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md), and the Needs you page of [Kiln Checks at a Stop](../kiln-checks-at-a-stop/kiln-checks-at-a-stop-prd.md).

**Assumptions:** [Kiln Home Status and Navigation assumptions](kiln-home-status-and-navigation-assumptions.md)

**Review alongside:** [the home screen, a run opened from it and Exit Kiln](mockups/kiln-home-status-and-navigation-prototype.html), which is one page to click through with a row of links to each state, and [the billing cards on a run's pages](mockups/kiln-home-status-and-navigation-billing-cards.html).

## Summary

Kiln's home screen shows where every piece of work stands without an explanation. Each line carries the same five steps, a sentence naming the exact stage, and the branch its documents are on. The list is grouped by what the person does next: what needs them, what is working now, what is idle, and what is ready to start. Finished work folds away by itself, and work that is going nowhere can be set aside.

Opening a run no longer opens a new tab. The run shows in the same tab, every run page leads back to the list, and the header of every page says how many runs need the person and how many are working. The header also carries Exit Kiln, which first says exactly which runs it stops.

On a run's own pages, the card headed "Spending for this execution" goes away. The warning before separate charges moves into the card of the account that would be charged.

When Kiln stops a run because a step of its own failed, such as a push Git refused, the run's Needs you page says that first. It no longer says the session ended before it was done.

## Business Context

Kiln now runs the requirements stages as well as the build, and its home screen lists everything it found in a repository or a folder of repositories. Using it for the first time, the product owner could not tell where each piece of work stood: which had not started, which had a PRD, which were part-way through the requirements. The list also held work finished long ago, could not say which branches it had read, and opened a new browser tab for every run with no way back.

The owner's test for the result: it is understood by looking at it, not by reading an explanation of it. That covers where each piece of work stands, which branches were read, what is working right now, and what exiting will stop.

The spending card fails the same test. It lists every stage once for each agent that could run it and ends in a button whose name says nothing. When every stage runs on a subscription it asks for nothing, and the account cards above it already say how each account is billed.

So does the Needs you page, in one case found the same day. A Draft PRD session finished and committed its work, and Kiln stopped because a hook on the machine refused Kiln's push of the feature branch. The page was headed "Draft PRD ended before it was done" and said Kiln doesn't try to interpret why. Kiln had recorded exactly why, and showed it in a panel that a narrow window puts at the foot of a long page.

Terms used below:

- The **home screen** is the page `kiln` opens when no PRD is named. It lists the work in one repository, or in each repository directly inside a folder.
- A **line** is one piece of work on the home screen: a PRD, or source material a PRD has not been written from yet.
- A **run** is one piece of work open in Kiln, whether it is working, paused, waiting or not started. Each run is still a Kiln of its own; the home screen and the run pages are views of them.
- A run's **current step** is the phase, requirements stage or audit its session is working on.
- The **shared branch** is the branch new work is cut from, such as `develop`.
- An **account card** is the card on a run's pages that names one signed-in account and says how it is billed.

## Acceptance Criteria

### See where each piece of work stands

Every line shows the same five steps, so a person sees how far the work has got at a glance. A sentence beside the steps gives the detail.

- [ ] **AC-TRACK-01 — Every line shows the same five steps.** Each line under Needs you, Working now, Idle and Ready to start shows Source, PRD, Design, Plan and Build, in that order (TRACK-001). Finished steps are filled, the current step is marked and part-filled, and later steps are empty. During the build, the Build step is filled by the share of phases built.
- [ ] **AC-TRACK-02 — The current step is the first one not finished.** A step is finished as the table says. Kiln reads this from the documents that exist, the milestones the work has reached and the phases built, and holds no list of the method's stages (AC-PLAN-02 and AC-PLAN-08 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`). Where the documents can't tell whether a step is finished, such as a PRD drafted or refined by hand, that step stays current.

  | Step | Finished when |
  |---|---|
  | Source | The source material is ready to start, or a PRD exists |
  | PRD | The PRD is refined and no early review is waiting, or a technical design exists |
  | Design | The design is ready, or a phase plan exists |
  | Plan | The requirements are finished and no final review is waiting, or a phase is started or built |
  | Build | Every phase is built and merged, when the line moves to Finished |

- [ ] **AC-TRACK-03 — One sentence says the stage and what comes next.** Each line says the exact stage the work has reached, in the installed method's name for it where Kiln ran that stage, and what comes next where Kiln knows it. During the build it says how many phases are built out of how many. Where the documents can't tell two stages apart, the sentence names the documents that exist.
- [ ] **AC-TRACK-04 — How the work was started doesn't show.** No line says whether the work was started by hand or by Kiln. Work that has a PRD has one button, **Open**. Source material with no PRD keeps **Review and start**. **Review and continue** goes away.
  - Replaces in part: AC-HOME-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (no line says whether the PRD was started by hand).
  - Replaces in part: AC-HOME-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the button names).

### Group the list by what the person does next

The list is ordered by who has to act. Work waiting for the person comes first, because it is stalled until they act; work that is running comes second, and idle work third.

- [ ] **AC-GROUP-01 — Each piece of work is in one group.** Kiln places each by the first row that fits. Groups appear in the order Needs you, Working now, Idle, Ready to start, Not ready yet, then the three folded groups. Each heading shows how many lines it holds, and a group with none is not shown.

  | What is true of the work | Group |
  |---|---|
  | Every phase in its plan is built, its work is merged into the shared branch, and no refinement or feedback round is part-way through | Finished, folded (AC-DONE-01) |
  | It is stopped for the person: a review is ready, Kiln stopped at Needs you, or the folder Kiln set the run up in is missing | Needs you |
  | A session is working on it, or waiting for a usage limit to reset | Working now |
  | The person set it aside | Set aside, folded (AC-ASIDE-01) |
  | Any other work that AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` places under way, including a finished build that is only waiting to be merged (LIST-002) | Idle |
  | Any other PRD | The folded group of PRDs with no phase plan, as AC-HOME-12 there describes it (LIST-001) |
  | Source material nothing was written from | Ready to start or Not ready yet, as AC-HOME-13 there places it |

  - Replaces in part: AC-HOME-04 and AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (Under way becomes Needs you, Working now and Idle; a PRD with every phase built and merged is listed under Finished).
- [ ] **AC-GROUP-02 — A Needs you line says what is needed.** Where other lines carry a state, it says "Waiting for your review", "Needs you" or "Folder missing". Its sentence says since when a review has been ready, or where the work stopped and, where Kiln recorded a check that failed, which one, as in "Draft PRD is committed. Kiln couldn't push the branch." A run whose folder is missing says so on its line, before it is opened.
- [ ] **AC-GROUP-03 — A working line shows what it is doing, where the eye lands.** In the place where other lines carry a state, a working line names the phase or stage being worked on, such as "Implementing phase 3 of 5", and under it how long the run has been on it. Beside the activity is the same moving mark Kiln's run pages show on a phase being implemented, and the line's current step moves too. For a person who has asked for reduced motion nothing moves, and the words remain.
- [ ] **AC-GROUP-04 — An Idle line says its state and how long it has been quiet.** It says whether its run is paused or not running, and how long ago its documents last changed. A run whose Kiln is running but whose state can't be read is listed here, and its line says so and gives the address.
- [ ] **AC-GROUP-05 — Opening a line moves nothing.** A line changes group only when work on it starts, stops or finishes, never because it was opened.

### Let finished work leave the list by itself

Work that is built and merged needs nothing, so it is out of the way without anyone tidying up.

- [ ] **AC-DONE-01 — Built and merged work is under Finished.** The group is folded shut at the end of the page. Opened, it lists the newest merge first, each line with its title, its repository, how many phases it had, the branch it merged into and the date. These lines carry no steps and no buttons.
- [ ] **AC-DONE-02 — Finished is read from the phase documents and Git.** Work that fits AC-GROUP-01's first row is under Finished whatever Kiln's own record of the run says, including a run Kiln never recorded as complete and a run whose folder is gone. It is never listed as under way or as missing its folder.
  - Replaces in part: AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a PRD with every phase built is listed under Finished instead of not listed).

### Show which branches Kiln read

A person should see where Kiln looked, and where each line's documents are, without asking.

- [ ] **AC-BRANCH-01 — The top of the page says what was read.** One quiet line above the heading names the repository or folder, says that Kiln reads every branch, on this machine and on origin, and says when origin was last fetched (AC-FETCH-02).
- [ ] **AC-BRANCH-02 — Each line names its branch.** Every line outside Finished names the branch its documents are on, marked as the table says.

  | Mark | When |
  |---|---|
  | Not merged | The documents are on a branch that hasn't merged into the shared branch |
  | On origin only | What the line shows is on origin and not on this machine |
  | Not committed | Source material has changes that are not committed on the shared branch |

### Fetch origin without being asked, and only fetch

The list is current without the person thinking about it, and Kiln never changes their branches to get there.

- [ ] **AC-FETCH-01 — Kiln fetches each repository's origin when the home screen opens.** The fetch runs in the background. The list shows at once from what is already on this machine, and updates when the fetch brings something new.
- [ ] **AC-FETCH-02 — The top line says the fetch happened.** It says "Fetching origin" while a fetch runs, and afterwards how long ago origin was fetched. A **Fetch** link in that line fetches again. It is a link in the line, not a button of its own.
- [ ] **AC-FETCH-03 — Fetching changes nothing local.** Kiln never pulls, merges or changes a local branch, the checkout or a worktree. What the fetch finds shows in the list: work that is only on origin is marked On origin only, and source material the local shared branch lacks is under Not ready yet, saying to pull that branch.
- [ ] **AC-FETCH-04 — An origin that can't be reached doesn't hold the list back.** The top line names each repository whose origin could not be reached. That repository's work on this machine is listed as usual.

### Set aside work that is going nowhere

Kiln can't know that unfinished work was abandoned. The person can move it out of the way, and get it back.

- [ ] **AC-ASIDE-01 — An Idle line can be set aside.** Each Idle line has **Set aside**. Pressed, the line moves to a Set aside group, folded shut at the end of the page. Lines in other groups have no Set aside (SET-001).
- [ ] **AC-ASIDE-02 — Setting aside can be undone at once, and later.** Right after a line is set aside the page offers **Undo**. Each line in the Set aside group has **Put back**. Either returns the line to its group.
- [ ] **AC-ASIDE-03 — Set aside is remembered on this machine only.** It holds after Kiln restarts, on every home screen on the machine that lists the work. Kiln writes nothing into a repository for it and changes no run.
- [ ] **AC-ASIDE-04 — Work that becomes active comes back.** A set-aside line that starts working, or comes to need the person, is listed in that group and is no longer set aside.

### Move between runs in one tab

One tab serves every run. The person opens a run, comes back to the list and opens another, while all of them keep working.

- [ ] **AC-NAV-01 — Opening a line shows the run in the same tab.** **Open** and **Review and start** show the run in the tab the home screen is in. No other tab or window opens, blank or otherwise.
  - Replaces in part: AC-HOME-05 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the run takes the home screen's tab, and **All work** returns to the home screen).
- [ ] **AC-NAV-02 — Every run page has a way back.** While a home screen that lists the run is running, each of the run's pages shows **All work**, which leads to that home screen (NAV-001).
- [ ] **AC-NAV-03 — The header counts what needs the person and what is working.** On the home screen, and on a run's pages while a home screen lists the run, the header says how many runs need the person and how many are working, as in "2 need you · 2 working". It counts everything that home screen lists, whatever repository filter is chosen, and pressing it shows the home screen. With neither, it says nothing is running.
- [ ] **AC-NAV-04 — Runs keep working wherever the person is.** Moving between pages, returning to the home screen and closing the tab neither pause nor stop any run.
- [ ] **AC-NAV-05 — Both ways of starting stay.** `kiln run` in its own terminal opens the run in a tab of its own, as today. That run is also listed on the home screen of a folder that holds it, and opened from there it shows in the home screen's tab.
- [ ] **AC-NAV-06 — Bringing source material in is behind a button.** When anything is listed, the panel that explains how to bring source material in opens from **Bring in something new** beside the heading, and closes again. It says what it says today. With nothing found it is still the page's main content.
  - Replaces in part: AC-HOME-06 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the panel opens on request instead of always showing beside the list).

### Exit Kiln from any page, knowing what stops

The home screen can stop Kiln and the runs it started. Before anything stops, one short page says exactly which runs that is.

- [ ] **AC-EXIT-01 — Exit Kiln is in the header.** The home screen's header carries **Exit Kiln**, and so does the header of a run's pages while a home screen lists the run. Pressing it stops nothing: it opens the exit page, which also offers **Keep Kiln open**.
- [ ] **AC-EXIT-02 — The exit page lists exactly the runs it will stop.** Its heading says how many runs stop. Under it are the runs this home screen started that are working, each by name with what it is in the middle of and for how long. Each is marked with an X that is not a control, so nobody takes the list for a choice of runs. A long list scrolls by itself, so the choices under it stay in view.
- [ ] **AC-EXIT-03 — The page lists nothing that isn't interrupted.** Runs the home screen started that are not working end with it and are not listed, including runs waiting for the person. A run started in its own terminal is not stopped. When one of those is working, one quiet line under the list, set apart from it, names it and says it keeps running.
- [ ] **AC-EXIT-04 — With runs working, there are two ways to exit.** The page offers the choices in the table.

  | Choice | What happens |
  |---|---|
  | Exit after the current step | Each listed run finishes its current step and starts nothing more. Kiln exits once none of the runs it started is working |
  | Exit now | Each listed run is interrupted as Ctrl+C in its terminal would interrupt it, keeping its work so it picks up there next time. Kiln exits at once |

- [ ] **AC-EXIT-05 — While Kiln waits to exit, the home screen says so.** After **Exit after the current step**, the home screen says Kiln is exiting and what it is waiting for, and each run it waits for says on its line that Kiln exits after this. **Keep Kiln open** there cancels the exit, and the runs carry on past their current step.
- [ ] **AC-EXIT-06 — With nothing working, exiting is one press.** The page says nothing is interrupted and offers one **Exit Kiln**.
- [ ] **AC-EXIT-07 — After exiting, the page says how to come back.** It says Kiln has exited, lists each run that was interrupted with where, and gives the command that opens the home screen again. The header says Kiln is not running and offers no Exit Kiln. The terminal's last line says Kiln was exited from the page. Exiting leaves no agent process behind for the runs it stopped, and changes no pull request, branch, worktree or saved record.
- [ ] **AC-EXIT-08 — A run the home screen started has one Exit Kiln.** On the finished page of such a run, the page's own Exit Kiln is not shown; the header's is the only one (EXIT-001). A run started in its own terminal keeps the finished page's Exit Kiln, which stops that run alone.
  - Replaces in part: AC-EXIT-01 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (for a run a home screen started, the header's Exit Kiln takes the place of the finished page's).

### Say why Kiln stopped when Kiln knows

A page that blames the session when the session did its job sends the person looking for a problem that isn't there.

- [ ] **AC-WHY-01 — A stop caused by Kiln's own step is headed by that step.** When a session reported its work finished, everything is committed, and Kiln stopped only because a step Kiln takes itself failed, such as a push of the feature branch that Git refused, the Needs you page's heading names that step, as in "Kiln couldn't push the feature branch", with what Git said under it. The page does not say the session ended before it was done, or that Kiln doesn't try to interpret why. The session's last message still shows, after the reason. What the page says is Kiln's own recorded check fact, never an inferred cause (AC-STOP-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` is unaffected).
  - Replaces in part: AC-STAGE-04 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the heading of a stage's Needs you page when its session finished and only a step of Kiln's failed; the controls are unchanged).
- [ ] **AC-WHY-02 — The reason is in view before the session's last message.** On the Needs you page, the failing rows under **Why Kiln stopped** show without scrolling past the session's last message: beside it in a wide window, and above it in a narrow one.
  - Replaces in part: AC-STOPCHECK-01 in `docs/changes/kiln-checks-at-a-stop/kiln-checks-at-a-stop-prd.md` (where the failing rows show in a narrow window; what they say is unchanged).

### Take the spending card off a run's pages

A run's pages say how each account is billed in that account's card. A second card repeating every stage for every agent told the person nothing more, so it goes.

- [ ] **AC-BILL-01 — The spending card is gone.** A run's pages no longer show the card headed "Spending for this execution" or its **Recheck spending** button. The rules for what may start are unchanged.
  - Replaces in part: AC-ROUTE-05, AC-SPEND-02 and AC-SPEND-03 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (where the choices, the warning and the acceptance are shown; what they require is unchanged).
- [ ] **AC-BILL-02 — Separate charges are warned about in the card of the account that pays (BILL-001).** When the run's plan can use a route billed separately from a subscription, such as an API or cloud account, the card of the account that would be charged shows the warning: that charges are separate, who bills them, what triggers them and the limit if known. It names the activities that would use the route, and carries the tick that allows the route for this run. Once ticked, it says the route is accepted for this run.
- [ ] **AC-BILL-03 — A run on subscriptions shows no spending wording.** When every activity in the plan runs on a subscription, no page of the run shows a separate-charges warning, a tick or a spending list. Each account card says how that account is billed, as today.
- [ ] **AC-BILL-04 — Cursor CLI has an account card like the others.** It names the signed-in account and plan, says how the account is billed, and shows the usage reading with the time it was read, telling a reading Kiln couldn't get apart from 0%.
- [ ] **AC-BILL-05 — Each activity's choices are on its own row.** Before Start, an activity's row in the plan shows its first choice and its fallbacks in order, and says of each fallback whether it is an alternative or will be skipped and why. Each activity says this once, on its row, and no card repeats it for each account.
- [ ] **AC-BILL-06 — A route Kiln can't use says why in its account's card.** When Kiln can't identify a route's charges, or is still checking them, the card of that route's account says so.

### Explain it where people install Kiln

- [ ] **AC-GUIDE-01 — The public guide describes the home screen as built.** The README describes the groups, opening a run in the same tab with All work to return, Set aside, and Exit Kiln from the header. It no longer mentions **Review and continue** or the spending card.

## Out of Scope

- Showing a run's output, sessions or cost on the home screen. They stay on the run's own pages; the home screen shows only what is needed to decide whether to open a run.
- Setting aside source material under Ready to start or Not ready yet (SET-001).
- Choosing which runs to stop on the exit page. It stops every run the home screen started, or none.
- Stopping a run that was started in its own terminal from the home screen.
- Any change to a run's own pages beyond the header, the All work link, the billing cards, the choices on each plan row (AC-BILL-05), the finished page's Exit Kiln (AC-EXIT-08), and the Needs you page's heading and where its reason shows (AC-WHY-01, AC-WHY-02).
- Changing when Kiln pushes, or what it does when a push is refused. Kiln still stops at Needs you (AC-STAGE-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md`); only what the page says changes.
- Terminal commands for Set aside, Fetch and exiting after the current step (SCOPE-001). Ctrl+C in the home screen's terminal still stops it and the runs it started.
- Changing what the billing rules allow or when Start is held. Only where the warning and the choices are shown changes.
- Waiting for the test audit of Kiln Cursor CLI and Ordered Fallbacks to finish before the billing cards change. That audit holds tests on the spending card's wording and was still running on 2026-12-02. It goes to the technical design's Delivery section, "Before the build".
- Changes to the Enso Method. Set aside is remembered by Kiln on the person's machine, and nothing here writes into a repository.
