# Technical Design: Kiln Home Status and Navigation

**PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md) · **Decisions:** [assumptions](kiln-home-status-and-navigation-assumptions.md) · **Design references:** [the prototype](mockups/kiln-home-status-and-navigation-prototype.html) and [the billing cards](mockups/kiln-home-status-and-navigation-billing-cards.html)

## Overview

The home screen stays a Kiln process with no engine, and every run stays a Kiln of its own at its own address. Six things carry the design:

- **One placing function.** The scan gathers facts for each piece of work and one function places it by the PRD's table, first row that fits. The page and `kiln home list` both read its result (§The Home List).
- **The home tells each run about itself.** Run pages and the home page are served from different addresses, so a run's page can't read the home's list. The home sends each live run it lists a small message, and the run's snapshot carries it to its pages (§One Tab).
- **A run writes its own line.** What a working run is doing is said by the run, with the function its own page uses, and read by the home through the status answer it already asks for (§The Home List, What a line says).
- **Exit after the current step is a hold, not a pause.** A run started by the home launches nothing more while that home waits to exit. A run started with `kiln run` sets the same hold on itself when it is exited from its own page. The hold is kept in memory, and lifts when Keep Kiln open is pressed or, for a home's hold, when that home is gone (§Exit Kiln).
- **Set aside is one file on the computer.** It is keyed by repository and line, so every home screen that lists the work agrees (§Set Aside).
- **Kiln records which of its own steps failed.** The Needs you heading, the home line and `kiln status` read that record and never work it out from a check's name (§Why Kiln Stopped).

No new service, repository, database or dependency. Nothing here writes into a repository or changes an Enso Method skill.

## Existing Code

Superseded in part by: `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-technical-design.md`, §Ctrl+C (Ctrl+C in the home's terminal asks first while it would interrupt a run).

**Posture: Preserve.** Kiln is released. A run opened with `kiln run` behaves as today apart from what the PRD's Out of Scope allows on its pages.

- **Reused:** the home process, its port, lock, token and event stream; the per-repository scan and its Git reads cached by commit; the fingerprint that triggers a rescan; `POST /api/home/open` and the child `kiln run` it starts; the authenticated probe of each run's status; the instance lock's process-liveness check; the run's control state (`controlRunState()`), the early-review rule (`reviewDue`) and the folder check `kiln status` runs (`checkFoldersSync`); the run's ordinary stop path; the Pause now hold saved in the record and the run header's reading of it (`headerState`); the stop record and its check rows; the billing readings, the acceptance of a separately billed route and `POST /api/billing/approval`; the command contracts file that drives parsing and help; the state root's owner-only atomic writes.
- **Kept, and not visible from the code alone:**
  - A record that was never started places nothing. The files place the work, so opening a line creates a record and moves nothing (AC-GROUP-05).
  - A build phase's Pushed row reads a push the session made. Only after a requirements session does Kiln push, so the same row name means two different things.
  - Ctrl+C in the home's terminal still stops the home and every run it started, each as its own Ctrl+C would.
  - A run started with `kiln run` is never stopped, held or exited by a home screen.
  - The rules for what may start, and when Start is held for billing, don't change. Only where they are shown changes.

## Architecture

### Workload Type and Starting Point

The existing local TypeScript application: the home process, each run's engine and loopback server, the Svelte view and the `kiln` command line. Patterns come from this repository.

### Storage

One new computer-wide file in the state root, beside Model defaults and the requirements plan: the set-aside list (§Data Models). The stop record gains one optional field. Everything else new is held in memory by the home process or a run and is rebuilt when it starts.

### Dependencies

Git, in each listed repository: the reads the scan makes today, plus a fetch of `origin`. Each run's control API. No agent is launched by anything in this design.

## Design Decisions

Superseded in part by: `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-technical-design.md`, §Choosing the Branch ("When work counts as merged": a delivery whose merge Kiln confirmed counts by any merge method, so its leftover branch doesn't take the work out of Finished when the shared branch later edits a phase document; commits made on a finished run's branch after its merge count only when they add or change a phase document).

| Decision | Choice | Rationale |
|---|---|---|
| How a run's pages learn the home's address, counts and exit state | The home sends them to each live run it lists, over that run's control API, with the run's own token. The run puts them in its snapshot | The home's page and a run's page have different origins, and every Kiln server answers only its own origin with its own token. The home already calls each live run every five seconds, and a run then needs no way to find home screens |
| How a line opens in the same tab (AC-NAV-01) | The page asks `POST /api/home/open` as today and then sends its own tab to the address it gets back. A run's pages are served only by that run's Kiln | The PRD keeps each run a Kiln of its own, and a run started with `kiln run` must show the same page in either tab (AC-NAV-05). The browser's Back button returns to the list with nothing built for it |
| Which home screen a run's pages lead to | The one that started the run. For a run started with `kiln run`, the first live home screen that told it about itself, until that one is gone | Two home screens can list one repository. The run needs one answer that doesn't flip between them |
| What a working line says (AC-GROUP-03) | The run says it. One function in Kiln's own code outside the view takes a snapshot and returns the words of the run header's pill for a connected run, with no clock times and no relative times. The run header calls it for a connected run. The status answer sets `line.doing.text` from it, and `line.doing.since` from a time the run saved (§What a line says), from the snapshot the status projection already builds, and only while `line.working` is true. For a snapshot whose feature state is not started, which a working run has only while it sets up after Start, the function returns the words the Start note shows during setup: "Setting up the worktree…", or "Setting up the worktrees…" for a run with several repositories. What the pill's words are built from moves out of the view with the function, so the status answer and the page use one copy: the activity's name (`phaseName`), and the words the header's pill shows in place of the state's label for a continuation being prepared and for a finished run's plan check. The audit loop's position (`positionText`) is already outside the view | The criterion asks for the words the run's own page uses. A second wording in the home scan would drift from it. That code never imports from the view, and the view already imports from it, so that is the one place both can share. While a run sets up, its page shows the Not started header, so the pill's words don't apply and the Start note is where the page says what it is doing. The header keeps its own "Last known" wording for a page that has lost its connection, and adds the facts and totals, which read the clock. The line's time is since the latest run began, not the run page's Started clock, which is the conversation's first run and can be days old, nor its running total across runs; it is never larger than that total and equals it for an activity that ran once |
| What comes next on a live run (AC-TRACK-03) | A live run names it in its status answer (`line.next`), in the requirements stages and the build alike; for a line with no live run, the home takes the next stage from the record, or during the build names the first leaf phase not closed (§What a line says) | The criterion asks for what comes next on every line outside Finished, a live run's included. While a stage runs, that is Kiln's review when the stage makes it due, or the plan's next row; after the last phase it is an audit, the pull request or the merge. The record names the next stage only once a stage's report lands, so it can't say what follows a running stage. Whether a review falls due, which audits a run expects and what follows the pull request are the engine's routing; a copy of it in the home would drift from it, so only the run says it. With no live run and every leaf phase closed, nothing Kiln reads without the run says which comes next: the run chooses between an audit and the pull request when it gets there, from whether the work changed since the last audit. So that sentence takes AC-TRACK-03's form for a stage Kiln can't tell: every phase is built and Kiln continues from there |
| How "Exit after the current step" holds a run (AC-EXIT-04, AC-EXIT-05) | A hold in the run's memory, set by the home's message, checked at each boundary where the run decides to start a new activity, before its launch checks, lifted when the home says so or its process is gone | A requested pause is refused during a usage-limit wait and for the preflight, pull request, merge and push sessions, which the PRD counts as steps. A saved pause would also outlive a home that died, and Keep Kiln open has to leave each run exactly as it was |
| How the home stops a run it started | A request on the run's control API that runs the stop path a signal runs, recorded as Ctrl+C's interruption. A run that doesn't answer in five seconds is signalled as today | On Windows a signal sent to another process ends it with no handler run, so nothing would record the interruption or end the session's processes (AC-EXIT-04) |
| How a run started with `kiln run` exits from its own header (AC-EXIT-08, EXIT-001) | The run's existing `exit` control gains a mode, and the run serves its own exit page. After the current step sets the exit hold on the run itself, and the run exits once it is no longer working, whether it stopped at that hold or its step ended at a stop. Now runs the stop path a signal runs, recorded as Ctrl+C's interruption | The hold, the recorded interruption and the exit page are all built for the home screen, so one run exiting itself needs no second mechanism. The page has to come from the run's own server, because no home screen may be running. Today's control is offered only on a finished run with no session running, which is the rule the owner's answer replaces |
| What an exit request carries (AC-EXIT-02) | A token made from the runs the caller was shown as stopping. The home refuses a request whose token no longer matches, and answers with the current list | A run can start working between the list being shown and the button being pressed. This is the guard `--only-if-status-matches` gives every control that changes a run |
| Where set aside is kept (AC-ASIDE-03) | One file in the state root, keyed by the repository's main checkout and the line's start path | It has to hold on every home screen on the computer that lists the work, whichever folder that screen was opened from, and nothing may be written into a repository |
| When set aside ends by itself (AC-ASIDE-04) | Whoever builds the list removes the entry of any line placed under Working now or Finished, or whose run worked since the entry was written (§Set Aside). A line that waits for the person keeps its entry, since a Needs you line can be set aside | The criterion says the line is no longer set aside, so it must not fold away again when it next goes quiet |
| What the fetch asks Git for (AC-FETCH-03, AC-BRANCH-01) | Every branch on origin into `refs/remotes/origin/*`, named explicitly with no refmap: no tags, no submodules, no credential prompt, a time limit, and remote-tracking branches origin no longer has are removed, except refs the person's own fetch configuration writes into `origin/*` from something other than the branch of the same name, which negative refspecs exclude | AC-BRANCH-01 reads every branch on origin, which a configured refspec may narrow, and a configured refspec may map other refs into `origin/*` or the branches elsewhere. Tags are local refs, and the criterion allows no local change. Without the removal, a branch deleted on origin after a squash merge keeps a "Not merged" line once the shared branch changes one of its phase documents again. A configured refspec would also create `origin/HEAD` on some Git versions and not others. Pruning with only the all-branches refspec would delete refs a configured refspec maps into `origin/*`, such as pull-request refs, on every home fetch, and the person's next fetch would bring them back |
| When work counts as merged (AC-DONE-02) | Either copy of the shared branch, local or origin's as fetched, holds the PRD directory with every leaf phase closed, or with no phase document and the PRD closed (§Placing), and no branch carries phase work the shared branch lacks. A branch carries phase work when it has commits of its own that add or change a phase document in the directory, and that document is missing from both shared copies or differs from both. While the work counts as merged, the line reads the shared copy that showed it | The phase documents and Git decide, whatever Kiln's record says. Origin's copy counts because a merge on GitHub reaches it first. Later work adds `Superseded in part by:` lines and amendments to an earlier PRD and design, never to its phase documents, so its branch leaves the earlier PRD under Finished. A branch left behind by a squash merge has phase documents the shared branch matches, and a branch cut before the merge has no commits of its own there. If the shared branch later edits a phase document such a leftover branch also changed, the work leaves Finished until the leftover branch is deleted |
| The date on a Finished line (AC-DONE-01) | The committer date of the newest commit on the shared branch's first-parent line that changes a phase document in the PRD directory. With no phase document, the newest such commit that adds or removes a line of the PRD starting `**Closed:**` | That is the merge commit for a merged pull request and the squashed commit for a squash merge, read with one Git log. Later work adds `Superseded in part by:` lines to an earlier PRD and design, never to its phase documents, so those edits don't move the date |
| Which milestones the steps read (AC-TRACK-02) | Every milestone named in the reports of the requirements stages Kiln accepted, whatever state its run is in. With no record, or none accepted, the documents alone | A milestone counts once a Kiln session has found it reached, and the record is where a session's report is kept |
| How Kiln knows its own step failed (AC-WHY-01) | The stop record names the step when Kiln writes the stop | A build phase's failed Pushed row has the same name and is not Kiln's step. Reading the name would be a guess, which Kiln never makes about a stop |
| Where the billing cards are put together (AC-BILL-02, AC-BILL-06) | In the snapshot, one card per account, grouping the readings Kiln already takes for each choice | The page and `kiln status` must say the same thing, and one account can be reached by several activities' choices |
| What an account's card says about a route Kiln can't use (AC-BILL-06, BILL-002) | Only a reason about the account. A reason about one model shows on the rows of the activities that chose it, and on no card. The reading says which kind its reason is, where the reason is written | The owner found a card naming a model and a phase out of place. Each activity's row already says why a choice is skipped (AC-BILL-05), and a copy in each account's card is what the spending card did. Working the kind out from the reason's words would be a guess |
| Where the home commands run (AC-CLI-02) | When a home screen is running for the folder, the command asks it. Otherwise the command builds the list, or does the work, itself with the same functions | Only a running home screen knows which runs it started and whether it is waiting to exit. The list, Set aside, Put back and Fetch must work with none running |

Superseded in part by: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §Finding the build's landing commit (the date on a Finished line is the commit that brought its build, or its final cancellation, to the shared branch).

## The Home List

Superseded in part by: `docs/changes/kiln-run-it-again/kiln-run-it-again-technical-design.md`, §Command line (a run whose only session Kiln can't check leaves **Working now**, reads **Checking session**, and can't be set aside until the check settles).

### Placing (AC-GROUP-01, AC-GROUP-05, AC-DONE-02)

The scan reads what it reads today and hands one set of facts for each piece of work to a placing function with no Git or network access of its own. The function returns the group. It applies the rows of AC-GROUP-01's table in order, from these facts:

| Fact | Read from |
|---|---|
| The run's Kiln is live and its state can't be read | The status probe, as today, except for a run this home is starting (below) |
| Every phase built | Every leaf phase document closed, in the copy the line reads. A PRD directory with no phase document counts when the PRD file in that copy has a `**Closed:**` line before its first `##` heading, read as a phase document's is: the Enso Method writes it when one session builds the whole PRD |
| Merged | §Design Decisions, "When work counts as merged" |
| The run is working | `line.working` in the run's status answer (§Interfaces, What working means) |
| Stopped at Needs you | A live run's state; for a run that isn't running, a stop in its record. A stop a Pause now hold ends at doesn't count (below). Nor does a record's stop once every phase is built and merged from a feature branch other than the shared branch, unless it is a plan-push stop, which comes after the merge: such a line is Finished. A run built on the shared branch itself counts as merged as soon as its last phase closes, before its audits, so its stops always count |
| A review is ready | The record's requirements phase is the early or final review |
| Only the merge is left (LIST-002) | Every phase built, not merged, and either no started record or a record whose run is complete |
| The run's folder is missing | A live run's state is `folder_missing`. For a run that isn't running, the folder check `kiln status` already runs fails: a set-up repository's saved folder is missing or holds something other than the run's worktree |
| A round is part-way through | The refinement and feedback files the scan checks today |
| Set aside | The set-aside file |

The folder check covers only a run that has started, finished setting up and not completed. A record with `completedAt` set is never Folder missing, even while a merge or push after delivery is open. A finished, unmerged line whose worktree was removed is therefore Ready to merge. Merging needs only the branch and the pull request, as AC-DONE-02 requires ("whether or not the folder Kiln set it up in still exists"). If a merge session Kiln started finds its worktree gone, the merge activity checks its own folder and stops at Needs you with a check row naming that folder. The line then carries AC-GROUP-02's Needs you row.

**A PRD the local shared branch doesn't hold yet** is placed by the table like any other. One that only origin's copy of the shared branch holds is read from that copy, so it is Finished when that copy shows it merged, and otherwise Idle unless set aside. In a repository where Kiln can't tell the shared branch, because the remote-tracking refs have neither `develop` nor an `origin/HEAD` naming a branch origin still has, merged can't be judged. An `origin/HEAD` left naming a branch the fetch pruned, after origin renamed its default branch, counts as none. A PRD there with no started run skips the Finished row and the only-the-merge-is-left row, and is Idle unless set aside. A started run reads its record's base, as always.

**A run this home is starting** keeps the placing its record and files give until its controller answers (AC-GROUP-05). `kiln run` takes its instance lock well before it serves its control API, so in between the probe finds it live and unreadable; read that way, opening a Needs you line would move it to Idle. Such a run is one the home spawned whose view hasn't answered yet; one that never answers within the home's minute for opening it stops counting as starting, and its line then says Kiln can't read its state. On the exit page it counts as a run whose state can't be read (§The exit page). **A live run that is slow to answer** keeps its line where its last answer placed it: when a probe gets no readable answer from the run's Kiln at the same address within 30 seconds of that run's last readable answer, the line is placed by that answer, so a busy run's line doesn't move between its group and Idle on every probe. Only the placing of lines, and what follows from it (Set aside, the quiet line of runs that keep running), holds an answer this way; such a line can be set aside during those seconds, and is taken back out if its run shows working. The runs Exit Kiln and Ctrl+C would stop, the title's count and `kiln status` go by each probe's own answer, so a run that may be working is never passed over as quiet.

**A run paused by Pause now** is never placed under Needs you. A Pause now hold is a takeover hold of any kind except delivery recovery, read as the run's own header reads it. From Pause now until the release the run is working and its line carries the header's words, "Pausing {activity}", even after Claude's process has exited and the stop is recorded. Once the hold has released, the line is Idle with the state `paused`, worded as the header words it, "Paused in {activity}", until the activity runs again or advances. A live run gives both facts in its status `line` (§Interfaces), from the same reading its header uses. For a run that isn't running they come from the hold saved in its record: a released hold is `paused`, and nothing else in the record is, not even a Pause after it had reached; one not yet released is `not_running`. Only a running Kiln finishes the pause, when `kiln run` starts again, and the release can wait on a process Claude started or a terminal holding the conversation, so the record alone can't say the run is paused. A delivery-recovery hold, for an uncertain message, stays a Needs you stop.

Superseded in part by: `docs/changes/kiln-run-it-again/kiln-run-it-again-technical-design.md`, §Showing Working Only While It Is (once the pausing session's process has ended, the run leaves Working now for Idle with no running clock, while keeping its "Pausing {activity}" words until the hold is released).

The list is `needsYou`, `workingNow`, `idle`, `ready`, `notReady`, `finished`, `setAside`, in that order. Within a group, lines are ordered by when their documents last changed, latest first (§What a line says), except Finished (AC-DONE-01). The folded group of PRDs with nothing showing live work goes (AC-GROUP-01).

Superseded in part by: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §Phase membership and audit decisions (only the merge is left once no whole-PRD audit is left to run either; for work built by hand that is read from the repository).

### Steps (AC-TRACK-01, AC-TRACK-02, TRACK-001)

Every line carries the five steps, each `done`, `current` or `empty`. A step is done when its own row holds or any later step is done, so the track never runs backwards.

| Step | Done when |
|---|---|
| Source | The line is a PRD or a run, or source material whose facts place it under Ready to start, including such material listed under Set aside |
| PRD | The record says `prd_refined`, its phase is not the early review, and the early-review rule finds no early review due, given the record's milestones and requirements state and whether the directory holds a technical design; or the directory holds a technical design; or the PRD is closed |
| Design | The record says `design_ready`; or the directory holds a phase document; or the PRD is closed (§Placing) |
| Plan | The record's requirements phase is `closed`, which Start the build at the final review sets; or a leaf phase is closed; or the PRD is closed; or the record shows a phase started |
| Build | The line is under Finished |

The milestones the record says are those named in the report of any requirements stage Kiln accepted (a stage with `pushedSha`), however the stage ended, by a session or by hand. Stages are never removed from the record, so a milestone once reported stays reported, even after a stage finished by hand leaves the standing unknown. With no accepted stage, the record names no milestone and the steps follow the documents alone. These are also the milestones the PRD row gives the early-review rule.

The first step not done is `current`. A review's step stays current from the moment the review is due until the person leaves it. That covers the review being made, waiting, and being refreshed after feedback or Resume. The early review is left with Continue, with feedback sent without Stop here again, or when Kiln makes it without stopping because the wait is off. The final review is left only by Start the build. A step the documents can't show done, with no record saying so, stays current.

While the current step is Build, the line carries how many leaf phase documents are closed out of how many there are, in the copy §Placing reads for the line. This is the reading behind "Every phase built", so the two numbers are equal exactly when that fact holds. A closed PRD with no phase document counts as one closed of one; its sentence says it was built whole, not split into phases, in place of the count. Otherwise there is always at least one phase document, because Build is current only once Plan is done, and each other way Plan is done needs one: Start the build is refused with none, and a phase started or closed is one. Split parents are not counted. Completion phases the delivery audit adds are leaves. Kiln's record is not consulted: a phase Kiln closed under a waiver has no `**Closed:**` line and is not counted until its document is closed (AC-DONE-02).

A current step is drawn part-filled at one fixed share, the same for every step, because nothing Kiln reads says how far the work is inside a step; its size is a build choice. Build is the exception: it is filled by its share of closed leaf phases, never less than that fixed share, and with every phase closed it is drawn full but stays current until the line moves to Finished.

### What a line says (AC-TRACK-03, AC-TRACK-04, AC-GROUP-02 to 04)

- **The sentence.** With a record that has a requirements side: the last stage finished, in the title its session reported, then "Next:" and what comes next. A live run gives what comes next as `line.next`, in the requirements stages and the build alike: the first row its page lists after the activity it is on that isn't done, or, while the run is paused, the row its Paused page names next. So while a stage runs it is the review Kiln will stop at when that stage makes the review due, otherwise the plan's next row. The same function and snapshot that set `line.doing` set it, so the working words name the activity under way and the sentence names the one after, and the two never repeat each other. A run with no plan read lists nothing between the running stage and the build, so it gives no `line.next`, and the sentence says Kiln continues from there. A line with no live run has no `line.next`, and takes the next stage from the record, as today's line does. During the build: phases built out of how many, the Build step's count (§Steps), then "Next:" and what comes next, which a live run gives as `line.next` by the rule above, named as the run page names a row: "phase 4", "preflight", "delivery audit", "test audit", "the pull request", "merge". For a line with no live run, the home names the first leaf phase document in plan order that isn't closed, read from the copy the count reads. With every leaf closed, the sentence says every phase is built and that Kiln continues from there. The home holds no list of the steps after the build: which audits run, and what follows the pull request, is the run's routing, read only from the run. With no record: the documents that exist, in today's words, and that Kiln continues from there. Who started the work: AC-TRACK-04. How a row's title is cased after "Next:", and the opening words when no stage has finished yet, are build choices.
- **What the work is** (AC-TRACK-05). The first paragraph under the PRD's `## Summary` heading, read from the same copy as the title, outside code fences, up to the next blank line or heading. It is reduced to plain text: a link keeps its text, and emphasis and code marks are dropped. Lines with no PRD carry none. The page clamps it to two lines with CSS and offers More only when the clamp hides text, measured in the browser, since only the browser knows the width; Less returns to the clamp. Which lines are open is the page's own state and resets when the page reloads.
- **A line the shared branch can't place yet.** A PRD that only origin's copy of the shared branch holds ends its sentence with the step `kiln run` needs, "Bring your local {shared} up to date to open it.", in place of what comes next. In a repository where Kiln can't tell the shared branch (§Placing), a PRD with no started run says "Kiln can't tell this repository's shared branch. Run git remote set-head origin --auto." in place of what comes next. Open stays on both lines. Pressed, it shows whatever `kiln run` says.
- **A Needs you line** carries the state and sentence of AC-GROUP-02's first row that fits. After a stop, the sentence names the activity that stopped. It adds Kiln's own step when the stop record names one (§Why Kiln Stopped), and otherwise the names of the checks that failed. Whichever row fits, its sentence is AC-TRACK-03's for the line: the row says what is needed, which is what comes next, so the line has no "Next:" and the home reads no `line.next` for it, since a stopped run's next row in its plan is not what happens next. During the build, the sentence also gives the Build step's count (§Steps), as in "Build stopped in phase 2, with 1 of 3 phases built. Kiln could not confirm the phase was done." Its exact words are a build choice.
- **A working line** carries the run's own words and since when, both from the run's status answer (§Interfaces). Waiting for a usage limit, it carries the limit's name and reset time from the same answer. `line.doing.since` is a time the run saved, never the time of the answer. While the run sets up after Start, it is the run's saved start time (`startedAt`); until Start has saved it, the line carries no `since`. While an activity runs, it is the start of that activity's latest session run: the run that a launch, a Resume, a restart or the end of a usage-limit wait began. While Kiln checks and pushes after that run ends, `since` keeps that run's start. While the run waits for a usage limit, `since` is when the wait began. While a Pause now hold waits for its release after the session's process has ended, it is still the start of the paused activity's latest session run, read from the record. While the run prepares the work of a continuation it accepted, the line carries its page's words, "Preparing additional work", and `since` is when this Kiln began that preparation. It is never an earlier run's start, so a phase resumed after a long stop does not show the days it sat stopped. The home turns it into "42 min on this phase". `line` carries no relative time, so it changes only when the run's words, what comes next, its working state or its hold change. The fingerprint hashes each live run's `line` and `follows_home` along with its state, so new words, or a run losing the home it followed, rebuild the list even when the state hasn't changed, and the clock alone never does. The moving mark is the one the run pages use. On the home screen it stops under the browser's reduced-motion setting and while the run waits.
- **An Idle line**: AC-GROUP-04. Paused is in its header's words: "Paused in {activity}" once a Pause now hold has released (§Placing), and "Paused" at a restart review or a reached Pause after {activity}.
- **When its documents last changed** is the date of the newest commit that changes the PRD's directory on the branch the line reads (§Branches): for a run, the run's branch. Changes not committed don't count. A line whose branch has no commit changing the directory yet, such as a started run whose setup hasn't made its branch, shows no date.
- **A held line.** A run that the waiting home started, has finished its current step and holds (§Exit Kiln, Exit after the current step) is not working. It is listed under Idle with the state `held`, worded "Step finished · ends when the home screen exits", and shows how long ago its documents last changed, as any Idle line does. It carries no time of its own: the hold lasts only while the home waits for its other runs, and the status `line` gives `held` and no time for it. Only a run that is underway and would start its next activity holds this way. A run that is paused, or open with Start not yet pressed, keeps that state, and only its Start control carries the hold reason. It is placed by `line.working` (§Interfaces, What working means), never by the run's feature state, which still reads `implementing` while it holds. Keep Kiln open returns it to Working now as it starts its next step.
- **The button** is **Open** on any line with a PRD or a run and **Review and start** on source material under Ready to start. Finished lines have none, and Set aside lines have only **Put back**.

Superseded in part by: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §The home list contract (each unfinished line leads with its `nextStep` in place of the sentence; a working line names the step it is on and what follows from the status `line`'s `current` and `following`).

### Branches (AC-BRANCH-01, AC-BRANCH-02)

Superseded in part by: `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-technical-design.md`, §Choosing the Branch (a finished run's line reads the shared branch, not a branch that changed no phase document).

Each line outside Finished names the branch of the copy it reads: the run's branch; otherwise the newest branch carrying phase work (§Design Decisions, "When work counts as merged"); otherwise the newest unmerged branch that holds the documents by the scan's rule, commits of its own that change the directory and a copy neither shared copy has; otherwise the shared branch. So a branch that changed only the PRD, design or assumptions, such as a `prd/` branch during the requirements stages, is still the line's branch. In a repository where Kiln can't tell the shared branch (§Placing), a line with no started run reads, and names, the first branch found holding its directory, and carries no `not_merged`. Its marks:

- `not_merged`: the copy is on a branch that holds documents the shared branch lacks.
- `origin_only`: the copy read exists only as origin's branch, or only origin's copy of the shared branch holds it.
- `not_committed`: Not committed (AC-BRANCH-02).

The list's `scope` and `fetch` fields give the top line what it says.

## Fetching Origin (AC-FETCH-01 to 04)

The home process fetches each repository's `origin` when it starts, when the page asks, and when the page becomes visible again. The page asks on its first load, on the Fetch link, and each time its tab is shown. A request made while a fetch runs joins that fetch. Repositories are fetched four at a time, each under a 60-second limit. A repository with no `origin` is skipped and is not a failure.

The list is never held for a fetch. It is built from what is on the computer, and the refs a fetch changes change the fingerprint, which triggers the rescan that exists today. When a fetch finishes, the home reads the fingerprint at once and rebuilds the list before it shows the fetch as finished, so the top line never says origin was fetched over a list missing what the fetch found. `fetch` in the list says `fetching` or `idle`, when the last fetch of every repository finished, and which repositories' origins couldn't be reached. A repository that couldn't be reached: AC-FETCH-04.

The fetch changes remote-tracking refs and nothing else (§Design Decisions). It names its refspec, `+refs/heads/*:refs/remotes/origin/*`, with an empty refmap, so every branch on origin is read even in a clone narrowed to one branch, and the fetch itself writes nothing the person's own fetch configuration maps elsewhere. It prunes remote-tracking branches origin no longer has. Each entry of the person's `remote.origin.fetch` that writes into `refs/remotes/origin/` from anything other than the same-named branch, such as pull-request refs, adds a negative refspec for the branch name its destination stands for (`+refs/pull/*/head:refs/remotes/origin/pr/*` adds `^refs/heads/pr/*`), so the fetch neither prunes nor writes those refs. Git applies negative refspecs to pruning from 2.29, Kiln's minimum. A real branch on origin under such a name, `pr/<x>` here, is then neither read nor pruned; that is accepted, since the person's own fetch already writes other refs to the same place. An entry whose destination is the whole of `refs/remotes/origin/*` adds no negative refspec, so it can never exclude every branch, and nothing reports it. It never creates or moves `origin/HEAD`, so a repository where Kiln can't tell the shared branch stays that way until the person runs the command its line gives (§Placing). It runs through the same Git runner as Kiln's other Git calls, which turns off credential prompts. It also passes `remote.origin.followRemoteHEAD=never`, so a Git that follows origin's HEAD on fetch doesn't create `origin/HEAD` either, and `--no-write-fetch-head`, so the person's `FETCH_HEAD` is left alone.

## Set Aside (AC-ASIDE-01 to 04)

A line can be set aside when AC-ASIDE-01 allows. Set aside writes the line's repository and start path to the set-aside file, and Put back removes it. Undo on the page is Put back for the line just set aside.

The placing function reads the file as one of its facts. A set-aside line that is working or finished is placed by those rows; one that waits for the person is placed under Set aside, since the Needs you row applies only to a line that isn't set aside, and keeps the sentence AC-GROUP-02 gives it, so the folded line still says what it waits for. A line whose run worked since its entry was written, such as a run started with `kiln run` while no home screen was open, is not set aside either, wherever it is placed: the scan compares the entry's time with the run's latest work, the latest of its start, setup, completion, each activity's latest session run's start, stops, waits and finishes, and its requirements stages' starts. A run's end is not work, since opening a run without Start can record one. Whoever built the list then removes those lines' entries (§Design Decisions). Nothing else removes an entry: a scan whose Git read fails lists fewer lines without saying so, and an entry kept for a line the scan didn't find costs a few bytes, while dropping it would bring the line back unasked.

The file's modification time joins the fingerprint, so a change made by another home screen or by a command shows within five seconds. A file written by a newer Kiln is not read: the list shows every line in its other group, and Set aside and Put back are unavailable with that reason.

## One Tab (AC-NAV-01 to 06)

**Opening.** The page posts `POST /api/home/open`, which still makes sure the run's Kiln is running and answers with its address. The page then goes to that address in its own tab (AC-NAV-01).

**What the home tells a run.** After every list it builds, and at once when its exit state changes, the home sends each live run it lists a message, including a run the list places without asking it, such as one opened from source material and not yet started: its own address and name, its process identity, the two counts and whether it is open or waiting to exit. A run keeps the message until that home is gone (below). The run's snapshot then carries `home`, and every page of the run shows:

- **All work**, a link to the home's address.
- **The counts**, as in "2 need you · 2 working", linking to the same place (AC-NAV-03).
- **Exit Kiln**, linking to the home's exit page on a run that home started.

A run no live home started shows Exit Kiln too, with or without `home`: it links to the run's own exit page (§Exit Kiln, A run's own Exit Kiln). When the home is gone, the next snapshot has no `home`: All work and the counts go, and Exit Kiln links to the run's own exit page. A run is "started by" a home when that home process started it. The home passes its process identity, its pid and its start time as the lock's liveness check reads them, to the child in the child's environment, and the child counts a message as its home's only when the message names that same identity. That needs no liveness check, because only a live home can send a message. It is not saved.

**Noticing the home is gone.** The home starts each run with its standard input as a pipe. The home holds the write end for its whole life and never writes to it or closes it. A run whose environment names a home identity reads its standard input only to watch for the end of that stream. The operating system closes the pipe when the home process ends, however it ends, including a forced kill. The run's standard input then ends, or errors, and the run treats its home as gone: it drops `home`, lifts any exit hold, makes its own `exit` control available again and publishes a new snapshot. For a run its home started, nothing polls. A run with no home identity in its environment, such as one started with `kiln run`, ignores standard input. That standard input ends on a forced kill of the home is proved on macOS and Linux by a test that kills the home outright. On Windows the build only builds and packs Kiln, so it can't be proved there: on Windows a run its home started also runs the five-second check below, alongside the pipe.

A run that follows a home it has no pipe from checks that home every five seconds, for as long as it follows one. This covers a run started with `kiln run`, and a run whose starting home has ended and which has since followed another. The check is the one the instance lock's holder gets: signal 0 to the home's pid, which starts no process. When the pid is gone the run drops `home` and publishes a new snapshot, so All work and the counts go. Such a run is never held, so it has no hold to lift. A run that follows no home checks nothing. A pid reused within the five seconds would keep the link up, and the instance lock accepts that same risk. The status answer says whether the run follows a home, and the fingerprint hashes that. So when the home a run followed is gone, any other home that lists the run rebuilds within five seconds and tells the run about itself, and the run follows that home.

A home reopened for the same scope reuses the state directory and token but is a different process, so a run the earlier home started, still running after that home died, is started by no live home: its header's Exit Kiln leads to its own exit page, it keeps its own `exit` control, and it is neither held nor stopped by the new home, exactly as a run started with `kiln run`.

**The home's own header** shows the same counts from its list (AC-NAV-03), and Exit Kiln.

**Bringing source material in** (AC-NAV-06) is view state.

Nothing here pauses or stops a run. Moving between pages is ordinary navigation, and no run depends on a page being open (AC-NAV-04).

## Exit Kiln (AC-EXIT-01 to 08)

### The exit page

A client route of the home's view, at `/home/exit`. It reads the list. The runs it names as stopping are the runs this home started that are under Working now, each with its run's words and since when, and those it started whose state can't be read, each marked that Kiln can't read its state. A run it is still starting (§Placing) counts as one whose state can't be read. An unreadable run counts as working for the choice of mode: with one present the page offers the two choices, and `nothing_working` is refused. The lines under Working now that it didn't start make the one quiet line; a run started in its own terminal whose state can't be read is stopped by neither choice and is not named there. The header's working count still counts only Working now lines, so it can read fewer runs than the page stops. The list also carries the exit token for exactly that set of stopping runs (§Design Decisions).

### Exit after the current step

1. The home's exit state becomes `waiting` and it sends the message to every run it started, waiting up to five seconds for each answer.
2. Each such run **holds**: it starts no new activity, whichever kind is next. The current step is the activity the run is on, with its usage-limit wait and resume, its relaunch on a fallback, and Kiln's own checks after it.
   - **Where it is checked.** At each boundary where the engine loop decides to start a new activity, before that activity's launch checks, so a held step announces nothing and records no stop. These are the boundaries where a requested pause is checked (before the next phase, audit or pull request session, and before the next requirements stage), and three a pause never reaches: the preflight, before it is allocated and its due mark consumed, so an exit leaves it due; the launch of the merge or plan push; and the dispatch of a prepared phase's implementation, at its admission and in its final dispatch hook, on both routes that dispatch it (from the loop and when the preparation turn settles). Before the next requirements stage, the hold is checked ahead of everything else at that boundary: before Kiln reads the plan again for a changed method and before an early or final review stop. A held run starts no plan read and makes no review stop; both follow, in their usual order, when the hold lifts.
   - **What a held boundary does.** It returns from the loop. It activates no pause, records no stop and throws nothing.
   - **What is not held.** Whatever continues the current activity reaches its launch without crossing a boundary: the end of a usage-limit wait (a resume, or a fresh session for an activity that hadn't started), a relaunch on the fallback, and Kiln's own resume after an interruption. When the preflight comes due at the end of a wait, whether Kiln's own resume or the person's Resume now ends it, the run keeps the pending resume and holds there. The `resume` command that ended the wait, Kiln's own or the person's, settles there as completed with the outcome `held_for_exit`: it resumed no session. A command left in progress would keep the home's stop request waiting on it, and a run stopped there would open at Needs you the next time, with that command unsettled; settled, the run stops when asked and next opens on its saved wait with the preflight still due. Nor is a plan read the run starts away from a boundary (at startup, on a changed stages choice, or on Read again): it is aborted with the run when the home exits, and no failure is saved.
   - **Controls.** The hold gives its reason ("the home screen is exiting after the current step; Keep Kiln open there carries on") to each control whose own effect is launching a session or setting the run going, and makes it unavailable, in the snapshot and on a press alike: Resume and Reply at a Needs you stop, Carry on, Start again, Check Preflight again, Start (before Start is pressed, out of a pause, out of the restart review or on the Folder missing page), Merge with the agent, and Continue with N phases and Retry on a finished run, from the page and from `kiln continue-with-phases` alike. It does not join the shared busy reason, which would also withdraw controls that start nothing themselves, and it does not reuse the exiting state a run's own Exit Kiln sets, which feeds that same reason. Check again away from a preflight stop, Mark complete, Verify, Continue and Resume at a requirements review, Start the build, Feedback and the answer to where a repository is stay available. Each does its own check, push or record, and the run then holds at the next boundary, so a passing check or a saved waiver starts nothing. Resume stays available while a usage-limit wait is in progress: ending the wait, by Kiln's own resume or by the person's Resume now, continues the current step, and Kiln's own resume is admitted against that same control. Kiln's own acceptance of a continuation after its push of the plan is admitted too: that push was the current step, the preparation that follows it is Kiln's own work after that step, and the run holds at the preflight.
   - **Its header.** While a run holds, its own header says so in place of the step it would start next: "Home screen exiting", with the reason its controls give. The words are the build's choice; they say the home screen, not Kiln, as AC-EXIT-07 does. The snapshot's `home` carries `held: true` once the run has stopped at the hold, when the status answer has `line.held` and not `line.working`.
   - **A hold that arrives during the launch checks** counts as arriving after the step started, as a requested pause does: the run answers that it is working, and the home waits for that step.
   - A run the home starts while it waits gets the hold in its environment with the home's process identity (§One Tab), so it is held before any message could reach it. Started without `--resume`, `kiln run` on started work opens its restart review and starts nothing by itself (one with an unreleased Pause now hold opens on its paused page instead), but an unfinished setup carries on at once, and the hold keeps the review's Start unavailable. That hold lifts as any hold does when the home is gone (below), even if no message ever arrived. The home starts no new plan read of its own while it waits; one already running is handled as §The home's own plan read says.
3. A held run answers that it is not working (§Interfaces, What working means), even while a saved wait or a pending resume remains. Until then the home's list marks each run it waits for, and the page says what it is waiting for. A run it started whose state can't be read counts as working: the home keeps waiting, the page names that run and says Kiln can't read it, and Exit now stays available.
4. When no run the home started is working, the home stops each of them (§Stopping a run) and exits with code 0.

**Keep Kiln open** sets the state back to `open` and sends the message again. Each held run runs its loop again from the boundary it held at, as if it had just reached it. A run held at a preflight that came due at the end of a wait runs the preflight, then resumes that session; on exit, its wait stays saved.

The hold is never saved. It lifts when the home says `open` or when the home's process is gone (§One Tab, Noticing the home is gone), so a run can't be left held by a home that died. A hold lifted because the home's process is gone, including one a run got in its environment at start, is lifted as Keep Kiln open lifts it: the run runs its loop again from the boundary it held at and carries on as a run started with `kiln run` (§One Tab). A home that dies has not exited, so none of its exit choices is carried out.

### Exit now, and exit with nothing working

The home answers the request, sends its pages the `exited` event, stops every run it started and exits with code 0 once they have ended. Exit now is accepted from the open state and from the waiting state. With nothing working, the one **Exit Kiln** does the same and interrupts no run.

### The home's own plan read

However the home exits, it aborts a plan read in progress, as Ctrl+C does: the read's agent process tree is ended and no failure is saved, so the next home screen reads the plan again. Under Exit after the current step the read is not waited for. It runs on while the home waits and is aborted when the home exits. The read belongs to no run, so the exit page doesn't list it. A read that hasn't launched its agent when the abort arrives doesn't launch it.

### Stopping a run

The home posts a stop request to the run's control API with the exit notice. The run accepts it only from the home that started it (§One Tab). It then runs the stop path a signal runs: a running session is recorded as interrupted, as Ctrl+C records it, and its processes are ended, including any left-over process the stop is still seeing through. The run's pages receive `exited` with the home's notice, and the run ends. No pull request, branch or worktree is touched, because the stop path touches none.

The home's last terminal line says it was exited from the page or the command line and gives the command that opens it again.

### A run's own Exit Kiln (AC-EXIT-08)

Superseded in part by: `docs/changes/kiln-run-it-again/kiln-run-it-again-technical-design.md`, §What is held (an instruction whose result Kiln can’t tell holds back neither an exit nor its cancellation).

Superseded in part by: `docs/changes/kiln-run-it-again/kiln-run-it-again-technical-design.md`, §One predicate and §Command line (a run whose session Kiln can't check stays among the runs an exit stops; **Exit after the current step** waits for the check to settle, and **Exit now** stays available).

On a run a live home started, the run's `exit` control is unavailable, with a reason that says to exit the home screen. Its header's Exit Kiln leads to that home's exit page, and `kiln exit` for that run is refused with the same reason and the home command as its next step.

Every other run exits alone, from its own exit page: a run started with `kiln run`, and a run whose home is gone. No page keeps an Exit Kiln of its own. The finished page's button, the pull request card's, the one on the Needs you page at a merge stop and the one on the waiting screen all go, and the header's is the only one (AC-EXIT-01).

- **The page** is a client route of the run's view, at `/exit`, served as the run's other pages are. It reads the run's snapshot. While the run is working (§Interfaces, What working means), it names the run with its own words and since when, the `line.doing` its status answer gives, marked as the home's exit page marks a run, and offers the two choices. Otherwise it says nothing is interrupted and offers the one Exit Kiln. When the snapshot carries `home`, one quiet line names that home screen and says it and the runs it started keep running.
- **The control.** The `exit` action gains `mode`: `after_current_step`, `now` or `nothing_working`. It takes the status token every control that changes a run takes, so a run that started or stopped working since the page was shown refuses the request as stale. A mode that doesn't fit is refused as `exit_unavailable`: `nothing_working` while the run is working, the other two while it is not. A request with no `mode`, which is what an older command line sends, is `nothing_working`. This replaces the rule that offered Exit Kiln only on a finished run with no session running. A run already exiting or stopping, or applying another command, refuses as today.
- **Exit after the current step** sets the exit hold of §Exit after the current step on the run itself: the same boundaries, the same controls made unavailable, and the same answer that it is not working once it stops at the hold. Their reason says the run is exiting after the current step and that Keep Kiln open carries on. From the choice until the run ends, every page of the run says it exits after its current step, naming the step, and offers Keep Kiln open; the words are the build's choice. The run ends, by the nothing-working path below, once it is no longer working (§Interfaces, What working means), interrupting nothing. That is when it stops at the hold, and also when its step ends at a stop instead: Needs you, a review, a pause it had reached or a billing hold. A new `cancel-exit` action, Keep Kiln open on the page, lifts the hold, and the run carries on: it has not reached a boundary, since reaching one ends it. The hold is in memory only: a run stopped or killed while it waits has exited nothing.
- **Exit now** runs the stop path a signal runs, with Ctrl+C's cause: a running session is recorded as interrupted and its processes are ended, including a left-over process the stop is still seeing through (§Stopping a run). The run's pages receive `exited`, and the run ends with code 0.
- **With nothing working**, the one Exit Kiln is today's exit: nothing is interrupted and nothing but the command's receipt is written.

The two holds never meet: only a run no live home started has its own `exit` available, and such a run takes no hold from a home. The terminal's last line says where the run was exited from, which session was interrupted when one was, and the command that opens it again.

### After an exit (AC-EXIT-07)

The `exited` event carries what exited and its name. A page shows that, and its header shows what AC-EXIT-07 says. After the home's exit the notice also lists each run interrupted with what it was doing, each run that keeps running, and the command that opens the home screen again. After a run's own exit, the notice names the run, lists it as interrupted with what it was doing when Exit now interrupted a session, and gives the command that opens it again; the page keeps the All work link from its last snapshot.

## Why Kiln Stopped (AC-WHY-01, AC-WHY-02)

**The record.** When a requirements session reported its work finished, the Everything committed check passed, and Kiln's push of the feature branch then failed, the stop Kiln writes names its own step: `push`, with what Git said. It is written at the one place that knows all three facts. Nothing else sets it, so a build phase's failed Pushed row never does. The rule holds both for the judgment Kiln makes when a session ends and for Check again, resume and carry on at the stage's stop. Each reads the session's own report and sets the own step only when that report says finished, Everything committed passed and the push alone failed. A stage the person finished by hand, whose session never reported finished, keeps today's heading even when the push is what fails. Each stop records its own step afresh, so a later Check again that fails on another check shows no own step. At a billing hold the hold's page is shown and its heading governs. The stop the hold keeps behind it is left as it was.

**The heading.** With an own step on the stop, the Needs you page is headed by that step, with Git's words under it. It doesn't say the session ended before it was done or that Kiln doesn't interpret why. The session's last message follows. The controls are unchanged.

**Where the reason shows.** On the standard Needs you page, the failing rows under Why Kiln stopped leave the side panel for the main card (AC-WHY-02). The rows that passed stay in the side panel.

`kiln status` carries the own step in `stop`, and the home line reads it from the record or the status answer.

## Billing Cards (AC-BILL-01 to 06)

Superseded in part by: `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md`, §Account Readings and §The Accounts Card (a card shows as its account's entry in the Accounts card; Cursor CLI's usage is its two pools; a failed reading shows Unknown and not the last reading).

**The spending card goes.** The card and its Recheck spending button are removed, and the page no longer reads `agents[].spendingRoutes`. What it showed moves to two places.

**One card per account.** The snapshot gains `billingCards[]`, grouping the readings Kiln takes for an agent's choices. A card's key is the agent and the account its reading's base charge names: that charge's payer and route, the reading's first charge (`SpendingEvidence.charges[0]`). Further charges in the same reading, such as Claude's first-use model credits, are more charges on the same card. The key must not change with the model: a Cursor reading's summary route starts at `settings` and becomes `subscription` only for a qualifying model, and one Cursor account is one card. Two readings of one agent that name different payers get two cards.

Only a usable reading has charges. A reading with none, because Kiln can't use the route or is still checking it, names no payer Kiln trusts. Where its reason is written, the reading is marked as being about the selected model or about the account (BILL-002). Today two reasons are about the model: Cursor's "has not established every payer for {model}", and the provider terms' "Check the model's payer". Every other reason is about the account. Nothing works the kind out from the words.

A reading whose reason is about the model puts that reason on no card. It is the `why` of that choice on each activity's row (AC-BILL-05, AC-BILL-06). An agent with no reading that has a charge, and none about the account or still being checked, still has one card, headed from its first reading as today's card is, with the account and plan Kiln read and no reason. Readings about the model otherwise add nothing to any card. The mark rides the reading in memory and reaches only `billingCards[]` and `model.choices[]`, so `agents[].spendingRoutes` and the saved inspection snapshot are unchanged.

A reading about the account, or one still being checked, joins its agent's card when that agent has exactly one card with a charge. When the agent has none, its readings without a charge share one card, headed from the reading as today's card is (for example "Configured provider · Payer identity unavailable"). When the agent has more than one, each such reading gets a card of its own.

A card shows wherever a billing card shows today, and Cursor CLI gets one (AC-BILL-04). Each card carries:

- The account, its plan and how it is billed, as today's card says them.
- For Cursor CLI, the usage reading with the time it was read. Kiln shows its last reading however old, and "Unknown" with the reason only when it has none, so an unread reading is never 0%. The separate Cursor usage lines on the account panels go, since this card carries them.
- The billing used at the agent's last launch, once it has run, on the card its base charge matches, or else on that agent's first card.
- **For a route billed separately:** the warning with today's charge terms, the activities that would use it and as which choice, and the acceptance. The tick posts today's `POST /api/billing/approval` with the card's reading, and an accepted route says so, read-only. It shows before Start and at a billing hold, because both render the same card.
- **For an account Kiln can't use, or is still checking:** Kiln's reason, or that it is checking. It names no model and no activity: which choices are skipped, and why, is on each activity's row.

A run whose every activity is on a subscription: AC-BILL-03.

**Each activity's choices on its row (AC-BILL-05).** The model facts on every activity's row gain its choices in order, first choice then fallbacks. They come from the place that decides today which choice is required and which is skipped.

**What else read the spending routes.** `agents[].spendingRoutes` stays in the snapshot unchanged: the page stops reading it, and the commands keep reading it. The Cursor `model_usage` in `kiln status` and `kiln account`, and the spending reading a `kiln handoff` makes for a run that isn't running, read it from the live snapshot or the run's saved inspection snapshot exactly as today, so their contracts and the saved snapshot's version are unchanged. The page's own check of whether Start is held, its other reader, is replaced below.

**What holds Start (AC-BILL-01).** The rule that decides whether each activity's choices let Start go ahead moves from Start's refusal into one engine reading, used both by Start and by the snapshot. For each activity, its required choices must all launch, or with none required at least one must. A choice launches when it isn't skipped and its billing can launch. When the rule fails, Start reads its reason after rechecking billing and refuses with it, under the same code as today. Before Start, the snapshot carries it as `settings.models.spendingHold`, and the page shows it as the reason Start is held. The page's reasons for holding Start come in this order: a needed agent, or Claude Code's billing, still being read; then `settings.models.problem`; then `settings.models.spendingHold`. Start refuses in the same order. A Claude Code billing setup that isn't approved holds Start through `spendingHold`, which names Claude Code's card. The page runs no billing rule of its own. `spendingHold` has two forms:

- **A choice that is skipped but whose billing could launch:** the activity and each skip reason, worded as today.
- **Otherwise:** the activity, then each failing choice in choice order with what to do about it: accept the charge terms on the named account's card; or read Kiln's reason on that card, when it can't use the account; or Kiln's reason itself, when it is about that choice's model. Each card is named once.

The exact words, and how a card is named in running text, are build choices held to the wording rule below; so is removing the page's former billing check once nothing calls it. `model.choices[]` carries no launch verdict: whether a choice is required, and whether its billing can launch, stay server rules, and the page could not tell which of an agent's two cards to name.

**Wording (AC-BILL-01).** Every reason that today sends the person to review spending, on the page, in a refusal, in `kiln status` or in `kiln handoff`, names the account's card and what to do there, or, for a reason about one model, gives that reason with the activity and the choice. The refusal codes and the rules behind them are unchanged.

**As built.**

- A card is named in running text by its title: "the Anthropic API card", "the Cursor account card".
- `spendingHold` reads "Billing holds {activity}." followed by each remedy once: "Allow separate charges in {card}.", "Read why Kiln can't use the account in {card}.", "{First choice | Fallback N} on {agent}: {Kiln's reason}" for a reason about a model, or "Kiln is still checking how {agent} is billed." The form for a skipped choice whose billing could launch is "{activity}: {skip reasons}". The snapshot also carries it while a run's folder is missing, because the folder setup panel offers Start there and held it on the same rule before.
- A choice whose route only waits for its separate charges to be accepted is not skipped. Its row says where it would stand, used or alternative, "once separate charges are allowed in {card}", because accepting is the person's to do and the row would otherwise call a usable choice unusable. A choice on an account Kiln can't use is skipped with "Kiln can't use this account. {Card} says why."
- `model.choices[]` is on every row whose activity hasn't started, before Start and during the run, since both read the same row facts. The page lists them when the row has a fallback or its one choice isn't plainly used; a row whose only choice is used already says so in its model line.
- A card's `separate.usedBy` names an activity for each choice of the route that isn't skipped, or "the choice it started on" for an activity already started on it.
- A card shows `separate`, the warning and the tick, only while an activity would use the route (`usedBy` isn't empty) or a billing hold names the agent. A card for a route billed separately that nothing would use, such as the card an agent no unfinished activity names keeps, or a reading only a skipped choice gives, says how the account is billed and nothing more (AC-BILL-03).
- Cursor's reading marks a reason about the account for every cause that stops each model on it: `CURSOR_API_KEY` or `CURSOR_API_ENDPOINT` set, an agent host, a plan Kiln doesn't run on, or a CLI that reports no version, as well as Bedrock, a team seat and an account Kiln can't identify. Only a model outside the qualified list keeps "has not established every payer for {model}", the reason about the model, and an account cause wins when both apply. Every preset Kiln's own preset check accepts is on that list, so a row that chose such a model is skipped first by the preset check, with its reason about the model; billing's reason about the model then shows only in `spendingHold`, which names the choice it is about.
- A row that lists a skipped choice gives its reason there only, whatever the fallback policy: `model.problem`, which is the first choice's reason, is dropped when the first choice is listed as skipped with its reason or a skipped choice's reason already says it, and while the fallback is used for everything neither the forecast's joined reasons nor the first-choice note's skipped list repeat it. A first choice that can't be used and is also over its usage limit gives the reason it can't be used.
- The Audits row (`settings.models.audits`) serves both audits, so it says where each choice stands for every audit still planned: a choice either audit would skip reads as skipped, naming the audit, and a choice the audits stand on differently names each. A planned Delivery audit or Test audit row, and a planned test-fix batch, reads the choices for its own audit's skill.
- A card carries more than §Interfaces first listed, all for what today's card shows or for its controls: `id` (the key), `agent`, `organization`, `reading` (the next reading without its spending review: sources, credits, paid usage), `pending` (a read in flight), `held` (a billing hold names the agent, or a separate route an activity would use isn't accepted), and in `separate` the `instructions` and the `executionId` the tick posts.
- A card's Cursor usage is one line for each pool Kiln read, from the reading itself, with no age limit; the freshness limit stays where a threshold decision reads usage. A pool Kiln couldn't read beside one it did is "Unknown" under its own name. With no pool read, the card has one line, "Usage · Unknown", with the reason: an account whose usage report names no pool for the model has no pools to list. A Cursor card with no reading that has a charge, because Kiln can't use the account or every choice is a model whose payer it can't confirm, has that one line too; a card with no reading yet, still being checked or known only from its last launch, has none.
- **Proved against the real Cursor CLI on 2026-12-03** (`scripts/proof-run/cursor-account-card-proof.mjs`, CLI 2026.12.02-8b70b6c, a Pro account, Composer 2.5 at standard speed and Claude Opus 4.8 chosen for two phases, nothing started). The card's account and plan match what the CLI's own `about` and `status` report, it is billed as a subscription, `kiln status` carries the same card, and Start is not held. That account's usage panel reports the older Included, Auto and API pools, which name no pool for a model ("Phase 3 usage qualification" in the Cursor design), so its card reads "Usage · Unknown" with the reason. A percentage with the time it was read is proved in real tmux against the stand-in panel (`src/engine/cursor-build.integration.test.ts`), not against a real account.

## Interfaces

### The home server (same origin, its token, as today)

| Route | Contract |
|---|---|
| `GET /home`, `GET /home/exit` | The view. Both serve the built page as `/home` does today, with the home's token and the `/home` base put in, so the exit page loads, and reloads, at its own address. The exit page is a client route |
| `GET /api/home/events` | The stream gains `exited`, with the exit notice |
| `GET /api/home/list` | The list (§The home list) |
| `POST /api/home/open` | Unchanged: `{ item }`, answers `{ address }` |
| `POST /api/home/set-aside`, `POST /api/home/put-back` | `{ item }`. 409 with the reason when the line doesn't offer it. Setting aside a line already set aside, or putting back one that isn't, succeeds |
| `POST /api/home/fetch` | Starts a fetch or joins the one running, and answers at once |
| `POST /api/home/exit` | `{ mode: "after_current_step" \| "now" \| "nothing_working", stops: <token> }`. 409 `stale_status_token` with the current list when the token doesn't match; 409 when the mode doesn't fit, such as `nothing_working` with a run working |
| `POST /api/home/keep-open` | Cancels a wait. Succeeds when the home isn't waiting |

### A run's control API (its token, as today)

```
POST /api/control/v1/home
  { home: { directory, address, name, pid, process_start_time },
    needs_you, working, exit: "open" | "waiting" }
  → { working: boolean, held: boolean }

POST /api/control/v1/stop
  { home: { pid, process_start_time }, notice: <exit notice> }
  → 202; 409 control_unavailable unless it names the home identity in the run's environment
```

The `exit` action gains an input, and a new action cancels a waiting exit (§A run's own Exit Kiln). Both go through the command journal as the run's other actions do:

```
exit         { via: "browser" | "command_line", mode: "after_current_step" | "now" | "nothing_working" }
cancel-exit  {}          succeeds when the run isn't waiting to exit
```

A run's server also serves its built page at `/exit`, a client route.

`capabilities.features` gains `home`, which also says the run takes `mode` and `cancel-exit`. The home sends neither request to a run without it. A run the home starts also gets the home's identity in its environment and a standard input pipe the home never writes to (§One Tab).

`status` gains:

```
line:   { working: boolean, held: boolean,
          paused: boolean,                         the run's header reads Paused: its feature state is paused (a restart review,
                                                   or a Pause after {activity} it has reached), or a Pause now hold has released (§Placing)
          doing?: { text, since },                 the run's own words, as its header says them, and since when (§What a line says)
          next?: string,                           the run's name for the step after the current one (§What a line says);
                                                   in `line`, so the fingerprint already rebuilds the list when it changes
          limit?: { label, resets_at } }           while it waits for a usage limit
follows_home: boolean                            whether the run follows a live home (§One Tab)
stop.own_step?: { step: "push", detail }
billing_cards[], and choices[] on each activity's model facts, as the snapshot has them
```

**What working means.** A run is working while it is carrying out a step. `working`, in the status `line` and in the answer to the home's message, is true when `controlRunState()` reads `implementing` or `waiting`, or while the run sets up after Start, or while it prepares a continuation it accepted after its own push of the plan, or while a Pause now hold has not yet released, when `controlRunState()` may already read `needs_you` (§Placing). It is false while the run's folder is missing and once the run has stopped at the exit hold. Working therefore covers:

- any running session: preflight, a phase, a requirements stage, an audit, the pull request, the merge or a push of the plan
- Kiln's own checks, push and acceptance re-check between sessions, and its preparation of a continuation it accepted after its own push of the plan
- a Pause after {activity} that the current session has not yet reached, and a Pause now until its release
- a usage-limit wait

It does not cover a Needs you stop, a billing hold, a ready review, a paused run (for Pause now, only once released), including a run that a restart left waiting for the person, or a complete run. Working has to stay true while a merge or plan push runs after the run's feature state reads `complete`, and between sessions while Kiln checks and pushes, when no session's process is running; otherwise a line would drop to Idle during Kiln's own checks, and Exit after the current step would stop a run in the middle of its push. `held` is true from the moment the hold arrives. `working` turns false only when the run reaches a boundary where it would start a new activity (§Exit after the current step), or when its step ends at one of the stops above; until then its current session, that session's usage-limit wait and Kiln's own work count as working. `controlRunState()` and its values don't change. A run without the `home` feature has no `line`: it is placed from the feature state its status answer gives, which the probe returns as `feature`, working when that reads `implementing` or `waiting`. It is not placed from `runStateOf`, which reads not started and complete as waiting for the person.

### A run's snapshot

Superseded in part by: `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md`, §Interfaces, Snapshot (`accounts`).

```
home?:               { address, name, needsYou, working, startedHere: boolean, exiting?: true, held?: true }
needsYou.ownStep?:   { step: "push", detail }
exit:                gains `modes[]`, the modes that fit now, and `waiting?: true` after Exit after the current step;
                     unavailable with its reason on a run a live home started
billingCards[]:      { id, agentId, agent, title, identity?, organization?, plan?, billed: "subscription" | "separate" | "unknown", line,
                       usage?: [ { label, percent: number | null, readAt?, unread?: reason } ],
                       lastLaunch?,
                       separate?: { terms, instructions, usedBy: [ { activity, as } ], executionId, readingId, canAccept, accepted?: { at } },
                       unusable?: { reason },                 a reason about the account; one about a model is on the rows
                       checking?: true, settingsUrl?, reading?, pending: boolean, held?: true }
model.choices[]:     { slot, choice, standing: "used" | "alternative" | "skipped", why? }     slot 0 is the first choice;
                                                      on each row whose activity hasn't started, and on
                                                      settings.models.audits, the Audits row, until the run is complete
settings.models.spendingHold?: string                 why the choices' billing holds Start, naming the account's card;
                                                      before Start and while the run's folder is missing
agents[].spendingRoutes      unchanged; read only by the commands, not by the page
```

The exit notice, on the `exited` event of both servers:

```
{ at, via: "browser" | "command_line", what: "home" | "run", name, command,
  interrupted?: [ { title, doing?, unreadable?: true } ], keepsRunning?: [ { title, doing } ] }
```

An `interrupted` entry marked `unreadable` is a run whose state Kiln couldn't read when it stopped it, and the page after the exit says Kiln couldn't read what it was doing. The exact words of that entry, and of its row on the exit page, are the build's choice.

### The home list

Superseded in part by: `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-technical-design.md`, §Interfaces (the list carries `runsFrom`).

```
scope:    { kind, name, sharedBranch?, sessionCommand?, repositories[], nothingFound[] }
plan:     as today
fetch:    { state: "fetching" | "idle", lastFetchedAt?, unreachable: string[] }
counts:   { needsYou, working }
exit:     { state: "open" | "waiting", token, stops: [ { id, title, doing?, unreadable?: true } ], keepsRunning: [ { id, title, doing } ] }
setAsideProblem?: string                                  when the set-aside file can't be read (not `setAside`, which names the group)
needsYou[], workingNow[], idle[], ready[], notReady[], finished[], setAside[]:
  { id, repository, checkout, title, path, where, kind?,
    steps: { source, prd, design, plan, build }, built?: { done, of },
    summary?, sentence, state?: { kind, words, since?, resetsAt?, address? },
    branch?: { name, marks[] }, lastChanged?,
    startedHere?: true, starting?: true, waitedFor?: true,
    button?: "open" | "review_and_start", canSetAside: boolean, canPutBack: boolean,
    finished?: { phases, mergedInto, mergedAt },            phases is 0 for a closed PRD with no phase document
    alsoChanges[], buildWaitsFor? }
```

Superseded in part by: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §The home list contract (a Finished line's `finished` gives how it was built, the shared branch, and the landing commit and its date).

`state.kind` is one of `folder_missing`, `review`, `needs_you`, `ready_to_merge`, `working`, `usage_limit`, `paused`, `not_started`, `held`, `not_running`, `unreadable`.

### Command line (AC-CLI-01, AC-CLI-02)

```
kiln home list
kiln home set-aside <path>
kiln home put-back <path>
kiln home fetch
kiln home exit [--after-current-step | --now] [--only-if-status-matches <token>]
kiln home keep-open
kiln exit <path> [--after-current-step | --now]
kiln cancel-exit <path>
```

- The `kiln home` commands all act on the home screen of the folder the command is run in, found as `kiln` finds its scope. All take `--json` and `--help`, and each has an entry in the command contracts file under a new `home` side effect: no PRD path, no controller and no command ID, since each sets a state that is safe to set twice.
- `<path>` is the path `kiln run` takes for the line, resolved from the folder the command is run in.
- `list` answers with the list above in the common result's `data`, its fields in snake_case as the command line's other answers give them: each line's group, state, sentence, steps and branch, and `controls[]` for `set-aside` and `put-back` with `available`, the reason when not, and the invocation. Home-level `controls[]` cover `fetch`, the three exits and `keep-open` the same way, with the exit token and the runs an exit would stop. With no home screen running, `home.running` is false, `fetch` and each line's `started_here` are `null` with that reason, and the exit controls are unavailable.
- `exit` with neither flag is the one Exit Kiln of AC-EXIT-06, refused while a run the home started is working or can't be read (§The exit page). A token that no longer matches is refused as `stale_status_token`, exit 3, with the current list.
- With no home screen running, `exit` and `keep-open` succeed with the outcome `not_running` and say nothing was stopped; `exit` then needs no token, since there is no list to make one from, and with a home running it is refused without one. `set-aside` and `put-back` do their work in the command's own process.
- `fetch` returns once the fetch it started or joined has finished, whether or not a home screen is running, and answers with that fetch's block in `data.fetch`: `state` `idle`, `last_fetched_at` and `unreachable`. With a home running, it asks `POST /api/home/fetch` and watches the home's list until `fetch.state` is `idle` with a `lastFetchedAt` no earlier than its request; with none, it runs the fetch in its own process. One behaviour either way, because with no home the list's `fetch` is `null` and the command's answer is the only place the result can be read. An origin that can't be reached is listed in `unreachable` and is not a failure. A home that stops answering during the wait is reported as `controller_unreachable`; the command does not fall back to fetching in its own process. Whether it watches by polling the list or following the home's events is a build choice.
- `kiln exit <path>` for a run a live home started is refused as `control_unavailable`, with `kiln home exit` as its next step.
- For any other run, `kiln exit <path>` keeps its existing targeting and retry protection and gains the two flags, which send the matching `mode`. With neither flag it is the one Exit Kiln, refused as `exit_unavailable` while the run is working. `kiln cancel-exit <path>` is Keep Kiln open for that run, and is a new entry in the command contracts file. `kiln status` lists `exit` with the modes that fit now, and `cancel-exit`, among the run's controls.

## Data Models

**Set-aside file**, `<state root>/home-set-aside.json`, owner-only, written atomically under an exclusive lock file as the port registry is:

```
{ schemaVersion: 1,
  repositories: { [main checkout path]: { [start path]: { at } } } }
```

A file with a higher `schemaVersion` is refused with a message naming a newer Kiln, and nothing is written to it.

**Stop record** gains `ownStep?: { step: "push", detail: string }`. It is optional and absent on every stop written before this change, which keeps today's heading. The record's schema version doesn't change, as for the optional `testWork` Kiln Planned Test Fix Batches added: a Kiln refuses only a record of a higher version, so an older Kiln reads this one, ignores the field and shows today's page.

**Held in memory only:** the home's exit state, its fetch state, and the runs it started; a run's `home` message and its hold.

**Home state directory** is unchanged: the lock and the token.

## Compatibility

A run started with `kiln run` by an older Kiln can still be listed. It has no `home` feature, so the home sends it nothing: its pages show no All work or counts until it is started again, and its working line says "Working" with no detail. It is placed from the feature state in its status answer (§Interfaces, What working means) and from its record. Runs the home starts are always its own version.

`kiln exit` with either flag, and `kiln cancel-exit`, check the run's `home` feature first. A run from an older Kiln lacks it, and the command is refused as `instance_incompatible`, saying to start the run again with updated Kiln, as `kiln merge` and `kiln exit` already are for a run without their feature. `kiln exit` with no flag works on such a run as today.

## Changes to Earlier Designs

Each line is added to the earlier section, as `Superseded in part by:`, in the commit that builds the change.

- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §Design Decisions (the home screen fetches origin; a line opens in the home's tab), §The Home Screen, Process (Opening an item: the same tab; the home holds and stops the runs it started when it exits), §What it lists (the groups, steps, states, branches and order), §Staying current (the fetch), §Interfaces, HTTP (the home server's routes) and Snapshot (the home list), §Data Models (the set-aside file), §Integration Points (the fetch), §How a stage ends (while the home screen that started the run waits to exit, or while a run waits on its own Exit after the current step (AC-EXIT-08), a passing check pushes and starts nothing more).
- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §Worktree and Branch Setup (the home screen's fetch also moves origin's remote-tracking refs) and §Where a Feature Stands: what `kiln run` does (while the home screen that started the run waits to exit, or while a run waits on its own Exit after the current step (AC-EXIT-08), a passing Check again at a broken-plan stop starts nothing).
- Replaces in part: `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-technical-design.md`, §Evaluate, then act (while the home screen that started the run waits to exit, or while a run waits on its own Exit after the current step (AC-EXIT-08), an advance starts no next activity).
- Replaces in part: `docs/changes/kiln-completion-waivers/kiln-completion-waivers-technical-design.md`, §Mark Complete and §Normal Order Under a Waived Problem (while the home screen that started the run waits to exit, or while a run waits on its own Exit after the current step (AC-EXIT-08), a saved waiver starts no next activity).
- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §Exit Kiln (the header's Exit Kiln takes the place of the finished page's own on every run; on a run no live home started it is offered at any time, with its modes and exit page; it is unavailable on a run a live home started; the `exited` event names what exited and may carry the home's notice), §Interfaces (`kiln exit`'s modes and `kiln cancel-exit`; `kiln exit` refused for a run a live home started; `exit` in the snapshot).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Command grammar (the `kiln home` commands and their side effect; `kiln exit`'s flags and `kiln cancel-exit`), §Status, Conversations and Handoff (`line`, `stop.own_step`, `billing_cards` and each activity's `choices`).
- Replaces in part: `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md`, §Spending authority (where the warning, the choices and the acceptance are shown: the account's card and the activity's row; what they require is unchanged).

## Integration Points

- Fetches `origin` in each listed repository, and reads Git as the scan does today. It never pulls, merges, checks out or pushes for the home screen.
- Calls each listed run's control API with that run's token: the status read as today, the home message and the stop request.
- Reads and writes the set-aside file in the state root.
- The command contracts file gains the `kiln home` commands, which gives them `--help`. `docs/kiln-command-line-and-bot-control.md` and the README are updated in the build (AC-GUIDE-01).

## Delivery

- **Before the build:**
  - The test audit of Kiln Cursor CLI and Ordered Fallbacks ends, either `Done` or with its remaining row accepted by Doug. It holds tests on the spending card's wording, which the billing cards change. Only the billing cards wait for it, so phase planning puts them last and the rest of the build doesn't wait.
  - Claude Code, Codex and Cursor CLI installed and signed in on the build computer, Cursor on a plan whose usage Kiln can read, provided by whoever starts the build. The Cursor account card is proved against the real CLI's account and usage reads (AC-BILL-04).
- **Expected build spend:** about $10 of agent usage. It covers two short real sessions with each of the three agents on a small fixture repository: one interrupted by Exit now, to prove no agent process is left behind and the interruption is recorded (AC-EXIT-04), and one left to finish under Exit after the current step (AC-EXIT-04, AC-EXIT-05). A run's own exit uses the same hold and the same stop path, and is proved on scripted sessions. Everything else runs on scripted sessions and on fixture repositories with a local bare `origin`.
- **After the build:** once the PRD's audits have closed and its pull request has merged, add the changelog entries under Unreleased (Added: the grouped home screen with steps, Set aside, fetching origin, Exit Kiln in every page's header, the `kiln home` commands, Cursor CLI's account card; Changed: a run opens in the same tab, the Needs you heading and where its reason shows, separate charges are allowed in the account's card; Removed: the spending card, Review and continue, a finished run's own Exit Kiln button). Release as a minor version: saved records load unchanged, `kiln exit` for a run the home started refuses with what to use instead, and `kiln exit` with no flag for a working run refuses with the two flags to use. Publish through the repository's publish gate.

## Criteria Coverage

| Criteria | Covered by |
|---|---|
| AC-TRACK-01 to 05 | §The Home List: Steps, What a line says; §Design Decisions (what comes next on a live run); §Interfaces (`line.next`) |
| AC-GROUP-01 to 05 | §The Home List: Placing, What a line says |
| AC-DONE-01, AC-DONE-02 | §Placing; §Design Decisions (merged, the date) |
| AC-BRANCH-01, AC-BRANCH-02 | §Branches; §Fetching Origin and §Design Decisions (what the fetch asks Git for) for every branch on origin |
| AC-FETCH-01 to 04 | §Fetching Origin; §Placing and §Branches for a PRD only origin's copy holds |
| AC-ASIDE-01 to 04 | §Set Aside; §Data Models |
| AC-NAV-01 to 06 | §One Tab |
| AC-EXIT-01 to 08 | §Exit Kiln; §One Tab (where the header's Exit Kiln leads) |
| AC-WHY-01, AC-WHY-02 | §Why Kiln Stopped |
| AC-BILL-01 to 06 | §Billing Cards |
| AC-CLI-01, AC-CLI-02 | §Interfaces, Command line |
| AC-GUIDE-01 | §Integration Points |

## Open Questions

- **AC-TRACK-04 disagrees with the criteria that give other lines other buttons.** AC-TRACK-04 says "A line with a PRD or a run has one button, **Open**", while AC-DONE-01 gives Finished lines no buttons, AC-ASIDE-01 gives Idle lines **Set aside** as well, and AC-ASIDE-02 gives Set aside lines only **Put back**. The design reads AC-TRACK-04 as naming the one button that opens the work: Open replaces the earlier pair, Finished lines have none, and Set aside lines have only Put back, per AC-DONE-01 and AC-ASIDE-02. The PRD's wording needs aligning.
