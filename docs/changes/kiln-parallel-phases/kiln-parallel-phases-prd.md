# PRD: Kiln Parallel Phases

**Source:** The product owner's requests and decisions, 2026-12-14 and 2026-12-15, and the design the owner approved on 2026-12-15.

**Changes:** how Kiln picks the next phase and how many sessions work on one PRD at once ([Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md)), the fallback thresholds and the Accounts card of [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md), the marker for a phase planned as needing a person from [Kiln Build Preflight](../kiln-build-preflight/kiln-build-preflight-prd.md), the PRD total of [Kiln PRD Time Totals](../kiln-prd-time-totals/kiln-prd-time-totals-prd.md), and the pause, stop and status rules that today assume one running session.

**Assumptions:** [Kiln Parallel Phases assumptions](kiln-parallel-phases-assumptions.md)

**Review alongside:** [the mockups](mockups/kiln-parallel-phases.html), fourteen numbered states on one page: the choice before Start (1 to 4), a run's page with phases in parallel (5 to 12), a run one at a time (13), and changing the choice during a run (14).

## Summary

Kiln builds a PRD one phase at a time. This change adds one choice to the settings for a PRD: phases run **One at a time**, which stays the default, or **In parallel**, with at most two or three at once. In parallel, Kiln starts a phase as soon as every phase it depends on is done and a place is free. It reads what each phase depends on from the phase documents, where the Enso Method already writes it.

That choice and the number are the whole setup. Kiln gives each phase that runs beside another its own worktree and branch, each phase merges its work back into the PRD's feature branch when it finishes, and Kiln removes the worktree afterwards. Choosing In parallel shows an estimate for the plan: how many phases can run beside another, about how much sooner the build ends, and about how many more tokens it uses.

Some work always runs with nothing beside it: a phase planned as needing a person, a phase that merges early to a shared branch, each audit, and each batch of test fixes. Phases an audit adds run in parallel like planned ones. While several phases run on one account, that account hands over to its fallback earlier. A run's page shows a card for every running phase, and the phase plan says what each waiting phase waits for.

## Business Context

A PRD takes too long to build one phase at a time: about 40 hours of continuous running for most, and 55 or more for some. Running some phases at the same time shortens that. The owner's floor for it being worth having is a quarter of a plan's phases running beside another. The goal is a build that ends noticeably sooner; it is not a criterion.

- **The plan already says which phases can run together.** The Enso Method's phase documents have always listed what each phase depends on, but nothing relied on those lists. The method was tightened first, on 2026-12-15: it now says exactly when one phase depends on another, when two may be built at once, and how the one that finishes second brings in the first one's work. Kiln follows those rules and adds none of its own, so the same plan can be run in parallel by hand, and Kiln writes nothing into the repository that the method doesn't.
- **It has to be trustworthy, or it isn't worth having.** A phase never starts before the work it depends on is in place, and nothing about running in parallel makes a run stop and ask the person.
- **It costs more, so it stays a choice.** Merging phases back and re-running tests uses tokens that one phase at a time doesn't, and several sessions use an account's limit faster. One at a time stays the default, and the person sees what parallel buys and costs before choosing it.
- **Setup stays as simple as it is.** The person chooses the way phases run and a number, and never thinks about worktrees.
- **One computer.** Every phase runs on the computer Kiln runs on, which is why the number stops at three.

Terms used below:

- A **phase** is a phase document with no parts of its own: one session's worth of work.
- A phase **depends on** another when the Phase dependencies section of its document names it.
- A phase is **done** when it has passed Kiln's done check (AC-MERGE-01).
- A phase **runs beside another** when its session and another phase's session of the same PRD are working at the same time. A phase **runs alone** when no other phase of the PRD may run beside it.
- **Merging back** is a finished phase bringing its work into the PRD's feature branch.
- **The maximum** is the number chosen under In parallel: 2 or 3.
- **The PRD's worktree** is the one worktree the PRD has today. For a PRD with several repositories, read it as the workspace and its worktrees.
- **Account**, **limit**, **threshold** and **fallback** are used as Kiln Accounts and Usage defines them.

## Acceptance Criteria

### Choose how phases run, and nothing more

A person chooses between one at a time and in parallel, and picks two or three. That is all the setup there is.

- [ ] **AC-MODE-01 — The settings for a PRD offer One at a time or In parallel.** On Documents found, How Kiln will deliver it has a choice labelled **Phases run**, with **One at a time** and **In parallel**, below the worktree and branch fields (mockup 1). Every PRD has One at a time until the person chooses otherwise, and the choice belongs to that PRD alone. With One at a time chosen, Kiln runs the PRD exactly as it does today.

- [ ] **AC-MODE-02 — In parallel asks for one number: two or three.** Choosing In parallel shows **At most, at once** with **2** and **3**, and 2 chosen first (mockups 2 and 3). No other number can be chosen.

- [ ] **AC-MODE-03 — There is nothing else to set.** Running in parallel adds no other setting, before Start or after it. The person is never asked for a worktree, a folder, a branch or a threshold for a phase that runs beside another. While In parallel is chosen, the last line of its block says that Kiln makes a worktree for each phase running beside another, next to the PRD's, and removes it once the phase has merged back, and the Worktree field's help no longer says that every phase works there in turn (mockup 2).

- [ ] **AC-MODE-04 — The choice can be changed while the PRD runs.** On a run's page, Settings for this PRD shows the choice on one line, as in "One at a time" or "In parallel, up to 2 at once", with **Change** (mockups 5 and 13). Change opens the same choice and number, with the estimate for the phases still to build (mockup 14). A change applies to phases that haven't started: phases already running carry on, and after a change to One at a time or to a lower number Kiln starts no phase until fewer than the new number are running (MODE-001).

- [ ] **AC-MODE-05 — A PRD saved before this change runs one at a time.** After the upgrade, every PRD and run Kiln has saved has One at a time, and a run that is underway carries on as it was.

### See what parallel buys and what it costs, before choosing it

Running in parallel saves time and spends tokens. The person sees both at a glance where they make the choice, as figures and a picture, never as a paragraph to read.

- [ ] **AC-EST-01 — Choosing In parallel shows an estimate for this plan as three figures.** Under the number, headed **Estimate for this plan**, are three figures side by side in this order: **Phases**, **Time** and **Tokens**. Each is a short value with one line beneath it. Below them is a diagram of which phases run together, then the Fallback line when AC-THRESH-03 calls for it, and the worktree line of AC-MODE-03 last. Choosing the other number changes the figures, the diagram and the Fallback line at once (mockups 2 and 3).

- [ ] **AC-EST-02 — The figures come from the plan as Kiln would run it.** Kiln lays the phases still to build out in groups: at each step, the phases that the rules for starting a phase (AC-START-01, AC-START-02 and AC-ALONE-01) would let run together under the chosen number, taking every phase to be the same length. The diagram shows the groups in order, each phase by its number, with the phases of one group drawn together.

  | Figure | Says |
  |---|---|
  | Phases | How many of those phases share a group with another, and of how many, as in "6 of 8", with "can run beside another" |
  | Time | About how much sooner the build ends, as a rounded plain figure such as "A third less", with the count of phases against the count of groups beneath it, as in "8 phases in the time of 5" (EST-001) |
  | Tokens | About how many more tokens the build uses: "5–10% more" at 2 and "10–15% more" at 3, with the reason beneath it, merging phases back and re-running tests (EST-002) |

- [ ] **AC-EST-03 — The estimate counts planned phases only, and says so.** Phases the audits will add aren't known when the estimate is made. A line beside the diagram says they are counted when they are added.

- [ ] **AC-EST-04 — A plan where no phase can run beside another says so plainly.** When no group holds more than one phase, Phases reads "0 of" the count, Time and Tokens each read "No change", the diagram shows the phases one after another, and the line beside it says no planned phase can run beside another and that phases the audits add may still run together. In parallel can still be chosen (mockup 4).

### Start each phase as soon as it safely can

In parallel, Kiln doesn't wait for the phase before. It starts a phase when everything that phase depends on is in place, up to the number chosen, and it never guesses that two phases are independent.

- [ ] **AC-START-01 — A phase starts when everything it depends on is done and a place is free.** With In parallel chosen, Kiln starts a phase when all of these hold: every phase it waits for (AC-START-02) is done; fewer phases than the maximum are running; and nothing holds it under AC-ALONE-01, AC-AUDIT-01 or AC-STOP-01. When several phases can start, the earliest in plan order starts first. Kiln decides again each time a phase starts or is done and each time the plan changes, so a freed place is filled without the person. A phase that is paused or waiting for usage still counts as running.
  - Replaces in part: AC-RUN-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, the next phase is any phase whose dependencies are done, not only the first unfinished one in plan order, and up to three sessions work on one PRD at once; one at a time is unchanged).
  - Replaces in part: AC-MULTI-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a PRD with In parallel chosen moves forward up to three phases at a time; the rest remains).

- [ ] **AC-START-02 — What a phase waits for comes from the phase documents alone.** Kiln doesn't look at which files phases change, and makes no judgment of its own about whether two phases are independent.

  | The phase | Waits for |
  |---|---|
  | Its Phase dependencies section names phases | Each phase it names |
  | Its Phase dependencies section says None | Nothing |
  | It has no Phase dependencies section, or one Kiln can't read | Every phase before it in the plan |
  | It is one part of a phase that was split | Also whatever the split phase waits for |
  | It names a phase that was split | Every part of that phase |

### Give each phase running beside another its own place to work

Two sessions can't share one working folder. Kiln makes the separate folders and branches itself, and clears them away when they are no longer needed.

- [ ] **AC-TREE-01 — A phase that runs beside another works in its own worktree, on its own branch, which Kiln makes.** No two running phases of a PRD work in the same worktree. Kiln makes the worktree next to the PRD's worktree, named from it and the phase, on a branch of its own that starts from the PRD's feature branch as it stands when the phase starts, so the phase begins with the work of every phase it waited for. For a PRD with several repositories, Kiln does this in each repository the phase changes. The PRD still has one feature branch and ends in the same pull requests.
  - Replaces in part: AC-START-07 and AC-RUN-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a phase that runs beside another has its own worktree and branch, and its session starts there; the rest remains).
  - Replaces in part: AC-SPACE-01 and AC-SPACE-02 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (the same, for each repository the phase changes; the rest remains).

- [ ] **AC-TREE-02 — Kiln removes a phase's worktree and branch once its work has merged back.** Kiln removes only a worktree and branch it made for a phase, and only after that phase is done, when its work is in the PRD's feature branch on origin. One that holds work that hasn't merged back stays, whatever happens to the run, and where the phase needs the person Kiln says where it is. The PRD's own worktree is kept, as today (TREE-001).
  - Replaces in part: AC-GIT-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Kiln deletes the branch it made for a phase that ran beside another, once that phase's work has merged back; it deletes no other branch).

### Bring each phase's work back, one at a time

A phase built beside another finishes by putting its work into the PRD's feature branch. The phases take turns, and the one that goes second starts from what the first one left.

- [ ] **AC-MERGE-01 — A phase is done only when its work is in the PRD's feature branch.** With In parallel chosen, a phase's session finishes by merging back and pushing the feature branch. Kiln's done check for the phase is that it is closed, that everything is committed, and that its work is in the feature branch, which matches origin. The phase's last progress step reads **Merge back** in place of Push (mockup 5).
  - Replaces in part: AC-DONE-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, the third check is that the phase's work is in the PRD's feature branch and that branch matches origin; the rest remains).
  - Replaces in part: AC-PROG-01 in `docs/changes/kiln-phase-progress-steps/kiln-phase-progress-steps-prd.md` (with In parallel chosen, the sixth step is named Merge back; the rest remains).

- [ ] **AC-MERGE-02 — Phases merge back in turn, and the later one brings in the earlier one's work.** No two phases merge back at the same moment. A phase that finishes after another has merged back brings the feature branch in as it now stands, keeps both phases' changes where they touched the same file, re-runs the tests the combination could affect, and then merges back. The phase's own session does this, by the Enso Method's rule for a phase built beside another, and nothing asks the person.

- [ ] **AC-MERGE-03 — A merge back that can't be finished stops that phase, and loses nothing.** When a session ends without its work in the feature branch, the phase is Needs you as after any failed done check, its worktree stays (AC-TREE-02), and the other phases follow AC-STOP-01. Kiln never forces a merge, discards a phase's work, or drops another phase's change to finish one.

### Run some work with nothing beside it

Some work can't safely share the PRD with another session: a phase a person has to be there for, a phase that merges to a shared branch, and the audits, which judge the whole PRD.

- [ ] **AC-ALONE-01 — A phase planned as needing a person, and a phase that merges early, run alone.** A phase whose document has an Attended line or an Early merge line never runs beside another. It starts only when nothing is running. Once it is the earliest phase in the plan that can start, Kiln starts no other phase, lets the phases already running finish and merge back, then runs it; nothing else starts until it is done (RULE-001). While an earlier phase in the plan can start, that phase goes first (mockups 8 and 9).
  - Replaces in part: AC-ATTEND-04 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (with In parallel chosen, a marked phase waits until nothing is running and then runs alone; it still starts with the same session and instructions as any other phase).

- [ ] **AC-AUDIT-01 — Audits run alone, and the phases they add run in parallel.**

  | Work | With In parallel chosen |
  |---|---|
  | The preflight, a delivery audit, a test audit and the pull request session | Runs with nothing beside it. An audit starts only when every phase is done |
  | Phases a delivery audit or a test audit adds | Run as planned phases do (AC-START-01, AC-START-02), up to the maximum. The next audit waits for all of them (mockup 10) |
  | Batches of test fixes a test audit plans | Run one at a time, in the audit's order (AUDIT-001) |

  - Replaces in part: AC-LOOP-02 in `docs/changes/kiln-completion-audits/kiln-completion-audits-prd.md` (with In parallel chosen, the phases an audit adds are built up to the maximum at once, by their dependencies, not in order; the rest remains).

- [ ] **AC-SPLIT-01 — A phase that splits itself mid-build is followed in parallel too.** When a running phase's session splits its phase, the session builds the first part itself, as today. The remaining parts join the plan in the split phase's place when Kiln next reads it (AC-START-01), and start as any phase does. A phase that named the split phase starts only when every part is done (AC-START-02) (mockup 11).
  - Replaces in part: AC-RUN-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` (with In parallel chosen, the parts of a split phase start by their dependencies, not as the next unfinished phase in order; the rest remains).

### Keep the other phases going when one stops

One phase stopping shouldn't waste the work the others are doing. It also shouldn't let the build run on past a problem the person hasn't seen.

- [ ] **AC-STOP-01 — When one phase stops, the phases already running finish, and no new phase starts.** A phase that stops is handled as it is today; the table says what happens around it (STOP-001). Once the stopped phase is resolved or its wait ends, Kiln starts phases again.

  | One phase | The other running phases | Phases that haven't started |
  |---|---|---|
  | Needs you | Carry on, and merge back when they finish | None starts until the person has resolved it |
  | Is waiting for usage | Carry on; each one that reaches the same limit waits as well | None starts while any phase waits |
  | Was interrupted, with the others, because Kiln stopped or the computer restarted | Each is recovered as one interrupted phase is today when Kiln runs again | None starts until the interrupted phases are running again or done |

  - Replaces in part: AC-STOP-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-AUTO-01 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (with In parallel chosen, phases already running when one stops or waits carry on and merge back; no phase that hasn't started starts, as today).

- [ ] **AC-STOP-02 — A pause covers every running phase.** **Pause now** pauses every running phase's session, and the paused page gives each one's own command; cancelling the pause, or resuming, carries all of them on. While more than one phase is running, the After choice reads **Pause after these phases**: Kiln starts no new phase and pauses once every running phase is done (mockup 5).
  - Replaces in part: AC-PAUSE-01 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (while more than one phase runs, each choice covers every running phase and the After choice is labelled for all of them; the rest remains).

- [ ] **AC-STOP-03 — Each running phase's session is controlled on its own.** A message sent to one phase's live session, or a takeover of it, reaches that session alone. The other phases carry on.

### Hand over to a fallback earlier while phases share an account

Two or three sessions on one account use its limit faster than one, and a phase can only move to a fallback before it starts. So an account hands over sooner while more than one phase runs on it.

- [ ] **AC-THRESH-01 — An account's threshold comes down 5 points for each extra phase running on it.** While fallbacks are used at a threshold, an account's threshold in force is its agent's threshold less 5 points for each phase running on that account beyond the first, and never below 1. With an agent's threshold at 95, that is 95 with one phase, 90 with two and 85 with three. When Kiln decides where a phase launches, it counts that phase as running on each account it considers. Only phases count, since everything else runs alone (AC-AUDIT-01). There is no new setting, and with fallbacks never or always used, or one model in force, nothing changes (THRESH-001).
  - Replaces in part: AC-THRESH-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a choice is measured against its agent's threshold less 5 points for each other phase running on that account; the rest remains).

- [ ] **AC-THRESH-02 — The Accounts card shows the threshold in force.** While more than one phase runs on an account, the marks on its meters sit at the threshold in force, the line beneath its limits names both, as in "Falls back at 90% while 2 phases run on it · 95% for one", and its tag says how many phases are using it, in place of In use now (mockups 5 and 6). What its entry says about being close to or past its threshold is measured against the threshold the next phase to launch would meet. Wherever Kiln says a phase started on a fallback because a limit was at or above a threshold, it names the threshold that was in force.
  - Replaces in part: AC-ACCT-02, AC-NEXT-01, AC-NEXT-02 and AC-THRESH-04 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the tag of an account more than one phase runs on, and which threshold is marked, compared and named while more than one phase runs on an account; the rest remains).

- [ ] **AC-THRESH-03 — The settings say how the threshold comes down, before Start.** While In parallel is chosen and fallbacks are used at a threshold, the In parallel block has a line labelled **Fallback** saying how much earlier an account hands over for each extra phase running on it. When every agent the run uses has the same threshold, the line gives the figures for the chosen number, as in "At 90% of a limit while two phases run on an account, 95% with one" (mockups 2 and 3). With any other fallback setting the block has no such line.

### See every running phase on a run's page

The page that shows one phase working shows all of them, and the plan explains itself: a person can see why each phase that hasn't started is waiting.

- [ ] **AC-PAGE-01 — Each running phase has its own card.** While more than one phase is running, a run's page shows one current-phase card for each, in plan order, side by side where the page is wide enough and one above another where it isn't. Each card shows for its own phase everything today's one card shows, including its progress steps and its own **Control live session** link (mockups 5 and 6). A phase that needs the person keeps today's Needs you actions for that phase, shown with the cards of the phases still running (mockup 12).

- [ ] **AC-PAGE-02 — A phase bringing in another's work says so.** While a phase is at Merge back and another phase has merged back since it started, its card names the phases whose work it is bringing in and says it re-runs the tests before it merges back (mockup 7).

- [ ] **AC-PAGE-03 — The header says how many phases are running and what comes next.** While more than one phase runs, the state row says how many, as in "Implementing 2 phases". With In parallel chosen, the line beside it adds the maximum, as in "up to 2 at once", and whichever of these is true: which phase starts when one finishes, that nothing else can start yet, which phase runs alone, or which phase the others wait on while it needs the person. The other places that name the one phase a run is working on, the run's line on the home screen and Kiln's line in the terminal, name each running phase or say how many are running.

- [ ] **AC-PAGE-04 — The phase plan says what each waiting phase waits for.** With In parallel chosen, the row of a phase that hasn't started adds a line as the table says. Every running phase's row reads as a running phase's row does today.

  | A phase that hasn't started | Its row says |
  |---|---|
  | Waits for phases that aren't done | Which, as in "After phase 3" or "After phases 3 and 4"; for a split phase, which part (mockups 5 and 11) |
  | Can start, and the maximum are running | That it starts when a running phase finishes; the earliest such phase is marked Next (mockup 5) |
  | Can start, and a phase that runs alone is running or about to | Which phase it follows, and that it runs alone (mockup 8) |
  | Can start, and a phase is stopped or waiting (AC-STOP-01) | Which phase it waits on (mockup 12) |
  | Runs alone | A **Runs alone** tag, and why once it is running: it merges early, naming the branch, or it was planned as needing the person (mockups 8 and 9) |

- [ ] **AC-PAGE-05 — The PRD total counts time on the clock once.** While phases run at the same time, the PRD total's running time counts each stretch of time once, however many sessions were working in it, so the total says how long the build took. Each phase's row keeps its own time (TIME-001).
  - Replaces in part: AC-TOTAL-02 in `docs/changes/kiln-prd-time-totals/kiln-prd-time-totals-prd.md` (time in which several sessions worked at once is counted once in the running total; the rest remains).

### Do the same from a terminal

A script or a chat bot can see and do what a person can on the page.

- [ ] **AC-CLI-01 — Status lists every running phase, and a command says which phase it means.** `kiln status` and a run's detail report the choice and the maximum, every running phase with what they report for the current phase today, and what each phase that hasn't started waits for. A command that acts on one phase or its session, such as a message, a reply, a resume or a takeover, names the phase when more than one is running or stopped; given none, it changes nothing and lists the phases to choose from. With one phase running, every command works as it does today. The command that changes a PRD's settings shows and sets the choice and the number.
  - Replaces in part: AC-SEE-02 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (a run's detail reports every running phase, not one current phase; the rest remains).

### Explain it where people install Kiln

- [ ] **AC-GUIDE-01 — The public guide describes running phases in parallel.** Kiln's installation and usage documentation, and its command line guide, describe the choice and the number, what the estimate shows, that parallel uses more tokens, which work runs alone, the worktrees Kiln makes and removes, how an account's threshold comes down, what the other phases do when one stops, and how a command names a phase.

## Design to Build

The mockups start from a prototype the owner approved on 2026-12-15. The owner worked through the settings for a PRD with In parallel chosen, above all the estimate, which was reworked at the owner's request to be seen at a glance. The run's page was drawn to show where the design sits and was approved with the rest, without being walked through state by state. Three states are added that the prototype didn't draw: a phase that split mid-build (11), a phase that needs the person while another runs (12), and changing the choice during a run (14).

**Design.** These are built in the mockups' arrangement, on the screens named:

- The Phases run choice, the At most, at once choice, and the In parallel block in this order: the three figures (Phases, Time, Tokens), the diagram with its line, the Fallback line, the worktree line. On Documents found's How Kiln will deliver it (mockups 1 to 4), and where the choice is changed during a run (mockup 14).
- On a run's page (mockups 5 to 13), read as design (UI-001): one card for each running phase, side by side; the line on the card of a phase bringing in another's work; the header's count and what comes next; each waiting row's line and the Runs alone tag; the Accounts entry's tag and threshold line; the Phases run line in Settings for this PRD; and the Pause card's After label.

**Context.** These stay as Kiln has them:

- On Documents found: everything outside the Phases run choice and its block, including the worktree and branch fields apart from the Worktree field's help.
- On a run's page: what each current-phase card holds apart from the Merge back step's name and the bringing-in line; the phase plan's rows apart from the lines and tag above; the Needs you actions; the rest of the Accounts card; and every card the mockups don't draw.
- Kiln's colors, type and the style of its controls.

Every phase, time, percentage, account and model in the mockups is invented, and the plan in the diagram is an example. The owner approved the labels as drawn but not their final wording: a label may be reworded in the build so long as it says the same thing.

## Out of Scope

- More than three phases at once.
- Running phases on more than one computer.
- Checking that a plan's dependency lists are right, or working out which phases are independent any other way. Kiln trusts the phase documents as written (AC-START-02).
- Any change to an Enso Method skill. Kiln follows the method's rules for building two phases at once as published.
- Keeping phases apart outside git: dev server ports, local databases, test records. The sessions follow the method's rule for work that runs beside another session, and Kiln adds nothing of its own (SCOPE-001).
- Running a test audit's batches of test fixes in parallel (AUDIT-001).
- Running an audit beside a phase or beside another audit.
- A threshold the person sets for running in parallel. The threshold comes down by a fixed 5 points (THRESH-001).
- A default for every PRD. The choice is made for each PRD.
- A limit across PRDs. Several PRDs can still run at once, and each PRD's number is its own.
- The requirements stages. They run one at a time, as today.
- Measuring what a parallel build saved or cost against the estimate.
