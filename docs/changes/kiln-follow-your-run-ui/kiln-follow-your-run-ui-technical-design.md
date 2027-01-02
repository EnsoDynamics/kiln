# Technical Design: Kiln Follow Your Run UI

**PRD:** [Kiln Follow Your Run UI](kiln-follow-your-run-ui-prd.md) · **Assumptions:** [Kiln Follow Your Run UI assumptions](kiln-follow-your-run-ui-assumptions.md) · **UI contract:** [mockups](mockups/kiln-follow-your-run-ui.html) · **Builds on:** [Kiln v1](../../prds/kiln-v1/technical-design.md), [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md), [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md), [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-technical-design.md), [Kiln Parallel Phases](../kiln-parallel-phases/kiln-parallel-phases-technical-design.md)

## Overview

Kiln keeps its engine, its record and its one local page. This design changes what the engine publishes about a run and how the page arranges it:

1. **The engine answers, the page draws.** How far the PRD has got, what the header says, which settings can change and why not, what a card shows, and which terminal command goes on from a stop are each worked out once and published in the snapshot. The page, the home screen and `kiln status` show the same answer.
2. **Three pages in place of a screen per state.** The start page, the run page and the session page are built from one set of shared parts (§Pages and Addresses).
3. **Four new things in the engine**: the person's saved settings (§The Person's Defaults), a way for a session to say it is asking a question (§A Session's Question), a terminal command that starts a session with everything it needs to know (§Terminal Commands), and a reading of a pull request's checks (§What GitHub Says).

Nothing about which work runs, in what order, or when it counts as done changes.

## Existing Code

**Posture: Preserve.** Everything here is published and in use.

- Reused unchanged: the schedule and its estimate, route choice and thresholds, the usage wait, the takeover gate, the done checks, the audits, the preflight, the merge session and its proof, the command journal, the update notices, the home screen's list.
- Reused with facts added: the four output readers, the snapshot, the status report, the settings lock and its journal, the delivery reading, the start from source material.
- Behavior to keep that the code alone doesn't make obvious:
  - Scripts read `resume_command` and `fresh_session_instructions` from `kiln status`. Both keep today's meaning and shape.
  - The header's words are shared by the page, the home screen and the terminal, so they stay free of Node imports.
  - A reading of GitHub never settles, opens or refuses an instruction by itself, except where §What GitHub Says names it.
  - A published run token covers settings and stops. The new facts about messages, running commands and GitHub's checks stay out of it, or a person's press would be refused because an agent spoke.
- **Design to Build:** the listed parts change on the start, run and session pages and on Model defaults, and nowhere else. What the home screen, the page shown once Kiln has exited, the update strip and the Folder missing page keep, and what changes there, is in SCREENS-001.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Where a run's state is worded | Pure functions over the record and the live state, beside today's shared header words. The snapshot carries their answers. | AC-SAME-01 and AC-JOURNEY-04 ask three readers for one answer. |
| Which page shows | One rule over the snapshot, §Pages and Addresses. | AC-SAME-02 allows three pages, so state decides what is on a page and never which page file is drawn. |
| How far work in progress moves the bar | Half of its own piece, whatever step it is on: §The Bar. | It moves when something starts and again when it is done, both of which Kiln knows. Steps are read from an agent's own output and aren't always seen. |
| Never moving back | The furthest position reached is saved in the record, once per execution. | AC-JOURNEY-03. A reload or a restart must not redraw it shorter, and a delivered PRD that goes on is a new execution and starts again. |
| Whether a setting can change | One function gives each row's value, whether it can change and why. The page draws its answer and the engine refuses by it. | The page, a script and a second tab get the same limits with the same words. |
| The person's saved settings | A file of their own beside the saved models, under the same lock: §The Person's Defaults. | Saved models reach PRDs that are running and saved settings don't (AC-DEFAULTS-03), so the two are read at different moments. |
| How a session says it is asking something | A marked block in its final message, or the agent's own question tool: §A Session's Question. | All four agents give Kiln their final message, and a marker can't be mistaken for a sentence that happens to end in a question mark. |
| How a new session is told everything | A short command that names a private file holding the full instructions: §Terminal Commands. | The instructions run to 20 KB. One line stays readable, copies whole and works in every shell Kiln supports. |
| How often GitHub is read | Every 3 minutes during a merge. While a pull request waits, when a page opens and the last reading is over 3 minutes old, and every 10 minutes while one stays open. | AC-MERGE-03 asks for a few minutes during the merge. A waiting pull request changes slowly and nobody sees it with no page open. |
| Resume them all | One instruction for the run: §Pausing and Going On. | One press is one admission, as the run's Pause now is. |
| Delivery | All of it lands on this PRD's branch and is released together, with no switch between old pages and new. | Two sets of pages would double every state for the length of the build. |

## Architecture

There is no new process, service, port or dependency. The parts and what they do:

| Part | Does |
|---|---|
| **Run view** (new, engine, no I/O) | Works out the bar, the header line, the plan's sections, the settings rows, the start card and the cards from the record, the plan, the schedule and the live state. |
| **Output readers** (changed) | Also report the agent's last message and each action's start and end, in one form for the four agents. |
| **Saved settings** (new file, existing lock) | Holds the person's defaults for the settings that can be saved. |
| **Terminal instructions** (new private files) | Hold what a new terminal session is told. |
| **Delivery reading** (changed) | Also reads checks and commits behind, on the timing above. |
| **Page** (rebuilt) | Three pages from shared parts, each part written once. |

## The Bar and the Header

### The Bar (AC-JOURNEY-01, AC-JOURNEY-02, AC-JOURNEY-03)

The four parts are equal quarters. Each part has pieces:

| Part | Its pieces |
|---|---|
| Requirements | The stages in the requirements plan, the reviews among them |
| Phases | The phases the recorded plan has Kiln build, so a split phase counts as its sub-phases. Phases that stand under an audit in the plan (§The Plan) are not pieces here. |
| Audits | The delivery audit and the test audit, each only if it isn't skipped |
| Merge | Opening the pull request, and merging it |

- A piece that is done counts whole. A piece in progress, in any state, counts half. An audit stays in progress while what it found is built or fixed.
- The preflight and the push of new phases' plan are not pieces. They add nothing to the fill, so the marker stands at its end, which before the first phase is the start of Phases. A part that is over stays over while a preflight runs.
- A **Next stage** row is not a piece and adds nothing.
- A stage that ran is one piece, also when it was settled by hand after a report that said it wasn't finished, gave no usable report, or ran before any plan was read. If a later session runs that stage again, the later run takes its place.
- With no requirements plan, Requirements fills by a third at each of `prd_refined`, `design_ready` and `requirements_finished`, and work in progress adds nothing.
- A part with no pieces counts as full once the part before it is full. Phases has none until the plan is written, and stays empty until then.
- What was finished before Kiln counts as done. That includes the audits run by hand, also while Kiln sets the run up. So do both pieces of Merge when a run finishes with no pull request.
- The bar fills to the sum, or to the furthest position saved for this execution, whichever is further. A Start that fails clears the saved position. The engine keeps a further one as it publishes a snapshot and writes it to the record with the next change it saves, so drawing a page never changes the record. Stopping Kiln saves one that no change has saved yet, except on a finished run, which that leaves as it is. A position can fall only through another change, whose save holds the further one.

A part is over when every piece in it is done, and Requirements also when the build starts. It then says **Done** with the running time of its own sessions, counted as the PRD's total counts it, or **Done before Kiln** when what it holds was finished before Kiln's run began. A part that became done during the run without a session of Kiln's, such as Merge when Kiln finds the branch already merged, says **Done** with no time. The preflight is not a phase's session, so Phases reads **Done before Kiln** when a preflight is all that ran. Sessions of the PRD's earlier runs are Kiln's too: Requirements and Phases count them, so work an earlier run did reads **Done** with its time. Audits and Merge count this run's alone. A phase an audit added counts under Audits, and so do the sub-phases it splits into.

**Done before Kiln** is for phases already closed in the first plan this run recorded, which the record keeps (`closedBefore`). One closed by hand during the run says **Done**.

Merge says "Merges by itself" only while Kiln would merge. With a critical item open and no audit left to settle it, Kiln holds the merge for the person, and the bar and the row say so.

The marker and the header show the same state, worked out once. It is the first of these that applies, with one piece of work in progress or several:

1. **Needs the person:** a stop of the whole run, then any work stopped or waiting for them.
2. **Interrupted:** Kiln was reopened and waits for **Resume Kiln**, or work was interrupted.
3. **Running.**
4. **Pausing.**
5. **Paused.**
6. **Waiting for usage.**
7. **Nothing in progress:** the next work (§One Card), as in "Next · phase 4", or "Paused · before phase 4" while the run is paused. A review that is to be made again after feedback is that next work until its refresh starts. So is a review whose feedback waits for a session. It isn't done meanwhile. That work adds nothing to the fill. Once the run's work is merged, the marker reads "Merged".

A later pause that is only set changes nothing until it takes hold.

After **Resume Kiln**, the preflight it starts comes before the work that was interrupted. Until that preflight is done, the interrupted work ranks last, below **Waiting for usage**: Kiln goes on with it by itself, so it waits for nobody.

The marker says **Now** for running and **Ready to resume** for interrupted. It names every piece of work in that state, with three exceptions:

- A stop of the whole run is named by what is wrong, the first when several stand: "the phase plan needs fixing", "the feature branch isn't current" or "billing needs a decision".
- While the run waits for **Resume Kiln**, it names all the work that press goes on with or starts.
- While the whole run is pausing or paused, it names all the work in progress, including work that has already stopped or waits for usage.

When a person accepts new phases, the bar and the plan stay the delivered run's until the new run starts, apart from the row for the push (§The Plan), and the fill doesn't move, also while the push stops or waits for usage. No audit or pull request lies ahead of it, and a pull request that still waits stays the person's to merge or reopen, in its row and the header. The marker reads "Now · pushing the plan", "Now · checking for new phases" or "Now · preparing the new phases", and at a stop "Needs you · pushing the plan" or "Needs you · preparing the new phases". It leads to the push's card, otherwise to the offer's place.

The bar of a run that goes on after an earlier one starts with Requirements over and the phases already built counted as done. Audits and Merge start again, since the earlier audits and pull request don't cover the new work. An audit run by hand that Kiln counted when the person accepted is done.

Before Start the marker says what is ready to start, or, while something holds the start, that it isn't ready and why, and leads to the start card. After that, pressing it leads to the first named work's card, or to the card above the others for a stop of the whole run or **Resume Kiln**, the stops' card when both stand. Pressing a part leads to its section of the Plan tab.

### The Header Line (AC-JOURNEY-04)

The state is the one §The Bar works out. Work under way reads **Running** and what runs, by name and never as a count. Whatever waits for the person's answer reads **Needs you**, and the text beside it says for what. These words change; every other state keeps today's, such as **Merging**:

| When | Reads |
|---|---|
| Phases run | Running phase 3; Running phases 3 and 4 |
| A requirements stage runs | Running stage 2, by its number in the plan. A stage with no number keeps its title |
| Feedback is worked in, and the review refreshed after it | Working your feedback in |
| The review is refreshed after **Recheck the documents** | Refreshing the review |
| The pull request's session runs | Opening the pull request |
| A review, or a pull request, waits for the person | Needs you |
| Work waits for **Resume Kiln**, one piece or several | Interrupted |
| A preflight stands beside phases that keep their places | The state of both together, as the marker names it: Running preflight and phase 3 |
| Between pieces of work | Starting phase 4; Starting the next requirements stage. While Kiln is exiting after the current step, today's words |

**Pausing** and **Paused in** keep naming the phases, or the stage by its number. For feedback, and for the review being refreshed, they stand alone. An audit keeps its loop, as in "Delivery audit loop 2 · max 4". Making accepted new phases ready keeps **Pushing the plan**, **Checking for new phases** and **Preparing additional work**. When the preparation has stopped, the header reads **Needs you** with "Retry preparation" beside it.

The text beside the state is the first of these that applies:

1. Before Start, what the run starts from. After the merge, the branch it went into and when, except while accepted new phases are being made ready. With no pull request it is only the branch, since Kiln doesn't know when that merge happened. A branch that received a repository's work by early merges alone is named too.
2. What Kiln is waiting for the person to do. While Kiln only keeps checking an account it can't read, that nothing is needed yet and that Kiln goes on by itself.
3. A stop that comes before the pause they chose: the review a running session makes ready, at which Kiln drops the pause, and a running phase that asks to merge early where that isn't allowed.
4. A pause they chose that hasn't taken hold, as in "Your pause, after phases 3 and 4" or "Your pause, once phase 4 is done". It names only work that finishes before the pause, not a phase Kiln is still preparing.
5. The next planned stop for them that still lies ahead: the early review if it waits, the final review, a phase that needs them there or stops for an early merge that isn't allowed, the items audits left for them that hold the run before its pull request, or the final pull request if it waits. After the final review's feedback, with the build to follow, the review comes once more while the refinement isn't confirmed. While the final review's feedback is worked in with the build to follow, those phases come from the plan Kiln has read so far.
6. What starts next, from the schedule. Work after a phase that waits for another isn't passed over to: an audit is never next before the phases an earlier audit added.
7. That nothing is needed from them.

The terminal's last line names every phase in progress and what it was at, and says a run needs the person while its pull request waits or was closed. For a finished run that goes on, it says what was under way: preparing the new phases, checking for new phases, or the push of the plan or the merge. The line `kiln run` opens with names the stage it is paused before, says **Interrupted** and **Resume Kiln** where that press is needed, and tells a feature branch that isn't current from a phase plan that can't be read. While Kiln sets a run up, `kiln status` says so (`feature.settingUp`).

The home screen and `kiln status` name the state from the same function. The home screen keeps its two phrases (AC-JOURNEY-04) through its own small map. A run's line carries that state as `line.words` (its kind and label), and `line.preparation_stopped` when making accepted new phases ready has stopped, so the home screen has both without working them out. An older controller sends neither, and its lines read as before.

Before the plan of the requirements is read, the early review is still ahead until the run has stopped there or gone on past it (`requirements.earlyReviewPassed`), whatever the PRD's milestones say. An early review whose feedback sent the PRD back to an earlier stage is ahead again (`requirements.earlyReviewAgain`). A pull request that waits, or was closed without merging, keeps **Needs you** over what a check for new phases found.

## Pages and Addresses

### Which Page (AC-START-01, AC-SAME-01, AC-SAME-02)

| The PRD | The page at `/<PRD>` |
|---|---|
| Not started, whatever it starts from, and after Start until its worktree is ready | Start page |
| At the early or final review, including while feedback is worked in, or the review is refreshed after it or after **Recheck the documents** | Start page |
| Anything else from Start to the merge and after | Run page |
| Its folder is missing, or Kiln is exiting | Those pages, as today |

The start page keeps everything it shows until the worktree is ready: the documents a reset read again last until then, and so do the start's choices from source material or begun requirements.

The shared parts named in AC-SAME-02 are one component each. A part takes its data from the snapshot and is told only where it stands, never how the run started, so two pages can't drift apart. The per-state screens and the parts only they used are removed.

### Tabs, Addresses and Going Back (AC-START-02, AC-BACK-01)

- `?tab=plan|models|settings|review` names the open tab. Without it the page opens the tab AC-START-02 gives. A tab the state doesn't have opens the default one.
- When the PRD's state moves it from the start page to the run page or back, as at Start or when a review arrives, the page drops `?tab=` without a step in the browser's history and opens the new page's default tab. The address still decides on a reload, a link, and Back or Forward. A snapshot that doesn't change which page shows never moves the person's tab.
- `/<PRD>/phase/<key>` stays the session page's address, for a stage, a phase, an audit, the preflight, the pull request, a merge, or the push of new phases' plan. `?line=` opens its output at a message, and `&session=` names the earlier session of that work the message is in, when the latest one never began.
- `/<PRD>/model-defaults` is Model defaults.
- Each page and each tab pressed is one step in the browser's history. A section opened, an editor opened or a card expanded is not. When a page gives way to another without a press, as when the work of a session page is gone, the new page opens at its top.
- The address of a phase that its session split shows the first of its parts, which that session is then the session of, however often it was split.
- One control draws the way back on every page. It goes to a fixed place, so it also works on a page opened from a link: a PRD's pages lead to All work, the session page to the run, and Model defaults to the PRD's Models tab.

### Layout and Phone Width (AC-NOW-03, AC-SAME-03, AC-START-01)

- From 960 pixels of window width the pages have two columns, and one below that. On the start page the right column stays in place as the page scrolls, and scrolls by itself when the start card and the accounts are taller than the window, so neither hides the other. In one column the start card follows the bar and comes before the tabs, and the accounts come after them.
- The models table and the cards change shape by the width of their own container, which is what AC-MODELS-05 asks for and what lets two cards sit side by side beside the accounts.
- On the run page the order in one column is the bar, the cards, the accounts, the tabs.
- Cards that stand beside each other are set closer than the large card and cut the last message at four lines, so that both show to its end at 1,280 by 900 also with a title of three lines, a strip or steps that wrap, and the notice of a phase added to the plan.
- From 960 pixels, notices stand beside the way back rather than under it, so that a notice of a line or two takes no height from the cards.
- A shortened text carries its full text in the same control: pressing it opens the rest in place. The four kinds in AC-SAME-03 are the only uses of that control. The one exception is a last message over 8,000 characters, which the snapshot doesn't carry whole: pressing it opens the session page at that message. A stopped card's last lines of output open the same way, line by line, and when lines are left out a link opens the session page at the first one shown.
- So that what is cut can be opened, Kiln keeps a command's label and `gh`'s answer in a failed check whole, and only the page cuts them. It keeps a person's feedback in a stop's list whole too, and the page never cuts it.
- What the person sent (feedback in the Review tab, under a stage's card and in a stop's list, replies Kiln kept unsent, and messages whose delivery needs checking) stands in one shared control that holds all the text, grows to ten and a half lines and then scrolls inside itself. It can be reached with the keyboard only while it scrolls. The page scrolls on when the box reaches its end. Among the session page's output, messages stand in its own scrolling region, so they have no box there.

### When the Connection Is Lost

The page keeps its arrangement, its open tab and the last snapshot, with today's banner directly under the header. It can't tell whether Kiln closed or went on without it, so it claims neither:

- **Time.** Clocks and countdowns stop at the last update, and nothing spins.
- **States.** In the header, the marker, the cards and the plan, a state that can move on by itself (running, pausing, waiting for usage, starting or next, merging) reads "Last known: " and its name, never **Now**. A stop, a review, a pause, interrupted work and finished work keep their words.
- **Controls.** Every control that needs Kiln stays in place and can't be pressed. Tabs, sections and ways back still work.
- **Text.** Unsent messages, replies and feedback stay in their fields. A usage threshold not yet saved goes back to the saved one, as today.
- **Terminal commands.** Where a card, the Review tab or the session page had a command, it says "Reconnect to see this command.", since a second session on the same conversation could collide with Kiln's. Only where `kiln status` gives that command (§Command Line: a stop, a pause, a waiting review or pull request) does it go on: "If Kiln is closed, `kiln status <PRD-path>` gives it." The PRD's real path is filled in, as in the other commands the page shows.

The first snapshot after reconnecting restores everything.

### What Today's Pages Hold (AC-KEEP-01)

The PRD's table is the contract for where each thing goes. Each moves with its component and its words, with the new names AC-KEEP-01 asks for. Where a component exists on a page this change doesn't rebuild, it is shared and not copied.

**A stopped phase's note** on where its work is shows as today, except that its part about marking the phase done shows only once that choice is offered (AC-WAIVE-01).

**Early merges** are one part. From Start on it shows whenever today's rule shows it, so merges already made stay in view after **Allow early merges** is switched off. It stands under that row until the moment the pull request is open (§Rows and When They Can Change), then under the pull request, or under the merge's card when the run completed without one. In the run that builds accepted new phases it stands under the row again. A problem that stops work is also in the list on that work's card.

**The request to allow an early merge** stands on the card of the work that asks, for the repositories it asks about. Kiln knows that a stop asks in three ways (`early-merge-request.ts`): its phase document has an `**Early merge:**` line, it recorded a merge that no permission covers, or its session's question or last message names the branch, a merge or deployment, and approval. A repository allowed for the whole branch before the stop is left out, since that isn't what the work lacks. One allowed since stays and reads **Authorized**.

**The start's name.** Words elsewhere that say how to start a run name the button its start page has, from the same table (`startButtonOf`).

**Delivery history** shows once the run is complete, as today, also while its pull request waits, merges or its merge has stopped. It stands after **Closing audits** and **For you**, wherever **For you** is, and before **Earlier deliveries**. When the run completed without a pull request, it stands under the merge's card. When accepted new phases start their run it goes, and its links are in **Earlier deliveries**, as today.

**Earlier deliveries** show whenever the PRD has an earlier run, as today, including one set up again from the Folder missing page. While new phases are only offered, the finished run's pull request is open or merged, so they stand under it, after the offer. Once the new run starts they stand below the tabs, whichever tab is open, until its pull request is open. Then they stand under the pull request, or under the merge's card when the run completed without one. **Reset Kiln for this PRD** stays below them. The Folder missing page keeps them where they are. The session page doesn't show them.

## The Start Page

### The Start Card (AC-START-04, AC-START-05, AC-START-06, AC-START-07)

Superseded in part by: `docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md`, §The Start Card (the repositories line, and each need's link).

The snapshot gives the card everything it says:

- **What it starts from**, which selects the heading and the button from AC-START-04's table.
- **A summary**: how the models stand and how many changes the Models tab has, then the settings lines in the order the PRD lists them. After a Start that failed, the plan that Start read is dropped with it, and the figures come from the documents again. A change is what that tab's line counts as different. A model chosen on a plan row isn't counted. The words for phases at once are the ones the button over the run's cards uses.
- **What was checked**, for finished documents: the counts and the list of documents. When some phases are already built on the branch, a line says how many and which phase is first.
- **What holds it**: a list, each with its text and what settles it, which is a control on the card or a link to the tab that has it. The engine builds the list from the checks that refuse a start today and a saved-settings file it can't read, and Start is refused with the same list. An agent that isn't ready or charges to accept is listed at the final review also while the phase plan is missing or can't be read. At both reviews, a feature branch with commits on origin that its worktree lacks is listed for each repository, since leaving the review pushes that branch. Early merges agreed for a repository the plan no longer names are dropped whenever the checks are read and pass, never while the plan can't be read, so they never hold a start the card doesn't explain. Except while feedback is worked in or the review is refreshed (§The Review Tab), an empty list is the only thing that enables the button.
- **Start anyway** takes the button's place when what the page drew has changed, as today.
- **Where the documents stand and what was checked** follow the starting point chosen in Settings. With an existing branch, that branch's plan names the repositories checked, not the checkout's, and every problem found with the branch is listed. Documents that only an unmerged branch holds are counted from that branch.
- **Where Kiln stops** names the phases that need the person there and those that stop for an early merge that isn't allowed, from the same function the Settings tab uses. With early merges allowed, that is each phase that merges into a repository or branch the permission doesn't cover.
- **What Kiln may merge into** names every repository's base branch from the plan, also while Kiln is still setting the run up.
- **Check again** is what every hold on the card tells the person to press once they have fixed it. None says to reload the page. It reads the checkout and its documents again, on a page `kiln run` opened as after a reset, finds an agent installed since Kiln opened, and makes the requirements record a failed first read left out.

The list of what Kiln may do leaves the pages AC-START-05 names. The Folder missing page keeps its own (AC-KEEP-01), and the README keeps one (AC-GUIDE-01). What is recorded as authorized at Start doesn't change.

### Every Choice Before Anything Runs (AC-START-03)

A start from source material now takes the same settings as a start from finished documents. They are saved in the PRD's draft and fixed at Start:

- **Base branch, worktree and branch.** A new branch is cut from the local tip of the chosen base branch. An existing branch is used as a finished-documents start uses one, with the source folder in the PRD folder's place. For a planned PRD the source folder is its initiative's folder. An existing branch that already holds a PRD written from the material can't be used: the branch field says so, and that holds the start.
- **The same source material.** Kiln reads the source material at the shared branch's local tip, and the page shows that commit. The source folder at the start commit must be identical to it, compared by Git tree. For a PRD begun by hand, another base's copy of the PRD's folder is compared with the shared branch's in the same way. If it differs or is missing, the base field for a new branch, or the branch field for an existing one, says so, names the shared branch to bring it up to date with, and holds the start. Start compares again, then records the start commit as the run's origin. Only the PRD's repository holds the material, so only its start commit is compared.
- **Merge automatically** and **Allow early merges**, asked for as §Letting Kiln Merge says.
- **Phases at once, extra steps and audit limits**, used when the build starts. The final review shows them again and they can be changed there.

### The Review Tab (AC-REVIEW-01, AC-REVIEW-02)

Superseded in part by: `docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md`, §The Start Card (while feedback is worked in, the card also says what the repositories need, which doesn't hold its button).

The review's links, open assumptions and time come from today's review facts. The command is the one §Terminal Commands gives a waiting review, and **Recheck the documents** is unchanged.

Feedback keeps its route, its queue and its choice of what comes next. Every field that sends feedback at a review has that choice: the Review tab, the card of a session that refreshes the review, and the session page. When feedback sends the PRD back to an earlier stage, the choice to start the build is dropped at once, also while the run is paused or held for exit, and the final review is planned again. The card of the session working it in is the run page's card. Meanwhile the start card stays, its heading and summary unchanged, and its button follows the choice:

| Review | Comes next | The button | Under it |
|---|---|---|---|
| Early | The technical design | **Continues when your feedback is in**, can't be pressed | You can change the settings until then. |
| Early | This review again | **Continue to the technical design**, can't be pressed | You see this review again once your feedback is in. |
| Final | This review again | **Start when my feedback is in**, which changes the choice to the build | |
| Final | The build | **Starts when your feedback is in**, can't be pressed | You can change the settings until then. |

At the final review, the link beside what was sent changes the choice back. At the early review nothing changes it. The checks that hold a start are read once the feedback is in, so until then only the refinement tick, where it is asked for, holds the final review's button. A refresh that follows feedback is part of working it in.

When **Recheck the documents** finds a page out of date, a session refreshes it. Its card stands in the Review tab as a feedback session's does, also when it stops, and the feedback form is away until Kiln waits at the review again. The command's place says when it shows again (AC-SESSION-03). The start card stays, and its button keeps its words and can't be pressed. Under it stands:

- At the early review: "Kiln goes on to the technical design once the review is refreshed. You can change the settings until then."
- At the final review: "You see this review again once it is refreshed."

Feedback sent from the card or with `kiln feedback` meanwhile is worked in next, and the choice of what comes next, the button and the line under it follow the table above from then on, as they do for a reply to a refresh that stopped. A pause between the final review's feedback and the build keeps the choice, and the feedback field. With nothing out of date no session runs: the early review goes on at once, and the final review stays and reads its checks again.

## Settings

### Rows and When They Can Change (AC-SETTINGS-01)

Superseded in part by: `docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md`, §What the Person Can Change (base branches and the offer to bring an existing branch up to date stay open at the final review and while its feedback is worked in).

The settings function returns the rows in the PRD's order. Each has a key, a value, its choices, whether it can change and the reason it can't. It uses these moments, each read from the record:

| Moment | Is reached when |
|---|---|
| The PRD's refinement is done | A stage's report gives `prd_refined`, the early review has been held, or the run starts from finished documents or goes on after an earlier one |
| The run starts | Start is recorded |
| The build is over | The session that opens the final pull request has started, or the run completed without one |
| The pull request is open | Its session's done check has passed, or the run completed without one |
| The merge starts | The merge session has started, GitHub shows every pull request merged, or the run completed without one |

A session has started once its agent's process has run. The rows are closed while Kiln is launching it. If the launch ends before that, because the agent is signed out, the model isn't offered, billing holds it, the folder isn't ready or the agent can't be run, the moment hasn't been reached: the rows open again, and **Check again** launches on the choices as they then stand.

Once reached, a moment stays reached for the rest of the run:

- A merge that stopped, waited for usage or was interrupted goes on in the same session, on the model it began with. That one session covers every pull request.
- When the pull request's check sends the run back to an audit, the build still counts as over.
- The audit limits are fixed when the pull request session starts, so a limit changed after a refused launch counts.

While a delivered PRD offers new phases, the rows are judged as for the run it would start:

| Can change | Fixed |
|---|---|
| Final pull request, phases at once, extra steps, both audit limits, resume after a limit, keep awake | Early review; Branch, which the offer's **Start from** decides, or, where the offer has none, the new branch from the base that the new phases start on; Allow early merges, while the offer's own authorization of early merges stays |
| On Models: Preflight, the three kinds of phase, Audits, Final pull request | On Models: the two Requirements rows |

- An audit limit can go down to 0, since the new execution counts its loops from zero.
- Accepting the offer fixes every row until the new run starts or a new offer replaces this one. If the offer goes, the rows close: a setting keeps what was changed, and the Models tab follows §Rows That Are Over.
- A plan that must be pushed first is pushed on the Final pull request row's choice. The rule above for a launch holds for that session too: the rows open again if its agent's process never ran, and otherwise it goes on in the same session, on the model it began with.
- A change made here never makes the acceptance refuse as a changed plan, and never voids an early merge already authorized. The offer is bound to the branch, the bases and the folders, and the other settings are read when it is accepted.

**A Start that failed partway** has already fixed the branch and the folders, but not the run. The Branch row can still change while some repository's base can. It keeps **Work on** and the fields it fixed in their place, turned off, with the reason **Set when Kiln made the branch**. Once every base is fixed too, the whole row is.

A change to a fixed row is refused with `setting_fixed` and the row's reason, whether it comes from a page or from a script. An audit limit below the loops already run is refused with its field's error, as today. A change that is accepted is an instruction in the journal, as today.

### Letting Kiln Merge (AC-SETTINGS-04)

Superseded in part by: `docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md`, §Permissions to Merge (the questions name the chosen base branches, and at the final review the check above takes the place of the read every 30 seconds).

Both switches ask in place, under their row, and nothing is saved until the person agrees. The question's repositories and base branches come from the engine.

Before the phases are planned, Kiln knows only the PRD's own repository, and **Allow early merges** agreed to then covers that one. From the moment the requirements are finished and the phases planned until the build starts, both questions also list each repository the plan names that isn't set up yet, found as the start checks find it and again whenever the plan's names change or Kiln is reopened, with the base branch Kiln would use when it adds it: `develop`, or the default branch where there is none.

- With **Allow early merges** already on, its row names each listed repository that isn't covered and offers the same question for those. Agreeing saves a permission for exactly the repositories and base branches the question named, and keeps those already given.
- A repository whose checkout or base branch Kiln can't read is named as not covered, without a branch, and isn't in what the person agrees to. The same holds for one whose checkout Kiln can't use, before Start too, and for one the offered new phases name that Kiln would still ask about.
- A repository whose base branch couldn't be read is read again every 30 seconds until it can be. The list stays as last read while the plan can't be read.
- A repository that is later added on a base branch other than the one named isn't covered.
- A permission from an older save that is limited to one environment counts as covering its branch, so the row never offers to widen it.
- Once the build starts, the question for **Allow early merges** covers the repositories set up by then. A phase that needs a merge into one that isn't covered stops and asks, as today.

**Merge automatically** is one permission for the run's pull requests, whichever repositories they are in. Its question names every repository the plan names, during the build too, whether or not it is set up yet (`automaticOnly` marks those the early merges' question then leaves out), with a repository Kiln can't read shown without a branch, and its row names each base branch once the repositories are known.

### Phases at Once (AC-SETTINGS-02, AC-SETTINGS-03, AC-PARALLEL-01)

One control serves the Settings tab and the button over the cards, and both write the same setting. Kiln Parallel Phases' estimate gives the figures for 2 and 3, and now says what they were worked out from:

| Basis | When | What it is worked out from |
|---|---|---|
| At best | The phases aren't planned | Six phases of which none waits for another |
| Remaining | Phases are left to start | The phases that haven't started, with those already started counted as done |
| Whole plan | None are left to start | Every phase of the plan |

While a delivered PRD offers new phases, the offered ones are the phases left to start, read from the plan the offer keeps, as the settings rows are judged for the run it would start (§Rows and When They Can Change).

All three go through the same function, so the at-best line can't promise what the estimate would not. For the phases themselves, the time is worded as the saving, in AC-EST-02's steps. At best, it is worded as the time that is left: the groups over the phases, which is a half for 2 and a third for 3. An estimate that finds no two phases together gives **No change**. The diagram draws the order the estimate produced.

## The Person's Defaults

### What Is Saved and Who Follows It (AC-DEFAULTS-01, AC-DEFAULTS-02, AC-DEFAULTS-03, AC-DEFAULTS-04)

Saved settings are the early review, phases at once, each audit limit of 1 or more, resuming after a usage limit and keeping the computer awake. Until the file exists, a value comes from what Kiln ships.

**Settings.** A PRD that hasn't started and has no settings of its own reads the saved values each time its page is drawn, and once more at Start, which fixes them in its record. The first change to a row that can be saved reads the saved values again and copies the whole tab into the record and marks the PRD as having its own settings. A change to anything AC-DEFAULTS-04 lists never sets the mark. The mark goes when the PRD follows again. After Start it decides nothing, since saved settings no longer reach the run.

**Models.** The saved models and each PRD's own models stay as they are stored today, including that a PRD follows the saved ones until it has its own. Models saved for a skill stay in `model-defaults.json` under `skills`, and the two default buttons neither write nor clear them. A model chosen on a plan row stays in the run's record, and saving as the defaults, going back and the comparison never read or write it.

**What counts as different.** Only what can be saved counts.

- A row that can still change is different when its value isn't the saved one, whether the person changed it here or the defaults changed since.
- A row that can't is different only if it is also in the list of rows the person changed on this PRD. That list is kept with the PRD's settings, and with its own models. A row leaves it when the person sets it back to the saved value, and saving or going back empties it.
- On the Models tab, how models are picked, the one model, the fallback setting and the thresholds count as rows. What the tab hides stays out, as today, and so does the mark of a provider the table doesn't name. Under **One for everything**, apart from that choice itself, only the one model is compared.

**When a PRD follows again.** Once nothing on the tab is different, the PRD's own model file is removed, or its settings mark and list are cleared. Kiln checks after each change, save or going back on that PRD, and, for each tab, when a row of its own becomes over: for a row a launch had held, once that session runs, and before Start, once the documents alone put requirements work behind the PRD, also while Kiln was closed. A change to a setting no default holds sets it off too, and so does an offer of new phases going away. A change to the saved defaults made elsewhere doesn't. So a row that is over and wasn't changed here never keeps a PRD from following, and still shows what it ran with. `kiln model-defaults … --prd` uses the same test.

**Save as my defaults** writes every different row, including one that differs only because the defaults changed since, so the defaults become what the tab shows. It leaves the saved values of rows that are over and weren't changed here. The PRD follows again afterwards. **Go back to my defaults** sets every row that can still change to its saved value, and sets an audit limit of 0 to the saved number, or 4. An audit limit whose saved value is below the loops already run goes to that number of loops, the lowest allowed, so that row still counts as different. Both need the revision the page was drawn from and answer a conflict with the current values, as saving models does today. For settings, the file is written first and the PRD's record second. Before the first write the record notes the file's revision, `savingSettingsOver`. A record that still has the note when it loads was closed on during a save: if the file's revision has changed since, the file was written, and the mark and the list are cleared as the save would have. Without the note, a file that came to match the PRD changes nothing on load. For models, both files are written in today's one transaction.

**An audit limit of 0** is kept on its PRD. It neither sets the mark nor is written to the file, and **Save as my defaults** doesn't appear for it alone. **Go back to my defaults** doesn't either, since nothing that can be saved differs. When it appears for another row, it turns the audit back on.

**A saved-settings file that can't be read** is said on the Settings tab and the start card, with its path. It holds the start of a PRD that follows it, because a run must not start on settings the person didn't choose. The hold goes when the file is fixed, when the person presses the card's control that replaces it with the values Kiln ships, or when the PRD gets settings of its own. The tab shows the values Kiln ships until then. A file written by a newer Kiln is never replaced; the line says to update Kiln, as Model defaults does today. A run under way isn't affected.

### The Line at the Top of a Tab

The snapshot gives each tab's standing as one of `defaults`, `own` or `closed`, with whether the merge has started, and whether each of the two buttons applies. While new phases are offered it is `defaults` or `own`, never `closed`; once they are accepted it is `closed`, since their rows are fixed until the new run starts. It is `own` when a row counts as different, or when a setting AC-DEFAULTS-04 lists isn't as every new PRD starts. Branch doesn't count. The two buttons follow only what can be saved, so the line can read "Saved for this PRD only." with neither button. "Saved as your defaults." is the page's answer to its own press. It lasts until a reload, any change to the tab wherever it was made, something differing again, or the pull request opening.

## Models

### The Tab and Its Editor (AC-MODELS-01, AC-MODELS-02, AC-MODELS-03, AC-MODELS-05, AC-PLAN-02)

The table, the mode, the fallback rule and the marks are today's per-PRD models, drawn in one component that the Models tab, Model defaults and Folder missing share. The marks it shows are the ones AC-MODELS-01 gives. Groups and names change in the wording only: saved files and command-line names for the rows stay the same.

- The editor is one component for a table cell and a plan row. It saves when AC-DEFAULTS-01 says.
- On a requirements stage's row the editor also has the tick **Use this for {skill} on every PRD**, under the effort. **Next stage** and every other row have none.
  - It is ticked when the model shown is the one saved for that skill, and can't be pressed until a Cursor CLI model is picked.
  - Ticking it saves that model for the skill at once, and the row follows it, as today. Unticking it removes the skill's saved choice, as `kiln model-defaults forget` does, and keeps the model on this PRD.
  - A pick is always for this PRD only. One made while the box is ticked leaves the saved choice alone and unticks it.
  - A row on the model saved for its skill also has **Use the model from the Models tab**. It puts the row back on its kind of work's model, on this PRD alone, and leaves the saved choice alone.
- Preflight, the audits and the final pull request can each have a choice made on the plan, which the PRD's record holds ahead of the tab's row.
  - A save for one PRD that names the row's first choice, even the one shown, also sets that entry to `"default"`. The entry isn't deleted, because a choice kept from an older Kiln would then apply again.
  - It keeps the order of writes and the refusals of today's Audits rule. `kiln model-defaults set --row … --prd` and `restore --prd` follow it.
  - Fallbacks, the mode, the one model and the two default buttons leave the entry alone.
- A provider the row already uses is shown as AC-MODELS-02 says. The engine refuses a row that names one provider twice.
- For each row and provider, the snapshot gives the model and effort to start on. For Claude Code and Codex this is read from the defaults Kiln ships for that row, so a change to those defaults changes both. For the other two it gives what they start on today.

### Rows That Are Over (AC-MODELS-04)

A row is over when no work that can still run would use it. That includes work the person can still ask for: feedback at a review keeps the two Requirements rows open until the build starts. Those two are kinds of work and never depend on the requirements plan. For finished documents both are over from the first page, and Start saves their choices. In a run that goes on after an earlier one, both are over from its start with the choices already saved for them, and every other row is open. The three kinds of phase and Audits are over when the build is, and the Final pull request row once the merge starts. Preflight is over once the latest one has reported ready or was marked done, or the build is over, and opens again while its plan row is one that hasn't started (§The Plan). It is also over once the run starts when no installed agent's method has a build preflight, since none can run. On the Folder missing page it follows the start chosen there: one from the base branch is a new run, so the row is open as before any start, and one from the existing branch goes on as **Resume Kiln** does. The Final pull request row says **Running now** until the pull requests are merged, also while the merge is stopped or waiting, and then **Done**.

When a row becomes over, the engine saves the choices in force at that moment, and the row shows those from then on. They are the tab's own; the plan row shows what the work ran on. Later changes to the saved models don't rewrite what a PRD ran with. The rows a launch closes until its agent's process runs have no choices saved yet, so a save that would change them, such as **Go back to my defaults**, first saves what they hold. A row that opens again shows the choices now in force. While a delivered PRD offers new phases, the ones saved when it was over stay until the new run starts, and show again if the offer goes.

How models are picked, the one model, the fallback setting and the marks can be changed until every row of the tab is over. They then close, and are saved and shown, by the same rules as the rows, and open again with the first row that does.

### Model Defaults (AC-MODELS-06)

What the page shows and saves, and where links to change one PRD's models lead, are in AC-MODELS-06. The switch to one PRD goes: a PRD's own models are read and saved through the same route from its Models tab.

## The Plan (AC-PLAN-01, AC-PLAN-02, AC-PLAN-03, AC-PLAN-04, AC-PLAN-05)

The engine publishes four sections, each with its rows, whether it is done and the time it took. A row has a key, a title, a state, what it runs on, whether that can change, a note and the session it opens.

Where the Requirements rows come from depends on the run. Their count is the section's rows, with reviews counted and feedback sessions left out.

| The run | Its Requirements rows |
|---|---|
| Has requirements stages | The stages that ran and the plan's entries ahead. With no plan, the stages that ran and **Next stage**, with today's words for a plan being read, unread or unreadable. Once the build starts, only the stages that ran and those marked **Done before Kiln**, from the record |
| Starts from finished documents | Until Start, the plan already saved for the installed method, found by the home screen's lookup, which tries the fallbacks too and is made again when a plan is saved, with Kiln's review rows. With none saved, one row, **Requirements**. Start saves the rows, and the page draws the saved ones from then on. No session is started to read a plan, and no plan notice or way to read it again shows |
| Goes on after an earlier run, with new phases or from the base branch on the Folder missing page | The rows of the latest earlier run that has any, read from the record Kiln keeps of that run, with what each ran on, its time and its session. When none has any, or that record can't be read, the one row |
| Was started from finished documents by an earlier Kiln | The one row, with no lookup |

- **Requirements begun by hand.** Kiln can't tell from the files which stages are behind the PRD, so until the first report nothing is marked done, and the running row is **Next stage**, which has no number and isn't counted.
  - The first report counts whichever session gives it, a feedback session's included.
  - The method's plan can list one stage twice, as it does the technical design overview. A stage that ran is matched to the next such entry after what already ran. For the first report, whose place isn't known yet, it is the entry that leaves the fewest between what ran and what the report says comes next.
  - The entries that report passes without running stay as rows marked **Done before Kiln**, in the plan's order around the stage that ran, with no **Change** and no session. When the report puts the PRD back before the stage that ran, only the entries before the one that comes next are passed. The early review is one of them when the PRD already has a technical design, since Kiln then doesn't stop there.
  - If the plan is read only after that report, the entries before the first stage Kiln ran are saved then, or those before the stage that comes next when it ran none.
  - This holds only for a PRD written before the run started, by hand or before a reset, which Start records. In any other run, a stage passed over was never done before Kiln.
  - The count and a stage's number use all these rows. Entries passed later in the run drop out, as today.
- **The method plan's own review entry** has its row, and stays ahead until that review is made, also while the run is held before it. Made again, it stays one row, also once the build has started.
- **A stage the plan lists twice** keeps one row for each entry when the plan is read while it runs.
- **Waits for you** marks only a review Kiln will stop at: not a final review made again with the build to follow, unless the refinement still has to be confirmed, and not an early review that is only refreshed. A final review passed once is planned again, and stops counting as done, when its feedback sent the PRD back to a stage. So does an early review, while the design isn't written: it has **Waits for you** when Kiln stops there again, and no mark when it is only refreshed.
- **A review** is one row, however often it is refreshed. A refresh puts that row in progress again, and it opens the latest session.
- **What it runs on** is the started session's route, or for a row that hasn't started the route the launch would choose now. For the next phase the schedule's forecast already takes usage into account, so a fallback shows there and only there. While the final review is made or its feedback worked in, that is the build's first phase. A session that ended before its first answer goes on in its own conversation, so its row keeps that session's choice, and **Change** there says why it can't.
- **What it waits for** is the schedule's reason for that phase. The schedule is asked as soon as the phases are planned, with nothing in progress. It is given what holds the run, so before the build too each phase says that a pause, an exit or **Resume Kiln** holds it. A preflight that stopped, is paused or waits for usage holds every phase, which then says it comes after the preflight. A finished run that is working again asks the schedule as any run does, and its final pull request has **Waits for you**. Once **One at a time** is chosen with several still in progress, whatever hasn't started waits for all of them.
- **Next** goes to the row Kiln starts next, in any section. Among the phases that is only one the schedule would start when a place frees. No row has it while anything holds the run, or while everything in progress needs the person.
- **Preflight** has the one row AC-PLAN-01 gives it, at the final review too when every phase is closed or no phase plan exists yet. It shows the latest preflight by when it started, and its session page lists the sessions of them all. While another is due, or going on from a pause or a restart would run one, the row is one that hasn't started: it shows the model the next one would use, with **Change**, and while the run is held, beside work that needs the person too, it says that it waits for the person to resume.
- **The audits still planned** are the ones the audit workflow would run next, by the limits as they are now. A test audit that goes on with its own fixes is named as that session will be, not as a new loop, here and in the bar.
- **An audit's phases** are rows below the audit that added them, a split one as its sub-phases. The recorded plan doesn't say who added a phase, so the engine takes it from this execution's audits and hands it to the run view: the phases named in the audit's result, whether Kiln accepted that result or the audit was marked done. Until an audit has a result, they are the phases the plan holds beyond the audit's first snapshot, so they never show under Phases first. Every other phase is a row of Phases, whatever its document says: one from an earlier run, from an audit done by hand, or from feedback.
- **Push the plan** is a row of Phases when accepted new phases need it. It stands last until the new run starts, then before the first added phase. While its agent's process never ran it has **Change**, which changes the Final pull request row's choice, and it counts as next work with the phases Kiln starts once it is pushed.
- **Work that is over** counts as done wherever it is counted: a phase skipped by a waiver, one closed in an earlier run, and a split phase whose sub-phases are all over. A stage marked done without a report Kiln could use keeps its row, and a row whose check was waived says so as soon as it is done, also while the run waits at that review.
- **The merge row** covers the pull request's session and the merge's. Its session link opens the latest of them, and the session page links to the other.

The page opens the sections AC-PLAN-01 says, and keeps a person's own opening or closing for as long as the page is open.

### A Phase's Summary (AC-PLAN-05)

The page asks for a phase's document when **Summary** is pressed, and again each time it is opened. The snapshot and the record don't carry it: few people open it, a snapshot goes out on every change, and a saved copy would fall behind a document a phase edits as it works. Runs started by an earlier Kiln have it too. While the connection is lost, a closed **Summary** is disabled and an open one can still be closed.

The engine reads the document where the plan it shows comes from:

| The run | Where the document is read |
|---|---|
| Not started | The documents the start checks or the chosen branch's preview read, or the checkout |
| The phase has started and isn't done | Where it works, its own folder or the PRD's worktree, then as below |
| Phases in parallel | The commit the plan was last read at |
| Any other run under way or finished | The PRD's worktree, or the documents Kiln last saved once the worktree is removed |

The card and the row share one button and one text. The document is drawn as Markdown with its HTML shown as text. A link to another file is drawn as its words, because the page has no address for it, and so is an image, which the page's security policy refuses. The page has one panel, outside its cards and rows, so it stays open when the phase finishes or its section closes. It is the browser's own modal dialog, which keeps the focus in it, closes on Escape and gives the focus back.

## Work in Progress

### One Card (AC-NOW-01, AC-NOW-02, AC-STOP-01, AC-STOP-05, AC-PARALLEL-02)

Every piece of work in progress has one card, whatever kind it is. Work is in progress from the moment Kiln chooses it until its check has passed. In place of what the agent is doing, the card says **Kiln is getting this ready** before the session starts and **Kiln is checking the work** after it ends.

When nothing is in progress and nothing waits for the person, the next work has the card, in state next. The next work is the first plan row that isn't done, as the home screen names it. While the run is paused or waits for **Resume Kiln**, a preflight that would run first is passed over, and the work after it is the next work. What its card says is the first of these that applies:

1. While the run waits for **Resume Kiln**, that the work starts once the person presses it.
2. While the run is paused, why nothing is running, with **Resume**.
3. **Kiln starts this next**, or that Kiln is reading the plan again or is exiting after the current step.

In the first and third, the card has no controls apart from a stage's feedback field. While other work is in progress, only the heading over the cards names what is next.

When a person accepts new phases whose plan must be pushed first, the push is work in progress like the merge. Its card stands above the merge's, which stays, and goes once the plan is pushed. Checking for new phases and preparing the workspace run no session and have no card. They show in the offer's place, with today's words and **Retry preparation**.

A card's state is one of next, running, pausing, paused, needs you, waiting for usage, interrupted, waiting for the merge, merging and merged. The state picks what stands in the card's middle and which controls it has. The strip, the last message and the steps stand in the same place in all of them. A phase's steps are today's. A stage names its skill in their place.

A preflight that runs again while phases keep their places has its own card, before theirs, from its launch until it is done: also while it needs the person, waits for usage or was interrupted. The page draws the large form for one card and the compact form when there are more. The heading over the cards (AC-PARALLEL-02) comes from the schedule. It names a preflight that comes before phases, and says that they wait for it. While the home screen's exit holds a run with nothing in progress, it says that nothing new starts.

A finished run that works again, because a phase opened or its delivery has to be confirmed again, is not a delivered one: the snapshot says so (`feature.workingAgain`), and its cards, heading, plan and bar are those of a run under way.

### What the Agent Said and Is Doing

Each output reader reports three facts for its live session:

- **The last message**: the text of the agent's last message to the person and its time. Subagents' messages don't count, and neither does any text Claude Code writes in the agent's place, such as its notice that a limit is used up or an API error. The session page shows that text as an error.
- **What it is running**: a verb, a target and when it started, from the moment the agent announces it until its result arrives. With several open, it is the one open longest. With none, while its session runs, the card says the agent is thinking.
- **The last three actions** that have ended, with their times.

The verbs are Run, Read, Edit, Search, Agent and Skill. Any other tool shows its own name. One table maps each agent's tool names to them. The target is the command, the path within the worktree, or the name of the skill or agent. Command output is never one of these facts.

The engine holds them, so a reload loses nothing. After Kiln is reopened, the last message comes from the session's saved output. A session that said nothing and then stopped, also over its agent, shows its last lines of output. They are published at most once a second for each session.

### A Session's Question (AC-STOP-01)

Kiln's instructions to a stage, a phase, an audit, the pull request session, the merge and the push of new phases' plan gain one paragraph from a shared template. It says: when you stop because you need an answer from the person, put the question, and nothing else, in a block fenced as `kiln-question` in your final message. It takes the place of the lines in today's instructions that send such a question to the final message as plain text. The instructions for resuming and for a reply carry it too. A stage and a feedback session still end with their `kiln-report` block, so the question goes before it.

When a session's run ends on its own and Kiln records a stop from that end, Kiln reads that run's own final message, never an earlier run's. If it holds exactly one such block and that block isn't empty, its text is saved with the stop as the question. The card shows a saved question in place of the list of what is missing, and the message without the block. A recheck keeps the question: once the stop's latest check was asked for by the person and either still found something missing or couldn't finish, the list stands below it, with the reason above the list when it couldn't finish.

A question asked through the agent's own question tool counts too, when it is what ended the run. On Codex and Cursor CLI it is Kiln that ends the run at the question, and on Codex the run is then recorded as interrupted. Both still count as ending on their own.

- Each reader gives the question's text and its options, numbered, from the tool's own request: all the questions of the last request, in order. That is saved as the stop's question. If the final message also holds a well-formed block, the block is saved instead.
- A request with no question text Kiln can read saves none, and the card shows the list.
- A last message that only repeats the question isn't shown again, nor is the sentence Kiln writes for Cursor CLI.
- The person answers with **Resume** and a reply, or in the terminal, as at any stop.
- A Codex approval request is declined and stops nothing, so it is never a question. A request Kiln doesn't know stops the run and isn't one either: the card keeps today's line naming it, above the list. **Codex conversation details** stay on the session page.

Any other stop saves no question and shows the list, as does a billing hold. A **Resume** that couldn't start is one: the earlier message, with its question, is then still the agent's last message. A new session's instructions still carry the question, because one asked through the agent's tool is in no message.

A session that ended while Kiln can't tell whether its last message arrived still saves its question, its list and its usage limit. The hold keeps that work for the person, so it never waits for the limit by itself.

The session that prepares a phase's prerequisites is read the same way, also when Kiln closed before it recorded that session's end.

A question changes nothing else: whether the work is done is decided by the same checks, and work that passes them carries on. The preflight reports its items in its own form, so it doesn't get the paragraph and never saves a question: one that ends on its question tool without a report counts as no report, and the run goes on, as today.

### What a Stop Lacks

The list is the failed rows of the stop's latest check, each worded as what is missing with today's facts beneath it. When a session couldn't be started, the reason stands above the list, as today. A phase that built nothing lists only the rows that give the stop's own reason until a person has the checks run (AC-CASE-03 in Kiln Run Restart), and a launch that failed after an earlier conversation gives that conversation's last message (AC-CASE-04 there). A plan or readiness problem saved on work that is already done is headed by the step it holds up, such as the next audit. **Check again** runs today's recheck and says when it ran and whether anything changed. A finished phase whose own folder Kiln has removed is checked against the commit it finished at. **Resume** with an empty field resumes, and with text sends a reply, as today. The card draws **Resume**, the reply and **Check again** only where AC-STOP-01 says. Any other choice a stop offers, such as today's **Start again** or the reply that goes to a new session, stands below these two ways on.

**A stop at a usage limit** has today's sentence, reset line and "refused it again" line above the list, whenever the stop carries a limit. The list stays: it is what is left for someone finishing by hand. For a stage or a preflight, which have no check until their session ends, it says the agent reached its usage limit. A limit that ends a phase while Kiln still prepares its prerequisites, or a preflight that then stops on its safety check, is on the stop too. The limit is the one of the account the session ran on, though the work may since run on another agent. When that agent's limit is used up as well, the page gives its reset. With no reset time there is no reset line. The line beside **Resume** when the account is still at its limit stays. Each phase stopped on one account has its own card and its own **Resume**.

**A preflight that found something** shows its report's first line and its items in the session's order. The last message is left out: it is the report itself, which also lists the run's planned stops, and those don't go on the card. The session page has it in full. **Check again** launches a new session, so the card goes back to running and has no line about whether anything changed. The other stop actions stay refused, and the refusal names the card's two buttons as the card does.

**A preflight stopped by a launch or safety check** lists that check like any other stop. It has no **Resume** either, and today's **Start the preflight again** stands below.

**A step before the PRD** shows today's sentence in place of the list. Every stop action stays refused, going on without a fix included. The Settings and Models tabs follow their own rules.

**A stop that is only Kiln's record** keeps today's heading and sentence, with **Check again**. Marking the phase done stands first.

### Stops of the Whole Run, and After a Restart (AC-STOP-03, AC-STOP-04)

The stops of the whole run are published apart from the cards, in this order:

1. **The run's own stop**, for a phase plan that can't be read or a feature branch that isn't current, also when no phase is in progress. When phases run one at a time, Kiln records a plan it can't read on the work that met it, marked `planRead`, whether that work was next, was resuming or had just ended. The run view shows that stop here. Work that hasn't run gets no card, and its plan row stays as not started. Work that ran keeps its card when it lacks something else too. The record, and where `kiln status` reports the stop, stay as they are. Each check sets the mark anew, so it goes once the plan reads.
   - A phase in a folder of its own that ends on such a plan keeps its own stop, and the run gets one beside it. When the phase's own check names that problem too, going on without a fix on the phase settles both. Otherwise the run's stop stays, and the question says so.
   - A phase that names a repository Kiln can't add stops on its own card, marked `repository`: the plan itself reads.
2. **The billing hold**, only when phases can run at once and one is in progress. Otherwise it is on the held work's card, with **Resume**. When Kiln only couldn't read the account, the stop says so, and that Kiln checks again and carries on by itself.

A finished phase that stops again while others are in progress, as when its document changed, has its own card, controls and command beside theirs.

One card shows each of these stops, with what Kiln found and its terminal answer, which for billing is the held work's. It says once that nothing new starts and which phases carry on, if any. One **Check again** rechecks them all, in order. Going on without a fix acts on the first. A repository to choose, a model that isn't offered, a launch that failed and an audit that can't be made ready aren't among them: each is on its own work's card.

After a restart, a card lists how each session goes on, or the next work as starting when nothing is in progress, with **Resume Kiln** for all of it. It stands below the stops' card when both show, above the cards of the work. The heading over the cards then names what waits for **Resume Kiln**, since the rest isn't its to resume. Each row says what the press really does: the conversation carries on, or it is gone and Kiln checks the work and stops where it isn't done (a preflight goes by what it has reported instead), or a billing decision, an unread account or an unfinished preflight still holds it. Both stand where the work's cards do, so while feedback is worked in or a review is refreshed, in the Review tab.

Work that a preflight runs ahead of, because it was interrupted or waits for usage, is work in progress beside that preflight and has its own card, also when phases run one at a time. The preflight goes first there too: the phase's usage wait is watched once the preflight has finished. Turning **Resume after a usage limit** off makes a stop of that wait beside the preflight, and both keep their cards.

Each interrupted or waiting piece of work says what it waits for, the first of these that holds: the run's pause, a billing decision (or an account Kiln can't read yet), **Resume Kiln**, the home screen's exit, and an unfinished preflight. The engine works it out for that work alone, and the cards, the restart card, the stops' line and the terminal answer all read it. A run's pause outlasts **Resume Kiln**, so the restart card says which rows stay paused. An interrupted conversation goes on with **Resume Kiln** under another phase's billing hold, on a billing check of its own, so that hold isn't what it waits for, before the press or after. A usage wait stays behind the hold.

A usage wait gives its limit, its reset time and the sign-in command for that agent. Work moved to another agent names the limit that was used up. A merge or a push of new phases' plan that was waiting when Kiln closed keeps them until **Resume Kiln** starts the wait again. Turning **Resume after a usage limit** off makes a stop of each piece of work that waits, every phase in progress included. The countdown and what it says when the reset has passed or isn't known are today's. While the run is paused or waits for **Resume Kiln**, the card gets the sentence AC-STOP-04 asks for and no **Resume now**.

### Messages (AC-MESSAGE-01)

Whether work can be sent a message is the gate's answer today. The snapshot adds the sentence for when it can't, chosen by the kind of work and the agent. Unsent text stays in the page when a card moves, changes size or changes state.

A stage's field sends feedback, and takes several lines, as today. It is one line high when empty and grows as the person types or pastes. It is there whenever the engine takes feedback today, not only when the gate would deliver a message. So it stays while the stage is next, pausing, waiting for usage or interrupted, with today's line saying whether the running session or a fresh one will read it.

When the stage is paused or needs the person, the card's own field is the note or reply that goes with **Resume**. The feedback field then stands under the card, with the feedback already sent, and sending from it resumes nothing. The Review tab does the same for a feedback session and for the refresh that follows feedback, and has no field while a review is refreshed after **Recheck the documents**. Text typed as feedback moves with that field and never becomes the reply. A stop for a step before the PRD has no feedback field.

Work that waits for usage, was interrupted, or is paused or stopped without a note or reply of its own says on its card that it can't be messaged, with one card or several. A phase still being got ready says that it can be messaged once its session has started only where its agent takes messages on this computer.

The session page of work that stopped has the card's reply with **Resume**, unless the card itself is shown there. What is typed is kept with the stop, so it is the same text on both pages. A stop with no **Resume** says it can't be messaged, and leads to its card for the ways to go on.

## Terminal Commands

### One Answer for Every Stop (AC-STOP-02, AC-SESSION-03)

For each piece of work, each stop of the run and each waiting review or pull request, the engine publishes one of:

| Answer | When | It carries |
|---|---|---|
| Reopens | Kiln has let go, and the conversation can be reopened | The command |
| Starts a new session | Kiln has let go, and there is no conversation to reopen: Kiln found the problem itself, the work never started, or the conversation is gone. Also, whatever conversation there is, when the method puts a step before the PRD, when items for the person hold the run, when an audit couldn't be made ready, or when the stop is only over the phase plan or the feature branch, which no session of the work's knows of | The command, and a line saying it is a new session and why |
| Signs in | The work waits for usage | The command that signs in to another account |
| Signs in | The agent the command would run is signed out | That agent's sign-in command, and a line saying to press **Check again** afterwards, or **Refresh** on the Accounts card when the stop has no **Check again**. That **Check again** reads the accounts as **Refresh** does, beside its own checks |
| Later | Kiln runs a session on the work, or will go on with it by itself, such as a stop whose accounts it reads again on its own. Also stopped or paused work while Kiln checks it or starts it on a press, and finished work, or a pull request that waits, while the run isn't at rest. Also work whose launch waits for a billing decision, unless the decision stands on that work: it then has the answer of its stop | When the command will show: once it is paused, for a session Kiln can't pause once it needs the person, for a check or a start under way if the work needs the person again, or for finished work and a waiting pull request once the run is at rest |
| Withheld | The billing rules refuse a terminal session, or Kiln finds that agent not ready: not installed, too old, without a method skill, or set up in a way Kiln refuses | The reason, with today's remedy |
| None | The run was paused with nothing in progress, only Kiln's record is out of date, the stop is one an older Kiln saved that **Check again** clears, or preparing accepted new phases has stopped, which Kiln does without a session. Also a finished phase whose folder is removed, and work an earlier run of the PRD did | For that preparation, today's reason and **Retry preparation**, in the offer's place. For that phase, the line below. For the earlier run's work, that Kiln gives a command only for the run it is on |

**Work stopped at a usage limit** isn't waiting for usage. Its answer is the one its conversation gives, normally Reopens, before and after the reset. The sign-in command stands below as a second one, with "then press **Resume**", or the button that stop has. With Starts a new session, the line adds today's "after the reset, or after switching accounts".

Kiln has let go when no process of its own is on the work, no resume or wait is set to start one, and the takeover gate has released it. The test for reopening is today's reopen check.

**Finished work** is offered only Reopens, never a new session. If its conversation can't be reopened, today's reason stands in the command's place. A review or pull request that waits for the person isn't finished work: the page of the session that wrote the review, or opened the pull request, gives the same answer as the Review tab or the merge's card. The pull request keeps its answer beside a push of new phases' plan, or a preparation, that stopped.

- In the PRD's worktree it is Later until the run is at rest: no session is running, and no launch, resume or usage wait is set to start one. What only a press or a decision of the person's would start, such as **Resume Kiln** or a billing decision, isn't set to start. Neither is work behind a preflight that stopped, nor anything while the home screen's exit holds the run. The folder alone isn't the test, because a parallel phase's landing and Kiln's own fast-forward also write there. The line reads "Kiln is still working on this PRD. The command shows here once the run stops, pauses, finishes or waits for you."
- A parallel phase whose folder is removed, or due to be, gets None: "This phase's work is merged back, and Kiln removes the folder it was built in, so its conversation can't be reopened." If the folder stays, because the phase was marked done or the removal was refused, its command shows at once, whatever other phases do.

**A stop whose own folder isn't there**, because it couldn't be made or has gone, starts a new session in the PRD's worktree. The path is saved before the folder is made, so the check is whether the folder exists.

The agent's state is judged before Reopens and Starts a new session, whatever kind of stop it is:

- An account reading that merely failed never withholds a conversation's own command.
- A model or effort the agent doesn't offer still starts a new session, since the agent itself opens. Cursor CLI's command names the model, so there a model Kiln can't use is Withheld. The models Kiln looks up include those that started sessions ran on, whatever has been chosen since.

Every command is one line that starts by changing to the work's folder, which for the push of new phases' plan is the main checkout. One component shows it with its copy icon.

### A New Session's Instructions

The command runs the agent the work would use next, with one short sentence: what Kiln found or where the work stands, then "Read `<file>` first and follow it." The sentence is in Kiln's own words, on one line and without quotation marks. It may name a file, a phase or a branch, and never repeats text from a session or a tool; that goes in the file. It is quoted by the rules Kiln's commands use today for each platform.

The agent the work would use next is the one it started on, or else the one the launch would choose now. When none can launch, it is the first choice, or with **Always** the first fallback.

- The file is Markdown, readable only by its owner, in the PRD's private state folder, and never in the repository. There is one for each piece of work or stop, and it is replaced each time that stop is recorded or checked again. It is written before the command is published. When it can't be written, the page says so in the command's place.
- Unless the next bullet applies, for a phase, a stage, an audit, the pull request, a merge and the push of new phases' plan it holds the instructions Kiln itself would give a fresh session, with where the work stands and what the last check found. It also carries the stop's saved question, since a Codex run stopped by its question tool may have no last message. When the latest session couldn't be started, it carries the error Kiln got.
- When something must be settled before the work can go on, one new template takes the place of the work's own instructions. The check that failed chooses it, not the work the stop is recorded on: a phase plan that can't be read, a repository that can't be added, a feature branch that isn't current, an audit that couldn't be made ready, items that hold the run before the pull request, a phase whose own folder isn't there, a workspace that can't be made ready, Kiln's own push that failed, or a preflight that never started. It gives what Kiln found and the documents, branch or folder it concerns. Every problem Kiln itself found is one of these, because the work's conversation was never told of it. So the list also covers an agent, model or launch setting that can't start, the main checkout that holds up the push of new phases' plan, the merge's folder, a phase's prerequisites, and what a finished phase lacks when it stops again. It says to settle only that with the person, not to start, redo or finish the work that waits, and that the person then presses **Check again**, or **Resume** where the card has only that.
  - For items that hold the run, it lists each one still holding it, with its action and what waits on it, and says not to open or edit a pull request. If **Check again** still finds them, the person presses **Continue anyway** once they have done what the items ask.
- For a preflight whose conversation is gone, it holds the items and the report. It says to help the person settle them, not to run the preflight or start the build, and that the person then presses **Check again**.
- For a step before the PRD, it names the skill from the stage's report and what the run started from. It says to run that skill only, commit what it writes and not write the PRD, and that the person then resets Kiln for this PRD.
- For a waiting review or pull request whose conversation is gone, a second new template gives the documents or the pull request, and that the person decides what to change.
- It holds no token, no account detail and nothing of the person's beyond what those instructions already hold.
- Reset Kiln for this PRD removes the files with the rest of its state.

An agent may ask the person once for permission to read a file outside the folder. They are at the terminal to give it.

## Pausing and Going On

### Pausing (AC-PAUSE-01, AC-PAUSE-02)

Both choices are today's instructions, sent when chosen. The line under each comes from the engine, which knows for each session whether it can be stopped at a safe point or only when it finishes. With several phases it promises a stop within seconds only when a running phase has one, and names each running phase that doesn't stop at once. The two waiting states come from the pause that is set and from each session's hold: what has stopped, and what is still finishing. **Pause now** while a later pause is set leaves that pause in force and in view. **Keep going instead** and **Cancel** are today's two cancellations, and each cancels only its own pause, until that pause has taken hold, also while the work waits for usage or the run waits for **Resume Kiln**.

- A session Kiln can't stop part way is one of two kinds, and the engine gives its reason. For one whose stop Kiln lost its hold on, the pause takes hold once the session ends by itself. Any other finishes its work first.
- A phase whose session has ended while Kiln still checks it or merges it back is still finishing: the pause names it, and hasn't taken hold until that is done.
- A phase Kiln is still preparing has nothing to stop. It gives its place back to either pause, which doesn't wait for it, and starts once the run goes on. One whose first launch waits on a billing decision keeps its place until the person decides, so Pause after these phases waits for that decision; the phase then gives its place back too. The line under each choice says which.
- A pause carried through **Start from the base branch** waits for the phase it was asked for (`pause.requestedFor`). Until that phase is done it holds nothing back, and the page names that phase as what the pause waits for.
- A pause that is due takes hold in place of any stop of the next step before that step starts: over the plan and feature branch, the repositories a phase names, its place and its launch checks, an audit's snapshot, the final pull request on GitHub, and the items that hold the run before it. The stop comes only once the run goes on. Kiln still works out the next step first, so the page names it as what starts after the pause. The folders of finished phases are still removed first, and when the PRD's worktree can't be brought up to date for that, they wait too. Phases side by side finish first, and so does interrupted work Kiln goes on with, also behind a preflight. A pause that names a phase the recorded plan lacks waits until the plan is read.
- With one phase at a time, a phase Kiln is still preparing gives its place back in the same way. So does one that fails its launch checks beside a running phase once **Pause after these phases** is set, and its stop comes after the run goes on.
- A pull request that already passes doesn't complete the run past a pause that is due. The run completes once it goes on.
- A pause set while a stage runs comes before waiting feedback is worked in, and one set while a phase's session only prepares its prerequisites comes before that phase's own work. The words of both say so.
- On macOS a Cursor or Antigravity session can be paused only once its conversation is open, a few seconds after it starts (`sessionOpening`). Until then **Pause now** and **Pause the run** are held back with that reason, since a pause then would let the phase finish.
- With one phase still running beside a stop of the whole run, the later choice acts on the run, as it does with several.
- At a stop for a step before the PRD, **Keep going instead** still takes the pause back.

### Resume Them All (AC-PAUSE-03)

A new instruction hands back every phase that a pause of the run stopped, found by the instruction each hold carries. A phase that one pause still holds when a second pause of the run takes hold goes on with the rest. The instruction names the latest pause.

- It is offered once the pause has taken hold, while two or more of those phases are still held. With one left, that card's own **Resume** is enough.
- Each phase resumes as its own **Resume** would, without a note. A phase that can't stays stopped on its card with the reason, and doesn't stop the others.
- It settles when every hold has been released or refused, and its receipt lists both. Sent again with the same id, it answers with the same receipt.
- If Kiln closes part way, the receipt is settled from the holds when it opens again: a phase whose hold is gone was resumed, and the others stay paused. Nothing is resumed a second time.
- A phase that was paused by itself, before or after, stays paused.
- With nothing in progress, the next card says what finished between the request (`pause.requestedAt`) and the pause, a preflight apart. When nothing did, it says only that the person asked for the pause. Until the pause takes hold, with nothing in progress, the heading, the next card and the header say that the next work starts once the person resumes.
- A run pause ends with the first phase resumed, as today. New phases then start as places allow. With a later pause still set, none starts until a person goes on from that pause too.

## Going On Without a Fix (AC-WAIVE-01, AC-WAIVE-02)

What can be waived stays as it is, and so does what is recorded, apart from a check that couldn't finish. Four things change.

**What it is called.** The choice reads **Carry on without fixing it** where today's reads **Continue in normal order**, and **Mark … done anyway** where it reads **Mark … complete**. **Continue anyway**, for items that wait for the person before delivery, stays.

**When it is offered.** A stop now records who asked for its latest check: the person, by **Check again** or its command, or Kiln itself, as after a restart. The choice is offered when the latest check was asked for by the person and either found something still missing or couldn't finish. The exceptions Kiln Completion Waivers makes, for the preflight, a stop that is only Kiln's record and a pull request stopped only by its description, stay.

**What Check again tests.** It tests what the stop was over, so a problem that is still there leaves the same stop, now checked by the person, and the choice appears. That covers a repository or folder that can't be made ready for any phase, a requirements stage without the method's entry skill, and a launch Codex refused. It also covers a fallback used for everything that can't start, and what a late development grant left undone on a finished audit. Three stops need more than their own test:

- Work that ran and now can't start is also checked for completion, so going on has what it completes with.
- What an audit needs to be made ready is tested in the order Kiln meets it, and a problem already passed over is followed by the next one, so none hides another. When the work can't be read, the audit completes with no snapshot and then doesn't count as covering the work.
- A stage that holds a billing decision is checked as the hold's stop, and going on ends that hold.

A final pull request GitHub couldn't be read for is a check that couldn't finish.

**A check that couldn't finish.** Today such a check is kept as unfinished with the earlier rows, and nothing can be waived on it. Now:

- The check keeps its reason. The card gives it above the list, as "Kiln couldn't finish checking" and why, with the earlier rows below it and when they were read. Beside **Check again** stands when it tried.
- An unexpected error in a check a person asked for counts as one that couldn't finish, with the error as its reason. A check cut short because Kiln is exiting doesn't count, and neither does one that never got to look because another stop now stands ahead of it.
- A refusal that isn't the check's, such as a conversation still open in a terminal, a message to review or a failed save, still refuses, as today.
- The choice isn't offered for the work today's rules exclude: a feature branch that isn't current, a merge, the push of new phases' plan or a step before the PRD. Nor is it when Kiln couldn't read any of the phase plan, because there is then no order to go on in. When some of its documents did read, Kiln goes on in the order they give with the plan it last read, and a phase it stopped before starting is still built. Otherwise it is offered even when the earlier rows hold nothing unmet.
- Pressing it checks once more, as today. If that check finishes, today's rules apply: work that passes goes on, and a result that differs from the question's draws the question again. If the question came from a check that couldn't finish and this one can't either, Kiln goes on. If the question came from a check that finished and this one can't, the question is drawn again, now saying so, and the next press goes on.
- The waiver then records one item, that Kiln couldn't finish checking, with the reason, beside the unmet items of the earlier rows. For a phase that ran and whose document doesn't read as closed, it also records the missing Closed line, so that Kiln never starts the phase again, and the question lists it. The waiver covers only this work's own check. Anything a later check finds missing, the final pull request's included, is reported there as new.
- The completion is written without a check result. A repository Kiln couldn't confirm records its branch's head as waived, never as pushed, or nothing when the head can't be read. An audit counts by its report when that can be read, otherwise as passed with today's no-report warning, and is measured from its last saved snapshot when a new one can't be taken. A requirements stage moves on without its committed check, but a push that fails still refuses, as today.
- For the final pull request, the question says that Kiln couldn't confirm the pull request, and the run then completes without one confirmed.
- `kiln waive-and-advance` follows the same rules.

**What the question says.** The engine gives it as facts, and the page and `kiln waive-and-advance` word them alike:

| Work | Facts |
|---|---|
| Any | The checks passed over, by name with what each found, that Kiln couldn't finish checking and why, and what Kiln does next |
| A final pull request stopped before its session ran | That there is no pull request |
| A phase | The phases that wait for it, from the schedule's dependencies. They start without its work when that stays in its own folder or it built nothing, and otherwise from its work as it is now. What the pull request will lack: commits not yet in the feature branch, counted against it here and on GitHub, uncommitted files, a document not closed. When only part of the work is merged back, that too. Commits another phase built aren't counted as this one's when the feature branch brought them in; what this branch held before then is its own. The folder or branch where that work stays, and that resuming would finish it |
| The preflight | The items as the session wrote them, and the work that starts or resumes |
| A problem with the phase plan | For each phase in question, the document Kiln builds from and the ones it leaves out, from the order Kiln would use. The phases Kiln leaves out and counts as closed: each that needs a repository Kiln can't add, and each of the last plan read that no document is left for |

What Kiln does next comes from the order the run itself follows, not from the kind of work:

- After an audit, it is the step the run takes from that audit's report: a session of test fixes, the delivery audit after changed implementation, or the pull request.
- Where a blocker or question for the person is still open, Kiln stops for it before the pull request, and the question says so.
- Past a problem with the phase plan, it is the order the documents that read give, not the plan as last read. After an audit whose new documents don't read, the audit's work goes to the phases of that order.
- It says which phases start now, never one that still waits for another, and names each phase in progress that still waits for the person.
- While an unfinished preflight comes first, it says nothing new starts until that is done. While the home screen's exit holds the run, it says Kiln merges once it stays open or is opened again.
- A review that comes next drops a pause that was only asked for, so the question then promises none.
- After a stage, a review or feedback, it depends on the page and the report the session left, on whether Kiln waits at that review, and on what the person asked to follow.
- A phase that is done but whose document is open again is built again, and the question says so.
- Any work with something not committed or pushed says that resuming would finish it, when it can be resumed.

The press names the check the question was drawn from, as today. If another has run since, it is refused and the question is drawn again.

## The Session Page (AC-SESSION-01, AC-SESSION-02)

The page is one session's saved output, read as today, with the card's strip above it.

- Each action is one entry, with its verb, its target and its output folded under it. An output line now carries the id of the action it belongs to. In a session saved before this change, an output line belongs to the action before it.
- A subagent's messages and actions fold under the action that started it.
- Earlier entries can be loaded while a session runs, as they can once it has ended.
- Times are shown at first. The page keeps the person's choice of times and output while it is open.
- Work with several sessions lists them, and opens the latest.
- A finished requirements session that has no row in the plan, because it worked feedback in or the stage or review ran again, keeps its page (`endedStages`). The plan's line about the feedback links to it. The page of a finished stage shows only the feedback sent before the stage ended.
- A stop over the plan, a repository or the agent is of no session. The page then shows the session that ran before it (`needsYou.ranBefore`), with its commits. Work that stopped before any session began has no session to read.
- Where the page shows the work's own card, pressing a last message that was cut opens the output below at that message.
- Tabs are the phases in progress, from the same list as the run page's cards. A phase that ends keeps its tab until the person leaves the page. One that gave its place back before it started, or that its session split, has not ended and has none.
- The snapshot carries the commits and steps of work in progress only. The page asks for those of work at rest, the merge and the push of the plan when it opens (`GET /api/work/:key/record`), and Kiln reads them from Git then: a finished phase's from the range it recorded, one built in a folder of its own from what it merged back, the merge's from its merge commits and what its session committed first, the push's from the commits it was given. They would make every snapshot larger for a page that is rarely open.
- **Waiting for usage** counts only the time Kiln waited out a usage limit, from the end of the run it refused until the next run or while it still waits (`timing.usageMs`). A refusal that stopped the work for the person counts from there as theirs, so each wait is kept on the phase's record (`usageWaits`) with when it became such a stop. The rest of the time the work stood still was for the person or for Kiln.
- Beside the output stand the steps, Pause for this phase, with which phases carry on and which wait for it from the schedule (with one at a time chosen, every phase that hasn't started), the commits, and **Take it over in a terminal** with §Terminal Commands' answer.

## Accounts (AC-ACCOUNTS-01, AC-ACCOUNTS-02)

One card serves both pages, from today's account entries. An entry is **in use** when work in progress runs on it, or when nothing is in progress and the next work would. Before a start, that is the account of the first work to run. When nothing is in progress or next, the account the last work ran on is shown in full. An account is **named** when one of the PRD's choices names it, and otherwise it is **other**. The PRD's choices are the rows the Models tab shows, including a row that is over, so under **One for everything** the rows it hides don't count and its one model does; a model chosen on a plan row, in either mode; and, under **By kind of work**, a model saved for a skill that a stage of this run still uses. Both in-use and named entries render their readings directly. Count only hidden other entries for Unused accounts. Keep separate charges and closeness visible. Use the first reported meter for the threshold caption and keep the phase rules when thresholds vary. Preserve the full breakdown on Model defaults.

Display names change independently of the agent IDs `cursor` and `antigravity`, commands `agent` and `agy`, and provider data. Resolve account names by ID when rendering saved billing information.

The line about closeness belongs to the next work, so it can stand on an account no work is on. Kiln takes that work's choices in order, up to the one it would start on now:

- **The first account it passes over for usage** says it is past its mark and where the work starts, and names any other account used up on the way. When no other choice can take the work, it says the work still starts there.
- **The account the work would start on** has the line AC-ACCOUNTS-02 gives an account close to its fallback, from the point given there. Without a fallback, 80% stands.

For work whose account was settled earlier, such as a launch being held, the line says where it starts and never that no other choice could take it. The merge counts as next work when Kiln starts it by itself, but not while the requirements are still open.

For this line, the mark is the figure the next work would meet on that account. All of this comes from the route choice the launch uses.

When the account's entry is one shown in a single line, the line about closeness stands under it with **Use another account**. Today's sentence that a phase started on a fallback stays on the first choice's entry, after this line when it has one. Every other entry only colors its limits. With no work next, no entry has the line.

**Use another account** shows the sign-in command. No other page gives a different one.

## The Merge

### The Card (AC-MERGE-01, AC-MERGE-02)

While the pull request waits, merges and is merged, one card stands in the same place, and its states follow the after-delivery activity as it is recorded today. The merge session reports the facts in §What the Agent Said and Is Doing like any other. Its final message is the summary shown once GitHub shows the merge. While the pull request waits for the person, the card shows the agent and model the merge would run on, which follow the Models tab until the merge starts; the plan row keeps what the pull request's own session ran on. While Kiln is about to merge by itself, the card is in state merging, never waiting for the person. When Kiln holds back an automatic merge, the card gives the reason Kiln After Delivery records. One that the home screen's exit holds is in state next, and says that Kiln is exiting. The agent and model are those the merge would launch on now, the fallback included (`afterDelivery.mergesOn`).

A finished run always has this card. With no pull request it is in state merged and says that the work is already merged, with today's line for each branch.

**A run that finishes a second time**, because it worked again and has other pull requests or an agent has run since, is a new finish (`finishesAgain`). The time it waits from and the decision about merging by itself are made again. The merge of the earlier finish moves to `afterDelivery.earlierMerges` with its sessions and pull requests, and the plan keeps it as a row, **Earlier merge**, that opens its session until the new merge starts. While the run works again, the earlier decision and merge count for nothing: the page says what the finish to come will do, and the settings that finish uses can change. **Merge automatically** turned on for the run that new phases start stays for that run. A pull request is always matched by its repository and number, so a reading of an earlier one says nothing of the present one. A check that only passes again changes nothing, and neither does marking the step complete with no pull request confirmed.

**A pull request closed without merging** still waits for the person, so the card stays in state waiting for the merge, and the plan row and the bar stay. This holds while any of the run's pull requests reads closed and no merge session has started; once one has, its own state governs.

- The header reads **Needs you** with "Reopen #118" beside it, and the marker "Needs you · reopen #118".
- The card's title is "#118 was closed without merging", and today's line on reopening it takes the place of the sentence about the merge. There is no **Merge with** button. The link to the pull request is the main one, and **Check now** and the terminal command stay.
- With several pull requests, one closed withdraws the merge for all. Only the closed ones are named, and each pull request keeps its own GitHub lines.
- Once it reads open again, the card offers the merge, and Kiln doesn't start it by itself.
- The home screen keeps **Ready to merge** meanwhile, since that list doesn't read GitHub.

### What GitHub Says (AC-MERGE-03)

The delivery reading gains, for each pull request:

- **Commits behind and conflicts.** The commits its head is behind its base branch, from GitHub's comparison, and whether GitHub calls it conflicting. While the pull request is open and GitHub is still working that out, the last answer for the same commit stands.
- **Checks on its head commit**, one for each workflow and name, the newest run of each. Each is passed, failed or running, with its link when it is an `https` address. Neutral and skipped count as passed. A cancelled, timed out or blocked one counts as failed. No checks means no line.
- **Merged**, as read today, and when the pull request was opened, for its line under the card.

| While | It is read |
|---|---|
| A merge session runs | At its start, every 3 minutes and at its end |
| The pull request waits for the person | When a page connects and the last reading is over 3 minutes old, then every 10 minutes while a page is connected |
| At today's occasions | As today |
| It is closed without merging | Only at today's occasions, since it can be reopened |
| It is merged | No more, after the reading that finds it merged |

One reading runs at a time for a PRD. A page that connects, or a timed reading that falls due, during one uses its result. The press that starts a merge, the end of a merge session and the controls at its stop wait for it and then take a fresh one, as today, since a reading begun before the merge would still show the pull request open.

Once a pull request is merged or closed, its lines say:

- **Merged, its checks.** The reading that finds it merged also reads, once, the checks on the head commit GitHub gives for it, even when no earlier reading saw that commit, and keeps them with their time. One still running is shown as "still running when Kiln last read it". If the checks can't be read then, the rule for a failed reading below applies, and Kiln doesn't try again.
- **Merged, its other lines.** Commits behind and conflicts are not read, since GitHub no longer answers them, and earlier values are dropped; the line reads "No conflicts with {base}". The merged line gives the time, the branch and the short commit. One merged before this change shows only its merged line.
- **Closed without merging.** It shows one line, "Closed on GitHub without merging", with when it was read. Its other facts are read afresh if it is reopened.

The new facts are read apart from the pull request's state, in calls of their own, because GitHub can refuse checks to a sign-in that may read and merge the pull request. A failure is kept with the facts it concerns:

- When checks or commits behind can't be read, the card says so and keeps the last ones, with their time. The state, the merge and its proof don't depend on them.
- When a timed reading can't read the state, the card says so and keeps the last good reading. The merge button stays, since the press reads GitHub afresh and refuses if it can't. A failure at one of today's occasions still withdraws it, as today.

The next reading is due at the usual time after either. The page takes nothing here from the agent's words.

While a merge session runs, a reading only informs the card. The session's own end and the merge's proof decide the outcome, as today. While the pull request waits, a reading that finds every pull request merged is treated as today's **Check now** finding the same.

## Interfaces

### HTTP

Every route keeps its token, its origin rules and its answer's shape.

| Route | Change |
|---|---|
| `POST /api/settings` | Accepts every row before a start from source material too, with the base branch, worktree and existing branch. A fixed row answers 409 `setting_fixed` with its reason. |
| `POST /api/start/check` | New. No body. **Check again** on the start card: reads again what holds the start, and answers `{ ok: true }` once the snapshot's `start` carries the result. |
| `POST /api/settings-defaults` | New. `{ action: "save" \| "go_back", revision }`. Answers the Settings tab's rows and standing. 409 `stale_revision` with the current values. 409 `nothing_to_save` when no row applies. |
| `POST /api/model-defaults` | Gains `{ saveAsDefaults: true, revision }`: this PRD's different rows become the saved ones, and the PRD follows them. A row that names a provider twice answers 422. |
| `GET /api/work/:key/record` | New. `?executionId` for work of an earlier run. `{ steps, repositories: [{ name, label, commits }] }` for the session page. 404 when no work has that key. |
| `GET /api/phases/:id/document` | New. `{ file, title, summary?, markdown }`, with no `summary` when the document has none. 404 with a reason when no document that can be read has that phase id. |
| `POST /api/live/resume-all` | New. `{ instructionId, pauseInstructionId }`. Answers as the run's Pause now does. 409 when that pause has no phase left to resume. |

### Snapshot

Fields the page's three pages are drawn from. Fields only the removed screens read are removed with them.

| Field | Holds |
|---|---|
| `journey` | The four parts with their words, state and time; the fill, 0 to 1; the marker's words, state and card key |
| `header` | State, words, the text beside them |
| `start` | What it starts from, summary, checks, holds, Start anyway, and what comes next while feedback is worked in or a review is refreshed |
| `settings.autoMerge.heldByCritical`, `start.earlyMergeStops` | A critical item holds the merge for the person; the phases that stop for an early merge, with the branch each names |
| `settings.startedOn` | After Start, whether the run began on a new branch or an existing one, which the base branch's label turns on |
| `settingsRows`, `modelsTab` | Rows as §Settings and §Models give them, the tab's standing, whether each button applies, and the revision |
| `plan` | Four sections with rows |
| `runStops`, `runStopLine` | The stops of the whole run, in order, each with its terminal answer; that nothing new starts and which phases carry on |
| `restart` | The card after a restart |
| `work` | One card for each piece of work in progress, or for what is next when none is, with its state, strip, last message, running action, last three actions, steps, question, missing list, usage limit (waited out or stopped at), terminal answer, message availability and whether feedback goes with a choice, going-on facts and controls |
| `preflightBeside` | The unfinished preflight beside phases that keep their places, in the same view as each of `inProgress`, which then lists even one phase |
| `workHeading` | The heading over the cards and what comes next |
| `sessions` | The sessions of each piece of work that had more than one, oldest first, by its key |
| `endedStages` | The finished requirements sessions that have no row in the plan, in the shape of its rows |
| `feature.settingUp` | Start was pressed and Kiln is setting the run up, for readers that don't get `documents` |
| `requirements.earlyReviewAgain` | The early review comes again after its feedback sent the PRD back: `stop` or `refresh` |
| `requirements.review.branchProblems` | At the early review, each feature branch on origin with commits its worktree lacks |
| `sessionTerminals` | The terminal answer of each piece of work that has no card, by its key: finished work, and what runs after delivery |
| `pause.words`, `pause.runOffer.finishing`, `pause.resumeAll` | What each pause choice does and where a chosen pause stands; each phase the run's **Pause now** would let finish, with why; the run's pause **Resume them all** goes on from, with the phases it still holds |
| `accounts` | Today's entries, each with in use, named or other, and its closeness line if it has one |
| `afterDelivery.mergesOn` | The choice the merge would launch on, while a pull request waits and the merge hasn't started |
| `pause.requestedAt`, `pause.requestedFor`, `pause.resumes` | When a pause was asked for, the phase it names, and interrupted work Kiln goes on with before it takes hold |
| `afterDelivery.pullRequests[].github` | Behind, checks, when it was opened, read at, last failure, beside today's state, conflicts and merge |

A last message over 8,000 characters is cut there, and pressing it opens the session page at that message.

### Command Line (AC-CLI-01)

| Command | Does |
|---|---|
| `kiln settings <PRD> --save-as-defaults` | Saves the run's settings as the person's defaults |
| `kiln settings <PRD> --back-to-defaults` | Goes back to them for what hasn't started |
| `kiln model-defaults save-as-defaults --prd <PRD>` | The same for its models. Going back is today's `use-defaults`. Both go through the PRD's running Kiln when there is one |
| `kiln resume <PRD> --all` | Resumes every phase the run's pause stopped |

Each takes `--json` and exits as the commands beside it do. `kiln model-defaults save-as-defaults` works as its siblings do, with no command ID, status token or receipt, and no running Kiln except where they need one: `use-defaults` and `save-as-defaults` with `--prd` need it when a row that can't change has no kept choice and following the defaults would change what it shows, and are then refused as `controller_unreachable`. Between accepting new phases and their run starting, both are refused as `nothing_to_save`, on the page and by the command, since the new phases start on the models shown. The other three are each one instruction with a receipt, and take the command ID and status token of the commands beside them. The two settings flags can't be combined with each other or with a value. `--all` can't be combined with a phase or a note. A controller lists `settings_defaults` and `resume_all` among its features, and the client refuses with today's wording when one doesn't.

`kiln status --json` gains, for each stop, pause and waiting review or pull request, `terminal_command` with `kind` (`reopens`, `starts_new`, `signs_in`) and `command`, or `null` with `terminal_command_reason`. A stop at a usage limit gives its conversation's answer, `reopens` or `starts_new`, not the command that signs in to another account. An unfinished preflight beside phases is none of them, so it has an entry of its own, `preflight_in_progress`, with its `key`, `header_state` and `terminal_command`. `pause` names the one piece of work its command belongs to in `terminal_work`, since the row status reports can be the next one. For each pull request it gains `github` with the snapshot's facts. The text form prints both. With Kiln closed, `terminal_command` comes from the last saved state and is marked as last known, as `kiln status` marks saved recovery instructions today. The header's new words change only text there (`line.doing.text`, `line.header.label`, `line.words.label` and `header.label`). The codes stay as they are (`state`, `header.state` and `line.paused`), and a script reads those. `kiln waive-and-advance` without `--confirm` prints the same facts as the page's question.

## Data Models

**The record** takes the next schema number, 36 unless another change has taken it. Times are UTC in ISO 8601 with `Z`.

| Field | Holds |
|---|---|
| `journey.furthest` | The furthest fill, for the current execution |
| `ownSettings` | Present when this PRD has settings of its own |
| `settingsChangedHere` | The keys of the settings rows the person changed on this PRD. A run that goes on after an earlier one takes the list with it |
| `savingSettingsOver` | While **Save as my defaults** writes the saved settings, the revision they had before it. Left behind only when Kiln closed during that save |
| `requirementsBefore` | The key, title and skill of each Requirements row done before Kiln: every row at a start from finished documents, or those the first report passed when requirements were begun by hand. Absent at a start from finished documents when no plan was known, which gives the one row. A run that goes on after an earlier one has none of its own and reads that run's |
| `requirements.begunBefore`, `requirements.designFound` | The PRD was written before this run started; the checks before Start found its technical design |
| `closedBefore` | The phases already closed in the first plan this run recorded. A Start that fails clears it. A record without it reads as before |
| A stage: `settledByHand` | The person settled it with **Resume** or **Check again** after a report Kiln couldn't accept |
| `modelRowsOver` | For each row that is over, its choices at that moment, and the time. Once every row is over, the same for how models are picked, the one model, the fallback setting and the marks. An entry saved while a launch held its row says so until that session runs. A run that goes on after an earlier one starts with the entries of the two Requirements rows |
| `overBeforeStart` | Before Start, how far the documents put the requirements' rows behind the PRD at the last save, so a row that became over since is noticed. Start removes it |
| A stop: `question` | The question's text, when the run whose end the stop records asked one, in a block or through its question tool. Older stops have none and show the list |
| A stop's check run: `askedBy`, `unfinishedReason`, `nothingToGoOnWith`, `unchanged` | `person` or `kiln`; why the check couldn't finish, when it couldn't; that such a check read none of the phase plan, so there is nothing to go on with; that a finished check found the same things missing as the one before it |
| A pull request's reading: `github` | The facts in §What GitHub Says and the last failure. For a merged pull request, of the checks, commits behind and conflicts, only the checks and their time; for one closed without merging, none of them |
| `afterDelivery.earlierMerges` | The merges of earlier finishes, each with its pull requests as GitHub showed them then and the ids of its sessions |

An output line gains `actionId`, and a line that starts an action gains its verb and target.

**`settings-defaults.json`**, in Kiln's state folder beside `model-defaults.json`, readable only by its owner:

```json
{
  "schemaVersion": 1,
  "waitAtEarlyReview": true,
  "phasesRun": { "choice": "in_parallel", "atMost": 2 },
  "auditLoops": { "deliveryLimit": 4, "testLimit": 4 },
  "resumeAfterUsageLimit": true,
  "keepAwake": true
}
```

Every setting is optional, and an absent one is the value Kiln ships. Audit limits are 1 or more. Its revision is a digest of its content. It is written under the settings lock, whole and in one step.

**A PRD's `model-settings.json`** gains `changedHere`, the rows the person changed there, and is written as schema 7, since today's reader refuses a field it doesn't know. In a file without it, every row that differs from the saved models counts as changed there. `model-defaults.json` gains nothing and stays at schema 6, so an older Kiln left open on another PRD can still read it.

**Migration** runs when a record loads, as today's does:

- A PRD that hasn't started gets `ownSettings` when a value that can be saved differs from the one Kiln ships.
- For any PRD, `settingsChangedHere` starts as the rows that differ from what Kiln ships. No other defaults existed, so a person changed each of them.
- `journey.furthest` starts at the position worked out on that load. `modelRowsOver` is filled from the models in force, for what is already over.
- Checks recorded before this change count as asked by Kiln, so a person presses **Check again** once before going on without a fix.

## Integration Points

| With | What it relies on |
|---|---|
| The four agent CLIs | Each announces a tool call and its result with an id, which the readers already pair. Each takes an opening prompt as an argument: Claude Code, Codex and Cursor CLI as the first argument, Antigravity CLI with `-i`. |
| GitHub, through `gh` as signed in today | `gh pr view` for state, conflicts and checks, where check runs and commit statuses come in two shapes. The comparison for commits behind. No new scope. |
| Kiln Run It Again | Merged second, on schema 37. Its held-instruction card goes directly under the bar, above the cards of `runStops` and `restart` (`RunHeld.svelte`), and having Kiln run a stopped audit again stands in the reply's place on that audit's card. |

## Changes to Earlier Designs

Each gets its `Superseded in part by:` line under the named heading when the change is built.

- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §Snapshot (the fields the per-state screens were drawn from)
- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §HTTP API (while disconnected, a stop keeps its card and the page its arrangement, and controls are disabled, not hidden)
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §Starting (a start from source material takes a base branch, a worktree and an existing branch)
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §Rows (when requirements were begun by hand, the entries the first report passes keep their rows)
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §The Two Reviews (the page's arrangement and its start button)
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §How a stage ends (a stop for a step before the PRD has a terminal command)
- Replaces in part: `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md`, §The Accounts Card (what an entry shows at first, when it is close, and which entry says so)
- Replaces in part: `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md`, §Model Defaults (the page has no switch to one PRD, and a provider already in a row can't be picked again, so no two trade places; for the preflight and the pull request, as for the audits, a first choice saved for one PRD also gives up the one made on the plan)
- Replaces in part: `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md`, §Settings files (a PRD's own file gains a field and a schema number)
- Replaces in part: `docs/changes/kiln-pause-now/kiln-pause-now-technical-design.md`, §The Paused Page (a card on the run page)
- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §The Delivery Reading (what is read and how often)
- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §Display Contract (the merge's card, and a header that reads **Needs you** while the pull request waits)
- Replaces in part: `docs/changes/kiln-build-preflight/kiln-build-preflight-technical-design.md`, §The Preflight Stop (a card on the run page, the names of its two buttons, a question before going on, and a new session when its conversation is gone)
- Replaces in part: `docs/changes/kiln-build-preflight/kiln-build-preflight-technical-design.md`, §Display Contract (one Preflight row, first in Phases, however often it runs)
- Replaces in part: `docs/changes/kiln-development-deployments/kiln-development-deployments-technical-design.md`, §The Allow early merges switch after Start (at the final review, the targets also include the repositories the plan names that aren't set up yet)
- Replaces in part: `docs/changes/kiln-development-deployments/kiln-development-deployments-technical-design.md`, §Display Contract (a run's early merges stand on the Settings tab, then under the pull request, and not on a session's page)
- Replaces in part: `docs/changes/kiln-development-deployments/kiln-development-deployments-technical-design.md`, §One evaluator at every transition (`completedAt` moves to the new finish when a run that worked again finishes anew)
- Replaces in part: `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-technical-design.md`, §Target grants before acceptance and §Durable proposal and one acceptance (of the settings, only the branch, the bases and the folders bind an offer and its early merges)
- Replaces in part: `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-technical-design.md`, §What each kind does (the hold stop has a terminal command, which starts a new session; it still has no reply) and §The Status Line (the header names a phase an audit added like any other running phase)
- Replaces in part: `docs/changes/kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-technical-design.md`, §Names (at a stop that needs the person, the header reads **Needs you**, not the latest audit loop)
- Replaces in part: `docs/changes/kiln-completion-waivers/kiln-completion-waivers-technical-design.md`, §Check Runs and When Mark Complete Is Offered (only after a check the person asked for, and also after one that couldn't finish), §Mark Complete (a check that can't finish no longer refuses the press) and §Display Contract (the choice's names, where it stands, and a question before anything is waived)
- Replaces in part: `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-technical-design.md`, §Needs you Layout (a card on the run page)
- Replaces in part: `docs/changes/kiln-usage-limit-recovery/technical-design.md`, §Screens (a card on the run page)
- Replaces in part: `docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md`, §The estimate (its basis, and its use before the plan)
- Replaces in part: `docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md`, §The Accounts card (which entry has the line about the next work)
- Replaces in part: `docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md`, §The Run's Page (the page's arrangement, and the card for a plan that can't be read or a feature branch that isn't current, also when phases run one at a time or none is in progress)

## Verification

- **The run view** is proved by tables of cases over real records: the bar's fill and marker through a whole run, requirements begun by hand, a split, an audit that adds phases and a continuation; the header's text in each order of precedence; every settings row before and after its moment; every terminal answer.
- **The engine and its routes** are proved with scripted sessions, as the suites do today: a run from source material with every choice made first, defaults saved on one PRD and followed by another, a crash between the two writes of a save, Resume them all with one phase that can't, and a question block that is absent, empty, doubled, well formed, before a stage's report, or followed by a **Resume** that couldn't start. So is a question asked through each agent's own tool, with and without a block.
- **A check that can't finish** is proved for a phase, an audit and the final pull request: the choice is offered, the press goes on when the check fails again, stops to ask again when it finishes with a different result, and isn't offered for an unreadable plan or a check cut short by an exit.
- **The readers** are proved on recorded output from each of the four agents: a running command shows before it ends, and its output never reaches a card.
- **GitHub** is proved with a stand-in `gh`: both shapes of check, two workflows with a check of the same name, no checks, checks refused while the state reads, several pull requests, a timed failure that leaves the merge offered, a merge session that ends during a timed reading, one that merges between two readings with a new head and a check still running, one that last read as conflicting and then merges, one closed and reopened, and the timing under a controlled clock.
- **The pages** are proved in a headless browser against the 52 mockup states: what each shows and which controls it has. Measurements at 1,280 by 900 and 1,050 by 1,120 cover AC-NOW-03. At 390 wide, every page is checked for sideways scrolling.
- **A lost connection** is proved in the same browser on a running card, a stop, a review and a finished session: their words, the disabled controls, the line in the command's place with and without `kiln status`, and unsent text still there after reconnecting.
- **The same choices everywhere** (AC-SAME-01): one test reads the Models and Settings rows at each kind of start, at both reviews, during a run and at the merge, and compares keys, order and names.
- **The guides** are proved by today's guide tests, extended to the new commands and to the list of what Kiln may do.
- **Existing suites** for behavior stay as they are. Tests of removed screens go with them, and each criterion they proved is proved on the page that now holds it.
- **A live proof** with each signed-in agent, once: a small session ends with a question block, and a new-session command opens and reads its file.

## Delivery

- **Before the build:** nothing for a person to set up. It uses the agents and the `gh` sign-in Kiln already needs.
- **Early merges:** none. The pages change together.
- **Expected build spend:** no paid service. The live proof is four short sessions on the accounts Kiln already uses.
- **Hands-on:** the product owner goes through one real run on the new pages before release, since how quickly a page reads can't be tested by a script.
- **Changelog:** entries under Added and Changed, with Highlights for the bar, the one start page, saved settings and GitHub's checks. It is a minor release.
- **After the build:** an older Kiln can't open a record this one has saved, and says so as today. Any Kiln left open is restarted.

## Criteria Coverage

| Criterion | Where |
|---|---|
| AC-JOURNEY-01, 02, 03 | The Bar |
| AC-JOURNEY-04 | The Header Line; Command Line |
| AC-START-01 | Which Page; Layout and Phone Width |
| AC-START-02 | Tabs, Addresses and Going Back |
| AC-START-03 | Every Choice Before Anything Runs |
| AC-START-04, 05, 06, 07 | The Start Card |
| AC-REVIEW-01, 02 | The Review Tab |
| AC-MODELS-01, 02, 03, 05 | The Tab and Its Editor |
| AC-MODELS-04 | Rows That Are Over |
| AC-MODELS-06 | Model Defaults |
| AC-SETTINGS-01 | Rows and When They Can Change |
| AC-SETTINGS-02, 03 | Phases at Once |
| AC-SETTINGS-04 | Letting Kiln Merge |
| AC-DEFAULTS-01, 02, 03, 04 | The Person's Defaults |
| AC-PLAN-01, 03, 04 | The Plan |
| AC-PLAN-05 | A Phase's Summary |
| AC-PLAN-02 | The Plan; The Tab and Its Editor |
| AC-NOW-01, 02 | One Card; What the Agent Said and Is Doing |
| AC-NOW-03 | Layout and Phone Width; Verification |
| AC-PARALLEL-01 | Phases at Once |
| AC-PARALLEL-02 | One Card |
| AC-PAUSE-01, 02 | Pausing |
| AC-PAUSE-03 | Resume Them All; One Card |
| AC-STOP-01 | One Card; A Session's Question; What a Stop Lacks |
| AC-STOP-02 | Terminal Commands |
| AC-STOP-03 | Stops of the Whole Run, and After a Restart |
| AC-STOP-04 | Stops of the Whole Run, and After a Restart; What a Stop Lacks; One Answer for Every Stop |
| AC-STOP-05 | One Card |
| AC-WAIVE-01, 02 | Going On Without a Fix |
| AC-SESSION-01, 02 | The Session Page |
| AC-SESSION-03 | One Answer for Every Stop |
| AC-MESSAGE-01 | Messages |
| AC-BACK-01 | Tabs, Addresses and Going Back |
| AC-ACCOUNTS-01, 02 | Accounts |
| AC-MERGE-01, 02 | The Card |
| AC-MERGE-03 | What GitHub Says |
| AC-SAME-01, 02 | Which Page; Rows and When They Can Change; Verification |
| AC-SAME-03 | Layout and Phone Width |
| AC-KEEP-01 | What Today's Pages Hold; The Tab and Its Editor |
| AC-CLI-01 | Command Line |
| AC-GUIDE-01 | The Start Card; Verification |

## Open Questions

None.
