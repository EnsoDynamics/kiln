# Technical Design: Kiln Parallel Phases

**PRD:** [Kiln Parallel Phases](kiln-parallel-phases-prd.md) · **Assumptions:** [Kiln Parallel Phases assumptions](kiln-parallel-phases-assumptions.md) · **UI contract:** [mockups](mockups/kiln-parallel-phases.html) · **Builds on:** [Kiln v1](../../prds/kiln-v1/technical-design.md), [Kiln Multi-Repository Delivery](../kiln-multi-repo-delivery/technical-design.md), [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md), [Kiln Pause Now](../kiln-pause-now/kiln-pause-now-technical-design.md), [Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-technical-design.md)

## Overview

Kiln's engine runs one activity at a time and holds the state of that activity once. This design gives a PRD up to three phases in progress, without a second way of running a build:

1. **One schedule.** A pure function reads the plan, what each phase waits for, which phases hold a place and what holds the run, and answers which phase starts now and why every other phase doesn't. The engine, the estimate, the plan rows, the header, the Accounts card and `kiln status` all read its answer. One at a time is the same function with one place and plan order.
2. **A lane for each phase in progress.** The state the engine holds once today (the session, its process control, a pending resume, the usage wait, the check in flight, a pause hold) is held once per phase. Work that isn't a phase runs in the one lane, as today.
3. **A workspace and branch for each parallel phase**, made by Kiln from the PRD's feature branch and removed by Kiln once its done check has seen the phase's work in that branch on origin. The session merges back by the Enso Method's landing steps; Kiln judges the result and commits, merges and pushes nothing.

The rest follows from those three: pause holds and usage waits become per phase, an account's threshold is worked out from the phases on it, and the page and the status report list every lane.

## Existing Code

**Posture: Preserve.** Everything this design touches is published and in use.

- Reused unchanged: the plan reader and its Start checks; route choice (`chooseRoute`) and its forecast; a session's launch, output reading, progress steps and recovery; the usage wait and its resume; the takeover gate, its stop, Cancel and hand-back; the done check's Closed, Committed and Pushed rows for a phase in the PRD's worktree; worktree setup (`addEntryWorktree`); the catch-up's way of bringing a commit in from origin and fast-forwarding a worktree to it; the command journal; the completion audits, the preflight, the test-fix batches and the pull request session.
- Reused, held once per phase where it is held once today: the engine's current session and everything keyed to it. `record.phases[key]` already holds a phase's stop, wait, sessions and repository facts by phase, and stays the durable truth.
- Reused, with a field added: settings, phase facts, the recorded plan, the takeover record, the snapshot, the status report, journal instructions.
- Behavior to keep that the code alone doesn't make obvious:
  - **With One at a time and no parallel phase in progress, nothing a person or a script can observe changes** (AC-MODE-01). The existing suites are the proof and are not edited to fit.
  - A hold reaches a running session only through the gate's three responses. A per-phase hold adds no other effect.
  - The journal applies one instruction at a time and refuses another while one is applying; it doesn't queue. Every instruction but a launch settles when its effect is recorded. A launch settles when its session's start is seen, or, when none is seen, when its process ends. §Phases in Progress says how several lanes share it.
  - Kiln has never deleted a branch or removed a worktree it could still need. The removal here is the one exception and is bounded by §A Parallel Phase's Workspace, Removal.
- **Design to Build:** the Phases run choice and its block are built on the screens the PRD names: Documents found, a requirements run's final review, in its How Kiln will deliver it panel beside Start the build (MODE-002), and a run's Settings for this PRD. The setup panel shown when a PRD's folder is missing shows the same How Kiln will deliver it part and keeps it as it is.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Shape of the engine | One scheduler and a lane per phase in progress: §Phases in Progress. | The single-activity assumption is in the engine's fields, not its record. Keying the fields by phase keeps every existing behavior of one phase and adds none. A second "parallel engine" beside the first would double every state Kiln already handles. |
| The command journal | One for the run, shared by every lane, applying one instruction at a time: §Phases in Progress. | The single applying instruction, the automatic dispatch, the engine's one pending dispatch, the rule that any open receipt blocks the next, and the record's one proof of the last applied instruction (read when a restart settles an open receipt) are each held once. Keeping them once costs only a busy refusal while a launch starts: seconds in Kiln's run records, as long as today for a launch that hangs before its start, and limited by no criterion. |
| One at a time | The same schedule with one place, plan order and no dependency rule. | AC-MODE-01 requires today's behavior exactly, and AC-MODE-04 lets a run move between the two choices with phases in progress, which two code paths couldn't hand over cleanly. |
| Reading what a phase waits for | A new strict reading (§The Schedule, What a phase waits for) beside the existing lenient one, which keeps serving the Start checks. | AC-START-02 turns an uncertain list into "every earlier phase"; the lenient reading passes over what it can't read. Changing the Start checks to the strict reading would refuse or pass plans differently at Start, which no criterion asks for. |
| Who makes and removes a parallel phase's worktree and branch (TREE-001 part) | Kiln makes both before the session starts and removes both after the done check passes. The session is told they are the parallel-session worktree the method calls for, already made, and to leave them in place. | Kiln's done check and a resume both need them after the session ends: the check reads the branch's tip, and Codex and Cursor reopen a conversation only in its folder. A session clearing its own by the method's worktree steps would remove the evidence before Kiln has checked it and leave a stopped phase with nowhere to resume. |
| The branch's name and reach | `wt/<PRD folder name>-phase-<id>`, local only, never pushed. | The method's own form for a parallel session's branch, so a person reading `git worktree list` sees what the method would have made. The method lets an orchestrator assign the branch. |
| Where the branch is cut from | The PRD's feature branch in the PRD's worktree, after Kiln has fast-forwarded it to origin's. | AC-TREE-01: the phase starts with the work of every phase it waited for. The method's last landing step fast-forwards the PRD's worktree, but may be refused and only says so in a wrap-up, so Kiln doesn't rely on it. A fast-forward makes no commit, so AC-MERGE-02 holds. |
| Proof that a phase's work has merged back | In each repository, the phase's branch tip is an ancestor of origin's feature tip, and nothing else. Where the branch is gone the row fails: §Merging Back and the Done Check. | It is exactly "its work is in the feature branch on origin", holds after the method's rebase and push, and needs nothing from the session but the landing itself. It is the only proof that covers every repository and gives the pushed commit the scope and commit-count readers need: a reachable Closed line covers one repository and is its own row, a tip recorded at the last push seen is seconds old and from before the rebase, a missing branch can't show whether `-d` or `-D` removed it, and a ref Kiln kept would write into the repository something the skills don't. |
| Where the plan is read once In parallel is chosen or a parallel phase has started | One commit: whichever of the local and origin's feature tips contains the other (the local tip while origin has no such branch), until the run ends. | AC-SPLIT-01. A parallel phase closes its document in its own worktree, so the PRD's working files no longer show it, and a commit is read whole, where working files can change under the reader. Origin's tip alone would miss unpushed phase documents at a start from a branch ahead of origin; it is the commit the next phase is cut from. |
| The billing hold in a parallel run | One hold for the run, which starts nothing new and holds every lane's automatic resume while running sessions carry on; every other launch or resume runs its own billing check, a failing one writes no second hold, and a passing one clears only its own phase's hold: §The Schedule, What holds the run. | Refusing every other phase's Resume up front would refuse a Codex phase, which has no billing check, or one on another agent or model whose check would pass. Letting any passing check clear the hold would clear it on evidence about a different route, since the hold's recheck also re-reads its phase's completion rows. No Billing Safeguards criterion speaks to several lanes; this is the reading that keeps every one of its criteria true per launch. |
| A phase starting in its own workspace that would land on an account at its limit (STOP-001 part) | Held back unstarted, holding no place: §The Schedule, Held back for an account. | Its place stays free for a phase that can use another account. Launched by today's rules, it would be refused before any work and then wait for usage holding a place it can't use. |
| A pause of one phase | A hold per phase in the takeover record: §Pausing. | AC-STOP-03: the hold protects one owner for a conversation and its folder, which is now one phase's. |
| The run's Pause now | Its own instruction, which writes a hold on every running phase that can take one and a run pause that stops new starts: §Pausing. No command for it. | One press must be one admission, so two phases can't be caught between "pausing" and "not asked". AC-STOP-02 gives `kiln take-over` to one phase and names no command for the run, as Pause Now kept Cancel in the browser (PAUSE-002). |
| An account, for the threshold | The agent's signed-in account, as Accounts and Usage defines it. The figure is worked out where thresholds enter route choice and the card. | One seam each for the launch and the card, so no other reader of a threshold changes. |
| Status tokens | The top-level token is always the run's. While one phase holds a place, its token and the run's are today's token, unchanged. While more than one does, each phase in progress has its own. A phase's token covers its target; its stop, wait, sessions, done and repository questions; its live view and unsent replies; its lane's session and attempt; and its controls' availability, worked out from its own lane's busy state and the run holds that withdraw them (run pause, billing hold, exit hold). The run's token covers the execution, controller epoch, pause request, settings, authorization, billing and exit holds, after-delivery, the run's own controls, and which phases are in progress and in what state. Neither token includes the journal's busy flag or the run-wide control revision: admission refuses a busy journal before comparing tokens. | One run-wide token would go stale with every other lane's check, launch or step, so a script could rarely act on one phase while another works. Gaining or losing a second phase in progress starts or ends an activity, which makes the token stale today anyway. |
| The estimate | Worked out by the engine from the schedule, for both numbers at once. | AC-EST-01: the other number's figures show at once, and AC-EST-02 requires the estimate to be the plan as Kiln would run it, which only the schedule knows. |
| The sixth progress step | Stored as `Push`; shown as **Merge back** for a parallel phase. | Saved records, the status report's step names and the optional-steps request keep one set of names. |
| Development deployments | A delivery checkpoint is accepted only from a phase working in the PRD's worktree. A parallel phase's assessment is accepted as today; its request to prepare a checkpoint is refused with that reason. | A checkpoint is pinned to the feature branch in the PRD's worktree, and the method ties a mid-build merge to an `**Early merge:**` line, which makes its phase run alone (AC-ALONE-01). |

## The Schedule

One function, with no I/O, takes the recorded plan, each phase's state, the Phases run setting, what holds the run and a forecast of the next launch's account, and returns for every phase that hasn't started the one reason it isn't running, plus the phases to start now in order. Every rule below lives there and nowhere else.

### What a phase waits for (AC-START-02)

Read from a phase document's `## Phase dependencies` section alone, in five steps:

1. Remove `**` and `__`. Replace each link to a `phase-*.md` file with that phase's id. A link to a file that isn't a phase document is an item that doesn't read (the table's last row).
2. If the section is now `None` or `None.` and nothing else, the phase waits for nothing. Any other text that starts with None falls back (the table's last row).
3. Delete parenthesised text, nested parentheses included. That is where the method puts what a phase needs, and the closing parenthesis bounds it.
4. Break the rest into items at blank lines, at list bullets (`-`, `*`, `+`) and at `;`. A wrapped line continues the item before it.
5. Every item must read as `[Phase|Phases] ID {(, | and | , and) [Phase|Phases] ID}`, then nothing, a `.`, or a description. A description is introduced by ` — `, ` – `, ` - ` or `: ` and runs to the end of the item. An ID is digits and letters in turn: `2`, `2a`, `2a1`.

| The section | Reading |
|---|---|
| Every item reads, no description names a phase (no word shaped like an id stands alone in it), and every id names a phase earlier in the plan, a cancelled one included (not the phase itself, its split ancestors or its parts) | Those phases |
| `None`, with or without a period, and nothing else | Nothing |
| Missing or empty; any item that doesn't read (a sentence, a range such as `2–4`, "all prior phases", a link to a file that isn't a phase document, a sentence after the last id); a description that names a phase; an id that names no earlier phase | Every phase before it in the plan |

For example, `2 (the queue), 7 (the card)` waits for 2 and 7; `4 and 5 (the records)` for 4 and 5; `[2b](phase-2b-retry-card.md) — the card` for 2b; `None — first phase.` for every earlier phase.

The reading parses ids first, then the description, and checks the description for phase names, so `2 — the queue, 3` waits for every earlier phase rather than taking 2 alone. Against about 1,600 real sections, this rule reads about 58% as phase lists or None; every fallback sampled carried words that could add to or qualify a dependency, which is the case AC-START-02 sends to every earlier phase.

Two rules then apply to the result. A part of a split phase also waits for whatever each of its split ancestors waits for, read from the split record's own section by the same table. A named phase that was split stands for every one of its parts, at any depth. The reading of each phase is saved with the recorded plan (§Data Models), so the page and the status report show what the engine acted on, and it is left out of the comparison that detects a changed plan.

A phase **can start** when every phase it waits for is done: passed its done check, closed before the run, or marked complete.

A cancelled phase (Kiln Home Next Step AC-READ-01) counts as done here: a phase that names one doesn't wait for it, and "every phase before it" means every phase before it that isn't cancelled. A named split phase whose parts are all cancelled is done; one with some parts cancelled stands for the parts left. A cancelled phase's work is out of the plan by decision, so there is nothing to wait for, and the Start checks already accept a dependency on a cancelled phase.

### Which phases start (AC-START-01, AC-ALONE-01, AC-MODE-04)

- **Places.** The maximum with In parallel chosen, one with One at a time. A phase holds a place from the schedule's decision to start it until it is done. The next pass therefore already counts a phase whose workspace is being made, whose launch checks are running or whose launch waits for the journal. Until its first launch is dispatched, its card is today's view of a phase that is starting. A phase whose first launch hasn't been dispatched gives back its place at once when something in §What holds the run comes to stand, whether its own setup met it (step 1's fast-forward, the read of origin) or anything else did, and when the schedule, taken again from a plan another read has recorded, no longer starts it. Its setup ends after the step under way. From then its row says what it waits on (AC-PAGE-04) and it has no card; a run pause waits on it only until then, and giving back its place can't end the pause. A workspace already made for it stays listed in its facts as a prepared workspace. §Made by Kiln step 3 brings it forward if the phase next works in its own workspace, and §Removal removes it otherwise. A phase whose own setup records a stop on that phase before any session, as step 3 can, is at Needs you and keeps its place; so does one whose first launch is the one the billing hold is on. Letting its setup go on to dispatch would build a whole phase under a pause (AC-STOP-02 starts no new phase). Keeping its place without a session would leave a card and a count with nothing behind them. Counting a phase only from dispatch would let a pass during another phase's setup start more than the maximum, or start a phase that runs alone beside it.
- **In parallel.** Take the phases that can start, in plan order. Each starts while a place is free. A phase that runs alone stops the pass when it is reached: nothing after it starts, and it starts once no phase holds a place.
- **Runs alone.** A phase runs alone when its document has an Attended or Early merge line, or when its Phase-specific notes open `First step: merge Phase <id>` (Kiln Continue Added Phases, §Preparation document contract), wherever the phase stands in the plan, recognized by that opening as the preparation extractor recognizes it. Kiln runs the preparation only where it does today, for the first eligible phase of a continuation or of a start from the base branch: there the preparation, its check and the implementation all take place in the PRD's worktree, where the preparation's bindings and checkpoint point. Any other such phase is launched as under One at a time, with today's prompt, which grants no merge. Kiln adds no authority for it, and a session that can't make the merge stops at Needs you as it would today, still running alone. Since nothing starts beside such a phase until it is done, a phase that needs the merged-in work starts from a feature branch that holds it.
- **One at a time.** When no phase holds a place, the first phase in plan order that isn't done starts, as today, whatever its dependencies say.
- **Where a phase works.** Until a phase's first launch is dispatched, each time its setup runs (the pass that decides it, or a Check again or Resume after a stop or billing hold before dispatch, a restart included) it works in the PRD's worktree if it runs alone, or if One at a time is chosen and no other phase holds a place. Otherwise it works in its own workspace. Its first dispatch fixes this for the life of the record. One dispatched in its own workspace is a parallel phase (§A Parallel Phase's Workspace), recorded by `parallel.startedAt` at that dispatch, and stays one after a change to One at a time. Nothing starts beside one dispatched in the PRD's worktree until it is done. A reused session record with no run takes the new launch's folder as its working directory.
- **Work that isn't a phase** (the preflight, an audit, a test-fix batch, the pull request session) is due exactly when it is today and starts only when no phase holds a place (AC-AUDIT-01). Phases an audit adds are phases in the plan and start by the rules above.

### What holds the run (AC-STOP-01)

Nothing new starts while any of these stands; running phases carry on and merge back:

- a run pause (§Pausing), a Pause after request once made, or the pause it becomes;
- a stop that isn't one phase's: a plan that can't be read, including one whose origin can't be reached ("Couldn't reach origin", naming the repository; §The plan), a PRD's worktree that can't be fast-forwarded (§A Parallel Phase's Workspace) or whose feature tip and origin's have diverged (§The plan), a billing approval that is pending (below), an exit that is underway;
- recovery after a restart: until every phase that was working when Kiln stopped is running again, done, or shown paused because a Pause now was pausing it.

A phase stopped at Needs you, paused on its own or waiting for usage holds its place and holds nothing else; the phases that wait for it don't start because it isn't done.

**A pending billing approval.** The run has one billing hold: an approval covers the whole execution (Billing Safeguards AC-BILL-05), and the override it reports applies to every launch on that agent. While it stands, nothing new starts and no lane's automatic resume runs. Running sessions carry on (its AC-RUN-04). Any other launch or resume runs its own billing check (its AC-RUN-03), whether it is a running lane's next launch or a person's Resume or Resume now on another phase. If the check passes, the launch goes ahead. If it finds a problem, nothing starts and nothing is spent, and no second hold is written: a lane's own launch keeps its place and its pending resume and is checked again once the hold clears; a person's instruction is refused with the check's reason and "billing needs a decision first", and the phase stays as it was. A passing check clears only a hold on its own phase; another phase's hold clears only through that phase's own recheck.

### Held back for an account (AC-STOP-01, STOP-001 part)

Before a phase starts in its own workspace, the engine forecasts its launch as the launch itself would choose it, at the thresholds of §Thresholds. If the forecast lands on an agent that a phase of this PRD is waiting for usage on, the phase is held back: it holds no place, its row says which account it waits on, and the pass goes on to the next phase that can start. It is looked at again when that wait ends or the forecast changes. A phase that runs alone is launched as today.

The first phase to meet a limit still finds it by being refused, as today, and waits holding its place. The hold-back applies to those after it.

### The plan (AC-SPLIT-01)

Once In parallel is chosen or a parallel phase has started (one with `startedAt`), the engine reads the plan from one commit in the PRD's repository: whichever of the local feature tip and origin's feature tip contains the other, or the local tip while origin has no such branch. It is the commit step 1 of §A Parallel Phase's Workspace, Made by Kiln leaves the PRD's worktree at, and the one the next phase's own workspace is cut from. Origin's tip alone could miss phase documents the first phase is cut with: a run may start from a branch with commits not yet on origin, since Start pushes nothing and only Start the build after a requirements run pushes first. The existing reader for a plan at a revision serves it, and the commit is the baseline the next read is reconciled against. A split made by a running phase therefore joins the plan once it is in the feature branch on origin, and its parts start by the rules above.

When neither tip contains the other, the history has diverged. That is a stop of the whole run naming the repository and both tips, as step 1's refused fast-forward is (§What holds the run), and Kiln neither merges nor resets.

Once a parallel phase has started, reading at that commit lasts until the run ends, the same condition that keeps step 1 fast-forwarding, so a run switched back to One at a time never returns to reading working files partway through: they could be behind the plan the run has been following after a refused fast-forward. Before Start, and in a run that has had no parallel phase while One at a time is chosen, the plan is read as today.

The schedule decides from the plan at the last commit Kiln chose; it doesn't read origin on every pass. While the plan is read at a commit, origin's feature tip is read where Kiln reads origin anyway: in each done check, in Check again and a person's plan action, and once in each pass that is about to start a phase, where the PRD's repository's read serves both the plan and step 1. Start, restart recovery and a change to In parallel all lead into one of these two, so none needs a read of its own. When the commit chosen differs from the one the plan was read at, the plan is read again and the decision taken again before anything starts.

**One read at a time.** The run's plan reads take turns in one queue, as additions to the workspace do today: a read starts once the one before it has recorded its plan. A turn reads origin's feature tip in the PRD's repository, chooses the commit by the rule above, and reads and reconciles the plan at that commit with the reader for a plan at a revision. Its origin retry window, below, starts with its turn. Because each turn reads origin itself, the plan's commit only moves forward through Kiln's own reads; one that went back can only come from a person moving a branch, and today's reconciliation already refuses a completed phase whose scope went back. A done check, a pass about to start a phase, Check again and a person's plan action each take a turn.

Each read of origin is retried as the done check retries it today: every 5 seconds for 2 minutes, with a wake from sleep restarting the window. A pass's read that still fails is a stop of the whole run whose fact is "Couldn't reach origin", naming the repository (§What holds the run). Running phases carry on and merge back; nothing new starts until the person rechecks the stop, as for any plan stop. A parallel phase's own done check that can't reach origin stops that phase, as today; the run's stop likewise waits for the person, because the PRD gives a run no state or header line for waiting on origin.

A phase working in the PRD's worktree keeps today's done check in full, working files included; its split joins the schedule at that check, which requires it committed and pushed anyway.

## Phases in Progress

**A lane** holds, for one phase in progress, what the engine holds once today: the session and its process control, a pending resume or launch request, its drive from launch to the done check's result, any check or recheck in flight, the done check included, the usage wait's watch, the work and commits shown at a stop, the launch's billing summary and the takeover's reconciliation. Its drive and its checks in flight are the lane's busy state: a phase's controls are busy only while its own lane is. The run keeps one each of: the journal, the plan and its reads, one at a time, the account readings, the exit hold, the Pause after request, the billing hold and the completion audits; starting the run, preparing a continuation and an exit stay the run's.

- **The scheduler** runs after every event that can change the schedule's answer (a session ends, a check finishes, an instruction settles, the plan moves, a wait ends, a setting changes) and starts what the schedule says. It never waits on a session.
- **Saved state.** Lanes write the one record. No path may copy the whole record, await, and write the copy back, since that would undo another lane's write: each write changes its own phase's facts and the fields it owns. Mark complete and Check again's verify do this today when a step of theirs fails, and are changed to put back only the fields they own. The audit paths that do the same run with no phase in progress and stay as they are.
- **Instructions name their phase.** Every journal instruction that acts on one phase, automatic ones included (a launch, the resume after a usage wait), carries the phase and is admitted against that phase's status token. Instructions that act on the run are admitted against the run's.
- **One journal, one instruction at a time.** Launches of two phases follow one another: the second is admitted once the first's session has been seen to start, which takes 2 seconds at the median in Kiln's run records and up to about 35 seconds for Claude Code when the person's MCP servers load first, and at most 8 seconds for Codex. A Cursor launch is bounded by its own deadlines (the CLI lock, folder trust, 90 seconds to open the conversation, 15 seconds to confirm the prompt) and fails rather than waits past them. An automatic instruction that finds the journal busy is not a failure and leaves no failed receipt; the scheduler takes it up again at its next pass. A person's instruction, the run's Pause now included, that finds it busy is refused as busy, as today, and can be pressed again once the launch has started. A Claude Code launch whose start is never seen holds the journal until its process ends or Kiln stops, as today; the phases already running carry on meanwhile (Design Decisions, The command journal).
- **Restart.** Each phase holding a place is recovered by today's rule for the one activity, applied to its own latest session, and the run is held as §The Schedule says until that is done (AC-STOP-01, last row). A phase whose first launch hadn't been dispatched when Kiln stopped holds no place after the restart, and the schedule decides it again, unless its record holds a stop of its own or the billing hold on its launch. Such a phase keeps its place (§Which phases start, Places), and Check again or Resume runs its setup again.
- **Exit, Ctrl+C and keep-awake** act on every lane's session as they act on the one today: an exit is finished when every session has reached the point it waits for, and Kiln keeps the computer awake while any lane is working.
- **Usage waits** are per phase already in the record; each lane watches its own and resumes its own. A wait's automatic resume doesn't run while the run is paused or a billing approval is pending.
- **Helper commands a session runs** (`kiln add-repository`, `kiln delivery`, `kiln audit`, `kiln preparation`) are resolved to their PRD and phase from the folder they are run in, which is a parallel phase's workspace or the PRD's.

## A Parallel Phase's Workspace

### Made by Kiln (AC-TREE-01, AC-TREE-04, AC-MODE-03)

When a phase's setup works in its own workspace (§Which phases start, Where a phase works), and before any session:

1. **Bring the PRD's worktree current.** In each repository whose feature branch is on origin, read origin's tip, bring that commit in and fast-forward the PRD's worktree to it (`merge --ff-only`), as the catch-up does. No remote-tracking ref is written, so the read can't make a session's own fetch fail. A refusal, from diverged history or files in the way, is a stop of the whole run that names the repository and both tips; Kiln doesn't merge or reset. A fast-forward that fails only because another git process holds that worktree's lock is tried again for a bounded time and is not a refusal: a landing session's last step fast-forwards the same worktree. Once a parallel phase has started in the run, Kiln does the same before starting anything that works in the PRD's worktree. A run that has had no parallel phase makes no fast-forward, as today.
2. **Make the workspace.** Its folder is named `<PRD folder name>-phase-<id>`, as its branch is, and sits beside the PRD's workspace folder, in the folder that holds it; for a one-repository PRD whose worktree isn't directly inside its workspace folder, it sits in the folder that holds that worktree. It holds a worktree of every repository set up in the PRD's workspace, each under that repository's worktree folder name (AC-FOLDER-01 in Kiln Find Repositories Anywhere), which for the PRD's repository is its short name, each on the new branch `wt/<PRD folder name>-phase-<id>` cut from the tip of that repository's feature branch in the PRD's worktree.
3. **Use what it made; clear or refuse what it didn't.** A workspace and branch this phase's facts list are used as they stand, except that each branch no session of the phase has used, its tip still the recorded starting commit, is first fast-forwarded to the tip of that repository's feature branch in the PRD's worktree by `merge --ff-only` run inside the phase's own worktree, and the new starting commit is recorded. A folder or branch at this phase's name that the facts don't list is cleared, by §Removal's unforced removals, only when every worktree in it is one of the PRD's repositories on the phase's branch, the branch's tip is in origin's feature tip in every repository (a branch the facts don't list has no recorded starting commit to be confirmed against instead), and each unforced removal succeeds and leaves the folder empty, which is then removed; Kiln deletes no file it didn't make. Otherwise, or when that fast-forward is refused, the phase stops at Needs you before any session: the page names each folder and branch, says they may hold work that hasn't merged back, and asks the person to bring it in or remove them. Check again repeats this step, Start again meets it too, and Mark complete makes no workspace.

The session's working folder is the phase's workspace, with the PRD's workspace allowed as the workspace's repositories are allowed today, since the method's last landing step acts there. The workspace, its worktrees, the branch and each repository's starting commit are saved in the phase's facts.

When a parallel phase's session asks for a repository (`kiln add-repository`), the engine adds it to the PRD's workspace by today's rules if it isn't there, then adds the phase's own worktree of it on the phase's branch, and answers with that path.

### What the session is told (AC-TREE-03)

A parallel phase starts from its own prompt template, one for a single repository and one for a workspace, beside the two existing ones, and resumes with its own sentence. They say, in place of the lines about working alone:

- other phases of this PRD are being built beside it, each in a workspace of its own;
- this workspace and branch are the parallel-session worktree the Enso Method calls for, already made from the PRD's branch, so it makes no other, switches no branch, and brings no other branch into this branch or the PRD's beyond landing its own work: bringing the PRD's branch current with the shared branch is done outside this phase, in the PRD's worktree, by the sessions that work there: at its start, by the method's rule for a split PRD's branch, a phase that runs alone or started under One at a time, and after delivery the merge session, which merges each base branch into the feature branch;
- it works by the method's rules for working beside another session, and when its work is finished it lands on the PRD's feature branch by the method's landing steps, the last of which fast-forwards the PRD's worktree, whose path the prompt gives;
- in a repository where origin has no `<feature>` branch yet, the first landing step rebases onto the local `<feature>` branch instead of `origin/<feature>`, and the landing push (`git push origin HEAD:<feature>`) creates it on origin; a push rejected because another phase created it first goes back to the first step, which then finds `origin/<feature>`. Kiln itself pushes nothing;
- it is finished when its phase document has its Closed line, nothing is uncommitted, and its work is in the feature branch on origin in every repository it changed;
- Kiln runs the method's "Clean up at wrap-up" step for this workspace once the phase's done check passes, so the session leaves the workspace and branch in place; the method lets an orchestrator that assigns the branch decide this;
- it stays inside this workspace and the PRD's.

The prompt names the method's rules and does not restate them. It doesn't use the method's `Parallel: yes` line, which tells a session to make a worktree.

### Removal (AC-TREE-02)

Removal follows the record, not the event. On every pass the scheduler removes the workspace of each parallel phase that passed its done check (it has a recorded pushed commit; one marked complete has none) and has neither `removedAt` nor `removalRefused`. Kiln removes a parallel phase's workspace or branch then, or for an unlisted leftover at §Made by Kiln step 3, or for a prepared workspace (below), and at no other time. A run in Folder missing removes nothing, because the fast-forward would need the PRD's worktree. So a phase whose check passed just before Kiln stopped is removed at the first pass after the restart, and a removal stopped partway is finished. Kiln removes each worktree (`git worktree remove`, never forced), deletes the branch in each repository, removes the empty folder and records `removedAt`. The branch has no upstream, so git's unforced delete (`branch -d`) judges it against the branch checked out where the command runs. Kiln therefore confirms again that the branch's tip is in origin's feature tip, brings the PRD's worktree current (§Made by Kiln, step 1) and deletes the branch from there. In a repository the phase didn't change, the branch's tip is confirmed against its starting commit rather than origin's feature tip, and `branch -d` from the PRD's worktree accepts it. A worktree or branch already gone is passed over. A removal git refuses, or a branch whose PRD worktree can't be brought current, is left, recorded as `removalRefused`, shown on its row and not tried again; the phase stays done and the run carries on, and the next start meets that fast-forward as step 1 does.

**A prepared workspace.** A workspace listed without `startedAt` was made for a first launch that was never dispatched, so no session ran in it. Kiln removes it by the unforced removals above in two cases: when its phase's setup is about to work in the PRD's worktree, before anything else that setup does, and at any pass where its phase is cancelled or done, marked complete included. Each branch's tip must still be the recorded starting commit, as for a repository a phase didn't change. `branch -d` from the PRD's worktree accepts it without a fast-forward first, since that commit was the feature tip there when the branch was cut. A removal that succeeds drops the entry. A refusal is recorded as `removalRefused` and shown on its row, and a phase whose setup is about to work in the PRD's worktree still starts there.

A phase marked complete keeps its workspace and branch (AC-MERGE-03), and so does one left by a reset or a run that never finishes. Before a resume, a worktree that has gone while its branch remains is made again from the branch; with the branch gone too, both are made again from the feature branch and the Needs you page says so.

**A start from the Folder missing page never makes a fast-forward.** Start runs as a journal instruction, and the scheduler doesn't run while an instruction is being applied; Start's last step asks for a pass, which begins only once Start's receipt has settled. So every phase's own workspace, and the fast-forward that comes before it, is made after Start has ended, and the Git limits AC-SAFE-03 in `docs/changes/kiln-missing-worktree-recovery/kiln-missing-worktree-recovery-prd.md` sets for Start stand unchanged, with no exception beyond AC-SAFE-04's. An existing-branch Start judges the stopped phase inside itself, by the explicit Resume's done check. When that check passes for a parallel phase, Start only records the phase as done; its removal, including the fast-forward and the branch delete it makes, is done by a later pass under §Removal's rule. While the run is in Folder missing the scheduler starts nothing. Start's busy test covers every phase in progress, not one session: Start is refused while any phase's session process is still running or a pass is under way.

## Merging Back and the Done Check

### The check (AC-MERGE-01, AC-MERGE-02)

For a parallel phase the rows are:

| Row | Judged |
|---|---|
| Phase doc closed | In the plan its own turn records (§The plan, One read at a time). In the PRD's repository, that turn's read of origin also serves the Merged back row, so the commit holds its landing whenever that row passes. The check makes this one plan read and doesn't compare it with a plan another lane records meanwhile; today's "the plan changed during completion checks" comparison applies only to a done check that reads working files |
| Everything committed | In each of its own worktrees that exists |
| Pushed, shown as **Merged back** | In every repository of the phase's workspace: those it was made with and any it added itself (`kiln add-repository`, §Made by Kiln). A repository another phase added to the PRD's workspace after this one started isn't judged and is listed as not in this phase's workspace. With origin's feature tip read and its commit brought in, the phase's branch tip is an ancestor of that tip. A repository the phase didn't change passes at its starting commit, judged before origin is read, so it passes while origin has no such branch. In a repository the phase changed, origin having no such branch fails the row as not yet merged back. Where the branch is gone, in any repository, the row fails, saying Kiln can't tell, and the phase stops at Needs you like any failed done check (§A merge back that isn't finished). An origin that can't be reached is retried and then reported as unreachable, as today, never as work that hasn't merged back |

Passing records, per repository of its workspace, the branch tip as the phase's pushed commit, so the readers that later prove a completed phase's scope and its place in the feature branch work unchanged. Its commit count is the commits reachable from that tip and from neither its starting commit nor another phase's recorded tip.

The Merge back step is current from the first `git rebase`, `git merge`, `git pull` or `git push` the session runs once its Commit step has started, read where the Push step's start is read today, so an agent whose output shows no such step today shows none here. The `git fetch` before that command doesn't start it: in Kiln's run records the last fetch comes a median of 19 seconds earlier (90th percentile 29), with only reads or a wait on tests already started in between, while sessions also fetch at other times and one waited an hour on its tests after fetching, so starting at the fetch would show Merge back through a long test wait. A rebase or fast-forward run by pre-commit validation counts once the Commit step has started, so the step can start at most a few minutes early, while the session is already bringing in other work.

### A merge back that isn't finished (AC-MERGE-03)

A session that ends with the check failing is a stop at Needs you like any other: the phase keeps its place, its workspace and branch stay, and resuming reopens it there. Its page names the workspace and says that marking it complete keeps the workspace and starts the phases that wait for it without its work. Marking complete is today's `waive-and-advance`; it records no pushed commit, so nothing later claims the work is in the feature branch.

When the check failed because the branch is gone, the page instead says the workspace and branch are already gone, says whether the phase document's Closed line is in origin's feature tip, and offers Mark complete, which starts the phases that wait for it and records no pushed commit. A resume makes both again from the feature branch (§A Parallel Phase's Workspace, Removal).

### Bringing in another's work (AC-PAGE-02)

A card at Merge back names the other phases that have a recorded pushed commit and were done after this phase started. No git read is needed, and a phase marked complete is never named.

## Pausing

### One phase (AC-STOP-03)

The takeover record holds a hold per activity in place of one (§Data Models). A hold is admitted, stopped, cancelled, released and handed back exactly as today, against its own live target, and rests only its lane. The scheduler carries on; the phases that wait for the held phase don't start because it isn't done. `kiln take-over`, a phase's session page, a message, a reply, Resume and a terminal takeover each act on the phase they name (§Interfaces).

The pausing panel's lid line is replaced by one saying the others carry on while the schedule shows another phase running or able to start; otherwise the panel is today's.

### The run (AC-STOP-02, AC-STOP-03, STOP-002)

**Pause now on the run's page** is one instruction, offered while at least one running phase has a live target that can take a hold. Admitted once, under the boundary a single takeover uses, it:

- writes a hold on every running phase that can take one, each as a takeover of that phase;
- lists every running phase that can't (an agent with no live target, as Codex) as finishing, with the reason;
- records the run pause, which holds the run (§The Schedule).

The pausing panel has a row per phase: stopping after its current command, stopped, or finishing its phase first and why. The stop is when every held phase has stopped and every phase the pause can't hold is done.

A held phase always comes to rest paused, however its session ends. If its session ends under the hold, the exit is its stop, as in Kiln Pause Now's design ("The attempt's end is also the stop"), and its completion waits for an explicit hand-back, as it does today. Since the run's Pause now is offered only while a running phase can take a hold, at least one phase always comes to rest, and its Resume ends the run pause. A phase that comes to rest with its work finished is advanced by Resume's existing recheck.

The run pause ends, and the schedule starts again, when:

| Event | Then |
|---|---|
| The person hands back or resumes any phase holding a place, however it came to rest (Resume on a paused phase, Resume now on one that was already waiting, or any other hand-back) (STOP-002) | The run pause is removed. Every other paused phase stays paused with its own Resume |
| **Cancel** before the stop | Each hold not yet at its stop is withdrawn as Cancel withdraws one today, and the run pause is removed. A phase that had already stopped stays paused with its own Resume |

**Pause after** keeps its record and its commands. While more than one phase is running its label reads Pause after these phases; it starts nothing new and becomes the pause once no phase is running.

After a restart, a run pause still stands, each held phase is paused or pausing as Pause Now's recovery decides for one, and nothing starts.

## Thresholds

### The figure (AC-THRESH-01)

With In parallel chosen and fallbacks used at a threshold, the figure for an agent's account is its own threshold less 5 for each phase on it beyond the first, floored at 1. A phase is on the account of the agent its session runs on, or will run on once launched: the same answer the engine already gives for "which agent is this activity on". Only phases holding a place count.

- **In force now:** counts the phases on it now.
- **At a launch:** for each agent the route considers, counts the phases on it other than the one being launched, plus that one. The schedule decides one start at a time and a phase holds a place from its decision, so of two phases that can start together the second counts the first and the first doesn't count the second. An activity that runs alone finds no other phase, so it meets the agent's own figure.
- **For the next activity on the card:** counts the phases on it that the next activity doesn't wait for, at most one fewer than the maximum, plus that one.

These replace the per-agent thresholds at the two places they are read: where a launch's routes are built, and where the card's context is built. With One at a time, any other fallback setting, Model defaults and other PRDs, nothing is substituted. A session's saved launch record keeps the figure its first choice met, which is what the card later names for a session that started on another account.

### The Accounts card (AC-THRESH-02, AC-CARD-01)

Each entry gains the number of phases on it and, with In parallel chosen, the rule's figures at the chosen number and the figure in force. From those the card draws the mark, the line beneath the limits, and the tag (In use now, or In use by N phases). Entries with a phase on them come first, by count then by the earliest phase in plan order; the rest follow in today's order. The first entry's line about what happens next reads the schedule: the phase it would start first if a place were free, else the earliest phase that hasn't started, at the figure above.

## The Choice and the Estimate

### The setting (AC-MODE-01 to AC-MODE-05)

One optional setting on the PRD's record: absent is One at a time, present carries the maximum, 2 or 3. Nothing migrates, so every saved PRD and run has One at a time (AC-MODE-05).

Before a build starts, on Documents found or on a requirements run's final review, it is saved through the same settings route as the other settings on that screen, as the optional steps are. After Start it goes through the journal's existing settings instruction, as the optional steps do, and the schedule reads the new value at its next pass, which is what "applies to phases that haven't started" means here: places are recounted, and phases in progress keep how they started. On a run's page, Settings for this PRD shows the one line with Change, which opens the same block inline.

While In parallel is chosen, the block ends with the worktree line, and on Documents found the Worktree field's help drops its sentence about every phase working there in turn (AC-MODE-03). Nothing else is asked.

### The estimate (AC-EST-01 to AC-EST-04, AC-THRESH-03)

The engine lays the phases that haven't started out by running the schedule in steps: each step takes the phases the schedule would start together at the chosen number, counts them done, and repeats, with phases in progress taken as done. From the groups:

| Figure | Worked out as |
|---|---|
| Phases | Phases in a group of more than one, of all laid out |
| Time | The saving is one less the groups over the phases. Shown as the largest of a half, a third, a quarter, a fifth and a tenth at or below it; below a tenth, "Under a tenth less"; with no group of more than one, "No change". The line beneath gives the phases and the groups |
| Tokens | 2 points for each phase beyond the first in its group, as "Up to about N% more"; "No change" at none (EST-002) |
| Fallback line | Present with fallbacks used at a threshold. With one threshold across every agent in the run's routes, the figures from the maximum down to one phase; otherwise the rule in words |

The line beside the diagram says that phases the audits add are counted when they are added (AC-EST-03), and, when no group holds more than one phase, that none can run beside another though added phases still may (AC-EST-04).

The snapshot carries the estimate for 2 and for 3, so the block changes at once. It is worked out again whenever the plan or the phases in progress change. Before Start the plan is the one Documents found or the final review already shows.

## The Run's Page

- **Cards (AC-PAGE-01).** While more than one phase holds a place, the Running screen stays up whatever state any phase is in, and shows one current-phase card per lane in plan order. Each card is built from today's view for a phase in its state: its steps, its Control live session link and that state's actions, and for a waiting phase the waiting screen's facts and actions, saying action is required, in place of "No action needed", while a run pause or a pending billing approval holds its automatic resume (§What holds the run). It names which: the run pause, or the billing approval and the phase it is pending on. Its Resume now is offered as today, when its own billing check permits (§What holds the run, A pending billing approval). A phase's full Needs you, hand-off or Paused screen opens from its card at the phase's own page (§Interfaces, HTTP). With one phase holding a place the screens are today's, apart from a stop of the whole run, whose card sits above the phase's as AC-PAGE-01 says, and the header line's additions (AC-PAGE-03).
- **Header (AC-PAGE-03).** One function, the existing source of the header's words, takes the lanes' states in the PRD's order of precedence and the schedule's reason for the next phase, and returns the state, the phases it names or their count, the maximum and the line's addition. The state row follows AC-PAGE-03's order while more than one phase holds a place and is today's with one. With In parallel chosen and any phase holding a place, the line adds the maximum and the table's first row that applies, however many phases hold a place. While none does, the header is today's. With One at a time chosen, the line adds nothing. The run's line on the home screen already calls it. The lines Kiln prints in the terminal build their own words today and are moved onto it, so the three agree. The run's saved state is the state of the first phase the header names, so everything that reads a run's state from outside keeps one value.
- **The home line's lead (AC-PAGE-03, PAGE-001).** While more than one phase holds a place, the home line's `current` step names every phase in progress, as `implement-from-requirements` "Phases 3 and 4", and its `following` step is the schedule's Next: the row AC-PAGE-04 marks; when no row is marked but a phase is left to start, the earliest phase in plan order that hasn't started, with no plan row marked Next; or `delivery-audit` once no phase is left to start. It is never the plan row after one phase in progress, which may itself be running. Each of those phases' Build piece is outlined on the track.
- **Plan rows (AC-PAGE-04).** Each row that hasn't started carries the schedule's reason for it, already one of the table's five; a stopped phase it waits for is named with why. A phase that runs alone carries the tag and which of the four reasons applies, naming the branch for an early merge and the phases for a merge-in. The earliest phase waiting only for a place is the row marked Next.
- **The total (AC-PAGE-05).** The running total already counts overlapping sessions once. The one change is that "a session is working now" is asked of every lane.

## Interfaces

### HTTP

| Route | Change |
|---|---|
| `POST /api/settings` | Accepts the Phases run choice and number, before and after Start |
| Every route that acts on one phase: resume, reply and message, check again, mark complete, carry on, start again, the takeover and its cancel, Resume now | Takes the phase. Required while more than one phase holds a place: without it the answer is `409 phase_required` with the phases the action can act on now, and nothing changes. While the whole run is stopped, check again and mark complete without a phase act on the run's stop (AC-CLI-01) |
| `POST /api/live/pause-run`, `POST /api/live/cancel-pause-run` | New, browser only: the run's Pause now and its Cancel, each carrying the live targets the page saw |
| `/<PRD folder>/phase/<phaseId>` | Today it shows a session's output, steps and live controls, and the Needs you, hand-off, Paused and waiting screens are the run's page, chosen from the run's one state. While more than one phase holds a place, this page shows that phase's screen for its state, built from its `inProgress` entry, with the actions that screen has today. Otherwise unchanged |

### Snapshot

| Field | Holds |
|---|---|
| `settings.phasesRun` | The choice and the maximum |
| `estimates` | The estimate for 2 and for 3: the three figures, the groups, the Fallback line's figures |
| `inProgress[]` | Present while more than one phase holds a place: per phase, its state and the view today's snapshot carries once for that state (current, needs you, waiting, pause panel), its workspace, the phases it is bringing in, and for a waiting phase what holds its automatic resume: the run pause, or the phase a billing approval is pending on |
| `header` | Present while In parallel is chosen and a phase holds a place, or while more than one does: state, phases named or count, maximum, the addition and its phases |
| Each plan phase | `waits` (the schedule's reason and the phases it names) and `runsAlone` (why, and the branch for an early merge or the phases a merge-in names) |
| `pause` | The run pause, with a row per phase, and the After label's wording |
| Each `accounts` entry | The phases on it, the rule's figures, the figure in force |

With one phase holding a place, the existing single fields are filled as today and `inProgress` is absent.

### Command line (AC-CLI-01)

- **`kiln status` and a run's detail** add `phases_run` (the choice and the maximum), `phases_in_progress[]` (each as today's report for one phase: activity, steps, stop, usage wait, controls with their availability, and its own `status_token`), `phases_waiting[]` (each phase that hasn't started with what it waits for) and the run's state as the header gives it. The existing single-phase fields stay, filled for the first phase the header names, apart from `status_token`, which is the run's, so a script written for one phase still reads a true report.
- **`--phase <id>`** on every command that acts on one phase: `message`, `reply`, `resume`, `carry-on`, `start-again`, `verify-and-advance`, `waive-and-advance`, `check-again`, `take-over`, `locate-repository`, `logs` and `handoff`. With one phase holding a place it may be left out. With more, a command without it changes nothing and fails with `phase_required`, listing each phase it can act on now with its status token. While the whole run is stopped, `check-again`, `waive-and-advance` and `locate-repository` without it act on the run's stop (AC-CLI-01). `--only-if-status-matches` takes the named phase's token.
- **`kiln settings`** shows the choice and takes `--phases-run one-at-a-time|in-parallel` and `--at-most 2|3`.
- **Compatibility.** The controller advertises a `parallel_phases` feature; the client refuses the new options against a controller without it, as it does for other features. Command contracts and help are extended in the one contracts file.

`kiln model` already takes `--phase` and keeps it. Every other command acts on the run and takes no phase: `request-pause`, `cancel-pause`, `continue`, `exit`, `cancel-exit`, `merge`, `reset`, `start-build`, `feedback`, `check-for-new-phases`, `continue-with-phases`, `account` and `command-status`.

## Data Models

Record schema 34. Raised by one; the one migration rewrites a saved takeover record into the new shape. An earlier Kiln refuses a record this version has written.

| Where | Field | Notes |
|---|---|---|
| Settings | `phasesRun?: { max: 2 \| 3 }` | Absent is One at a time |
| A phase's facts | `parallel?: { workspaceFolder, branch, startedAt?, removedAt?, removalRefused? }` | `startedAt` marks a parallel phase for the life of the record. Without it, the entry lists a prepared workspace |
| A phase's repository facts | The phase's own worktree path | Beside the existing starting and pushed commits |
| A recorded plan phase | `waits: string[] \| "every_earlier"`, `runsAlone?` | Left out of plan comparison |
| The takeover record | `{ version: 2, revision, holds: { [activity key]: hold }, run?: { operationId, instructionId, requestedAt, held: [], finishing: [{ phase, reason }] } }` | Version 1's one hold becomes the one entry of `holds` |
| A journal instruction and its receipt | `phase?` | Absent on run instructions and on records written before this change |
| A session's launch record | Unchanged | Its fallback threshold is the figure met |

## Changes to Earlier Designs

Each line is added to the earlier section, as `Superseded in part by:`, in the commit that builds the change.

- Replaces in part: `docs/prds/kiln-v1/technical-design.md`
  - §Where a Feature Stands (with In parallel chosen, which phase starts next and how many are in progress; the header's words for several phases).
  - §The Plan Reader (once In parallel is chosen or a parallel phase has started, the plan is read at one commit, the local or origin's feature tip, whichever contains the other; each phase's reading of what it waits for is recorded).
  - §Sessions, Starting a phase's session and The prompts (a parallel phase starts in its own workspace from its own templates), Output and progress (the sixth step's name and start for a parallel phase), Interruptions, sleep and resume (recovery per phase).
  - §The Done Check (a parallel phase's Closed and Pushed rows).
  - §Worktree and Branch Setup (Kiln makes and removes a parallel phase's worktrees and branch, and fast-forwards the PRD's worktree).
  - §Interfaces, HTTP API and Snapshot, and §Kiln's State on Disk (the fields above).
- Replaces in part: `docs/changes/kiln-multi-repo-delivery/technical-design.md`, §The Workspace and §Sessions (a parallel phase's workspace, where its session starts and may write), §Adding a Repository, In the engine (the phase's own worktree of an added repository) and §The Done Check (Committed and Pushed for a parallel phase).
- Replaces in part: `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md`, §Thresholds (with In parallel chosen, the figure read at a launch and on the card) and §The Accounts Card (tags, order, the first entry's line, the line beneath the limits).
- Replaces in part: `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md`, §Forecast, dispatch and recovery (the threshold each choice is read against; a forecast is made before a phase starts in its own workspace and can hold it back).
- Replaces in part: `docs/changes/kiln-build-preflight/kiln-build-preflight-technical-design.md`, §Phase Document Lines (with In parallel chosen, an Attended or Early merge line makes its phase run alone; the lines are no longer display only).
- Replaces in part: `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-technical-design.md`, §Readiness and Planned Preparation, Preparation execution (with In parallel chosen, the phase that owns a preparation runs alone, in the PRD's worktree; a later phase whose notes open `First step: merge Phase <id>` runs alone too, with no preparation run by Kiln).
- Replaces in part: `docs/changes/kiln-completion-audits/kiln-completion-audits-technical-design.md`, §Architecture and Scheduling (phases an audit adds start by the schedule; an audit still starts only when every phase is done).
- Replaces in part: `docs/changes/kiln-usage-limit-recovery/technical-design.md`, §The Wait and §Resume (a wait and its resume are one phase's; other phases carry on; a run pause holds the automatic resume) and §Screens (a waiting phase's card while more than one phase holds a place).
- Replaces in part: `docs/changes/kiln-live-session-control/kiln-live-session-control-technical-design.md`, §Architecture and Durable Authority (a hold per activity; a hold rests its own phase) and §Local Interfaces (the phase on each route).
- Replaces in part: `docs/changes/kiln-pause-now/kiln-pause-now-technical-design.md`, §The Pause Now State (per phase, and the run pause), §The Stop and Cancel (the run's Cancel) and §The Paused Page (reached from a card while more than one phase holds a place).
- Replaces in part: `docs/changes/kiln-billing-safeguards/kiln-billing-safeguards-technical-design.md`, §Holds and recovery (in a parallel run the one hold also stops new starts and every lane's automatic resume; another phase's launch or resume runs its own check and writes no second hold, and a passing check clears only its own phase's hold).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §CLI and Help Contracts, Command grammar (`--phase`, `phase_required`, the two `kiln settings` options), §Status, Conversations and Handoff (the added status fields) and §Durable Controls and Retries, Status-token semantics (a token per phase).
- Replaces in part: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §The home list contract, Working and waiting (while more than one phase holds a place, the current activity names every phase in progress and the following one is the schedule's Next).
- Replaces in part: `docs/changes/kiln-development-deployments/kiln-development-deployments-technical-design.md`, §Session Contract and Delivery Interface (a checkpoint only from a phase in the PRD's worktree; the helper resolves its phase from its folder).

## Integration Points

- **Git**, through the existing runner: `fetch`, `merge --ff-only`, `worktree add`, `worktree remove`, `branch -d`, `merge-base --is-ancestor`, `rev-list`. No force, no push, no commit, and no merge but a fast-forward. The Git limits a start from the Folder missing page is held to (AC-SAFE-03 in Kiln Missing Worktree Recovery) forbid any merge and any branch deletion while it starts. None of these commands runs inside such a Start (§A Parallel Phase's Workspace, Removal), so the limits stand as they are.
- **The Enso Method**, as published on 2026-12-15: the rule for which phases may be built at once, the landing steps, "Share nothing that runs", and the allowance for an orchestrator to assign the branch. Kiln names them in a prompt and reads the dependency lists; it changes no skill and writes nothing into a repository.
- **Agents.** Claude Code and Cursor can take a hold; Codex can't, so it is a finishing phase under the run's Pause now. Codex and Cursor reopen a conversation only in its folder, which is why a phase's workspace outlives its session.

## Verification

- **The schedule and the estimate** are proved as pure functions: every row of AC-START-02, AC-ALONE-01, AC-STOP-01, AC-PAGE-03 and AC-PAGE-04, and the mockups' plan at 2 and at 3.
- **Git behavior** is proved against real temporary repositories with a real origin: the cut, two phases landing one after the other with a rebase, the ancestor check, removal, a refused fast-forward, a branch left with unmerged work, a repository added mid-phase.
- **The run** is proved with the built `kiln`, scripted provider sessions and headless Chrome. The stand-in agent picks its script by the phase its prompt names, since launch order no longer identifies a session.
- **The unchanged path:** the existing suites pass without edits to what they expect.
- **The Folder missing Git limits** (`src/engine/folder-setup-limits.integration.test.ts`, which checks calls through `engine.settled()`, the first pass after Start included) gain a parallel case whose window ends at Start's settlement, so the first pass's fast-forward isn't counted as Start's.
- **What a real agent does with the prompt** is proved live (§Delivery); a scripted session can't show it.

## Delivery

- **Before the build:**
  - The Enso Method with the parallel rules of 2026-12-15 installed in Claude Code's and Codex's copy on the build computer, updated by whoever starts the build.
  - Claude Code and Codex installed and signed in there, for the live proof.
- **Expected build spend:** one live run of a small fixture plan in a throwaway repository with a local origin: two phases with no dependency between them, at up to 2 at once, one on Claude Code and one on Codex, then the same plan once more with both on Claude Code. About two hours of the signed-in subscriptions and no metered charge. It proves that a real session lands by the method's steps, brings in the other's work, leaves its workspace for Kiln (AC-TREE-03, AC-MERGE-01, AC-MERGE-02), and that the run's Pause now lets the Codex phase finish (AC-STOP-02). Every other proof uses scripted sessions.
- **Changelog:** entries under Unreleased, with a Highlight for running phases in parallel. Added: the Phases run choice with its estimate, a card per phase, `--phase`, the status fields. Changed: an account's threshold with phases in parallel. The entry says to restart any Kiln still running an earlier version.
- **After the build:** once the PRD's audits have closed and its pull request has merged, release as a minor version, following the release guide. Read the cost of merging back from the first parallel builds' run records and settle EST-002.

## Criteria Coverage

| Criteria | Covered by |
|---|---|
| AC-MODE-01 to AC-MODE-05 | §The Choice and the Estimate, The setting; §The Schedule, Which phases start; §Data Models |
| AC-EST-01 to AC-EST-04 | §The Choice and the Estimate, The estimate |
| AC-START-01, AC-START-02 | §The Schedule |
| AC-TREE-01 to AC-TREE-04 | §A Parallel Phase's Workspace |
| AC-MERGE-01 to AC-MERGE-03 | §Merging Back and the Done Check |
| AC-ALONE-01, AC-AUDIT-01 | §The Schedule, Which phases start |
| AC-SPLIT-01 | §The Schedule, The plan |
| AC-STOP-01 | §The Schedule, What holds the run and Held back for an account; §Phases in Progress |
| AC-STOP-02, AC-STOP-03 | §Pausing |
| AC-THRESH-01 to AC-THRESH-03, AC-CARD-01 | §Thresholds; §The Choice and the Estimate, The estimate |
| AC-PAGE-01 to AC-PAGE-05 | §The Run's Page; §Merging Back and the Done Check, Bringing in another's work |
| AC-CLI-01 | §Interfaces, Command line |
| AC-GUIDE-01 | `README.md` and `docs/kiln-command-line-and-bot-control.md` gain the listed topics, held by a guide test as the optional steps' guide is |

## Open Questions

None.
