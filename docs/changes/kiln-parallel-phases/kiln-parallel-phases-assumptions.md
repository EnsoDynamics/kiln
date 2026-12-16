# Kiln Parallel Phases - Assumptions

<!-- ⚠️ EDITING THIS FILE? LOAD THE RIGHT SKILL FIRST ⚠️
     Recording a stakeholder's answer to an assumption below, however it
     arrives (a reply, an email, a decision given in chat):
     `assumptions-document-feedback`.
     Any other edit (a new entry, a rewrite, the header):
     `assumptions-document-writing`, which owns this document's format.
     Most edits here are made by sessions doing something else, which is
     exactly how the format drifts.

     Superseded entry text comes OUT — version control holds it, and each entry
     records its ruling date as the handle. Do not layer history under a live
     entry, do not start a history file, and keep ONE Last Updated line.

     ⚠️ ASSUMPTION IDs ARE PERMANENT - DO NOT RENUMBER ⚠️
     Stakeholders reference these IDs in email feedback.
     Gaps in numbering (e.g., DATA-001, DATA-003) are expected
     when assumptions are validated and moved. NEVER close gaps. -->

**Last Updated**: 2026-12-15
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Parallel Phases](kiln-parallel-phases-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** will be documented in the technical design, once it is written.

---

## Fallback Assumptions

### THRESH-001. With In parallel chosen, does each account's threshold come down with how many phases are in progress on it, rather than to one fixed figure set by the number chosen?

**Assumption**: **Yes: it moves with the phases in progress on each account, 5 points lower for each one there beyond the first.** The threshold is how much of a usage limit an account may have used before Kiln starts the next session on its fallback instead: 95% unless the person changed it. With In parallel chosen, a session meets the figure for the phases that will be in progress on its account once it has started: for an agent at 95%, **95%** with none beside it there, as for an audit or a phase that runs alone, **90%** beside one other phase and **85%** beside two. An account no phase is on, such as an unused fallback, keeps its own threshold. A phase stopped for the person, paused or waiting for usage still counts on its account, since it keeps its place (STOP-001). The number chosen only limits how many phases can be in progress.

**Depends on**: STOP-001

**Example**: At up to 2 at once, with Claude Code's weekly limit at 92% and phase 3 running on it, phase 4 starts on Codex, since on Claude Code it would start beside phase 3. When phase 3 finishes, phase 5 starts on Claude Code, meeting its own 95% with nothing else on it, and so does the delivery audit once every phase is done, as it would one at a time.

**Why we think so**:
- **It has to come down.** A running session never moves to a fallback: one that reaches a limit waits for it to reset, and two or three sessions on one account reach it sooner. The two answers differ only for a session that starts with fewer phases in progress on its account than could run beside it.
- The owner asked for it to come down "the more I'm running in parallel", without getting "too crazy with that" (December 2026); his "pulls it down based on the number that you have in parallel" reads either way. The design he approved draws this answer: its settings read "At 90% of a limit while two phases run on an account, 95% with one" (2026-12-15). It doesn't settle the question, because he approved that design without speaking to the threshold, and left how it comes down open.
- **Few sessions start beside another phase.** In a replay of 20 real builds from Kiln's records, fewer than **1** of a build's **14** launches, on average, started while another phase was in progress, and two or more were in progress for about **5%** of build hours. So a moving figure changes little from one at a time: about **3** launches per build go to the fallback, and about **19** builds in 100 reach a limit mid-session, as today.
- **What one fixed figure would buy:** it works much like running the whole PRD at 90 (or 85), so a build reaches a limit mid-session about a third as often, about **6** builds in 100 at up to 2 and **3** at up to 3, against about **19**. It costs about **1.7 more launches** per build sent to the fallback at up to 2 (**2.5** at up to 3), nearly all of them work running alone, and the card shows one figure that never moves.
- **Against a moving figure:** the account's mark moves as phases start and finish; with one phase on an account at 92%, the mark reads 95 while a second phase there would start on the fallback.

**If they choose otherwise**: With one fixed figure, every session the PRD starts, the audits included, meets 90% at up to 2 at once and 85% at up to 3, whatever is in progress, and it changes only when the person changes the number; the Accounts card and settings read "Falls back at 90% while up to 2 run at once · 95% one at a time". A different amount per extra phase changes the 5 points.

**Confirm or Correct**:

A figure that moves, or one fixed figure:
- [ ] Correct — let it move with how many phases are in progress on the account when each session starts
- [ ] Wrong — one fixed figure for the whole run, set by the number chosen

How much lower for each extra phase:
- [ ] Correct — 5 points
- [ ] Wrong — a different amount: _______________

- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-15 (four passes); the owner's brief, the approved prototype and design canvas, Accounts and Usage's brief and criteria, Kiln's launch rules and how often it reads usage, usage-limit recovery, how much of the weekly limit 288 Claude Code sessions used, by kind of session (Kiln's records, 20 October to 15 December), Kiln's share of all Claude Code use on the owner's computer, what became of launches near the threshold, a simulation of the risk of reaching the limit under each answer, a replay of 20 real builds under each answer and counted per account, every message of the owner's since mid-November that mentions the threshold, Codex's own usage readings; the third pass found nothing new beyond the replay, and the owner's words add nothing beyond the brief; the fourth settled which phases count (THRESH-001 (part)) and found nothing new on the rest; not tried: Cursor use (no records), each account's real usage over a week, what work moved to the fallback costs, the second computer's records.

---

## Workflow Assumptions

### STOP-001. While a phase is stopped with a question for the person, does Kiln keep starting the phases that don't need its work, unless that phase was planned as needing the person? And does a phase that is stopped, or waiting for usage, keep its place?

**Assumption**: **Yes to both: Kiln keeps starting what doesn't need a stopped phase's work, except while a phase planned as needing the person is stopped, and a stopped or waiting phase keeps its place.**

1. **After an ordinary phase's question:** the phases already running finish and put their work into the PRD's branch, and phases that don't depend on the stopped one keep starting. Those that depend on it wait for it.
2. **A phase planned as needing the person** runs with nothing beside it, so while it is stopped nothing else starts, and the person comes back to it alone.
3. **The stopped phase keeps its place** among the two or three at once, so it carries on as soon as the person replies.
4. **A phase waiting for usage keeps its place too,** so it carries on as soon as its limit resets. This changes what is built only when the run's fallback has usage left: while waiting phases hold every place, nothing new starts on the fallback until a limit resets.

**Example**: At up to 2 at once, phase 3 ends with a question at 1 AM while phase 4 runs. Phase 4 finishes and puts its work in, then phase 6, which needs only phase 2, starts. Phases 5 and 7 need phase 3 and wait for it.

**Why we think so**:
- **Part 1:** for this work the owner wants anything that makes a run stop "prevented if at all possible" (December 2026). A phase that doesn't depend on the stopped one is, by the plan's own dependency lists, as safe to build as any other phase started in parallel. Starting nothing new leaves the build idle until the person replies: in Kiln's records the person resumed 23 stopped phase sessions, 5 of them 3 hours or more later, the longest overnight.
- **Against part 1:** the owner makes trust the gate for the whole feature and doesn't want parallel over-built, and Kiln can't tell an ordinary stop from one that undermines the plan. Starting nothing new is more cautious, and is what Kiln does today one phase at a time.
- **Part 2:** the owner agreed that such a phase runs alone (December 2026). The method puts hands-on work in the earliest phases it can, so such a phase usually stops early, while the person is there, with little that doesn't depend on it. Starting others while it waits would put them beside it when the person replies, or make the person wait for them, a median 2.3 hours each.
- **Against part 2:** a stop that waits on someone outside, such as a vendor, leaves the PRD idle until they answer; and the owner ruled of such phases that a run "should do what it can until it gets to that point" (2026-11-15).
- **Part 3:** a stopped phase still holds a branch that hasn't merged back, so if it gave up its place, "up to 2" could mean three branches waiting to merge back, and the owner counts "the cost of doing the merge" against running in parallel (December 2026). After the reply it would wait for a place, or run over the number chosen.
- **Part 4:** all of a run's Claude Code phases use one account, so when one reaches a limit the others do too. Giving up a waiting phase's place helps only when a fallback account has usage left, and when usage returns every waiting phase resumes together, over the number chosen or queued behind the phases that took their places. Usage waits in Kiln's records ended within **0.4 to 1.6 hours**.
- **Against parts 3 and 4:** meanwhile another phase could use the place, as "do what it can" would have it. Over **137** real plans, giving up the place would let more work start in **37–44%** of stops at up to 2, nearly all of it in the plans where many phases can run together.

**If they choose otherwise**: Starting nothing new after a question, Kiln builds nothing more until the stopped phase is resolved, and every phase that hasn't started says it waits on the stopped one. Starting phases while a phase planned as needing the person is stopped, Kiln builds what doesn't depend on it, and that phase carries on only once they have finished. A stopped phase that gives up its place lets another start meanwhile, and then waits for a place; a phase waiting for usage that gives up its place lets another start on the fallback, and waits for a place once the limit resets.

**Confirm or Correct**:

After an ordinary phase's question:
- [ ] Correct — keep starting the phases that don't depend on it
- [ ] Wrong — start nothing new until it is resolved

While a phase planned as needing the person is stopped:
- [ ] Correct — start nothing else
- [ ] Wrong — keep starting the phases that don't depend on it, and carry it on once they have finished

A stopped phase's place:
- [ ] Correct — it keeps it
- [ ] Wrong — another phase may take it; after the reply it waits for a place

The place of a phase waiting for usage, while the fallback has usage left:
- [ ] Correct — it keeps it; nothing new starts on the fallback while waiting phases hold every place
- [ ] Wrong — another phase may take it and start on the fallback; once the limit resets, the waiting phase waits for a place

- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🔴 HIGH

**Researched**: 2026-12-15 (three passes); the owner's brief, the approved prototype's run logic, the roadmap idea, the earlier rules for stops and usage waits (Kiln v1, usage-limit recovery, build preflight's criteria, rulings and design), the method's rules for hands-on phases, Kiln's launch rules, kinds of stop and the account its sessions use, live session control, Kiln's run records (167 phase sessions: how much later the person resumed them; how each usage wait ended), a simulation over 137 real plans of a stopped phase giving up its place; the second pass found nothing new on whether phases keep starting after a question, and the third nothing new that changes whether a stopped or waiting phase keeps its place; not tried: other agent orchestrators, conversations with the owner beyond the briefs (none found), GitLab's manual jobs.

---

## Plan Assumptions

### PLAN-001. Is In parallel offered for a plan split before the Enso Method tightened its dependency rules on 2026-12-15?

**Assumption**: **Yes: In parallel is offered for every plan, whenever it was split, and nothing on the screen differs for an older one.**

**Why we think so**:
- The owner made dependable lists the gate for this feature: "We would want to make sure that we can actually rely on the dependencies" (December 2026). The method was tightened for that on 2026-12-15: a phase now lists any phase whose work it reworks, not only those it builds on. Before then he said of the lists "I haven't really been using it or relying on it".
- **Older lists miss little.** Of the 16 pairs of Kiln's own phases that their lists, counting every phase they name, would have let run together, **10** merge cleanly, **5** only add lines next to each other in the same file, which the new rules allow, and **1** reworks the other's code. A missed dependency mostly shows as a merge conflict, which the phase that merges back second resolves.
- **Kiln can't tell an older plan from a newer one.** The method writes no date or version into a phase document. Going by when the documents were first committed would be a rule of Kiln's own, would misjudge a plan changed since (split again, or added to by an audit), and would leave no plan that exists today able to run in parallel.
- One at a time stays the default, so an older plan runs in parallel only when the person chooses it for that PRD, and Kiln's guide says such a plan's lists may be worth re-checking first.

**If they choose otherwise**: Offered only for plans first committed on or after 2026-12-15, In parallel can't be chosen for any plan that exists today, and Kiln tells plans apart by their history in git.

**Confirm or Correct**:
- [ ] Correct — offer In parallel for every plan
- [ ] Wrong — offer it only for plans first committed on or after 2026-12-15
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-15; the owner's brief and the roadmap idea, the Enso Method's 2026-12-15 change and its phase-document format, Kiln's reading of dependency lists run over every phase document in the plans on the owner's computer (1,987), a merge of every pair of Kiln's own phases that their lists would have let run together, how much of each plan could run in parallel under each reading of its lists; not tried: running the tests on those merges, pairs of phases that weren't built one after the other, merges in other repositories, how long a re-check with phase-split takes.

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said, or is easy to change later. The stakeholder review shows them in an optional closing section.

### EST-001. Does the estimate's Time figure cover the planned phases only, rather than the whole build?

**Assumption**: **Yes: the Time figure says how much less time the phases in the plan take, not the whole build.** The audits at the end add phases and time of their own, which no estimate can know beforehand. A plan of 8 phases that Kiln can run in 5 steps (groups of phases that run together, one after another) reads **"A third less"**, with **"8 planned phases in the time of 5. Audits and delivery not counted"** beneath it.

**Why we think so**:
- The owner named "the time" as one of the estimate's three parts and approved the design with it; the figure drawn was a placeholder. The first wording he saw covered the planned phases, "The 8 planned phases take about as long as 5 do one at a time" (2026-12-15), and he asked only that it be easier to take in at a glance.
- **Before Start, Kiln knows only the plan.** Planned phases are a median **44%** of the time a build's sessions work (21 PRDs whose audits ran under Kiln), so "Half the time" for the phases is about **18–23% less** for the whole build, and "A third less" about **15%**. A whole-build figure needs an assumed share, which ranges from **10% to 77%** across PRDs.
- **Against:** the owner thinks in whole-build hours: "40 hours of consecutive time to implement", and "the auditing is a decent chunk of the time as well" (December 2026). That is why the line beneath says what isn't counted.

**If they choose otherwise**: The figure is given as a share of the whole build, from an assumed share for the planned phases: about 15% less for the plan above.

**Confirm or Correct**:
- [ ] Correct — the planned phases only
- [ ] Wrong — give it as a share of the whole build
- [ ] Wrong — leave the time figure out
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟢 LOW

**Researched**: 2026-12-15 (two passes); the owner's brief, the approved prototype's estimate, the design conversation of 2026-12-15 in full, the owner's messages about estimates and build time, the lengths of 158 phase sessions in Kiln's run records, a simulation of four plan shapes against real lengths, the share of build time planned phases take (21 PRDs with audits run under Kiln, by plan size and by agent), Kiln's timing records, CircleCI's, Claude Code's and Develocity's documentation; the second pass found nothing new on the planned phases against the whole build; not tried: plans written since the method's dependency rules were tightened (none has run), how long merging back takes (too few merge sessions), parallel runs done by hand.

---

### SCOPE-002. Does each PRD's number stand on its own, with no limit on phases running at once across PRDs?

**Assumption**: **Yes: each PRD's number is its own, and Kiln sets no limit across PRDs.** How many PRDs run at once on one computer stays the person's choice, as today. Three PRDs each at up to 3 at once can have nine sessions working.

**Why we think so**:
- The owner asked only for a number for each PRD: "select sequential or parallel, select a max parallelization, and that be it", and not to "over-optimize for parallelization" (December 2026). A limit across PRDs would be a second number, or a hidden rule that makes one PRD's phases wait on another's.
- He manages the computer's load himself: "I sometimes choose when to run stuff on my Mac and when to run it on [another machine]" (2026-12-14), moving work there when the Mac was "running out of resources" (2026-12-07).
- **Against:** he tied the limit to the one computer, which every PRD shares (December 2026), and worries about load summed across worktrees: parallel tests could be "a surefire way to have my machine just blow up all of a sudden … I have multiple of these things running in work trees at the same time" (2026-11-24).
- **A count of Kiln's phases would miss the load that matters.** At each of the four low-memory moments in December, Kiln was running nothing; the load was other agent sessions. Tests failed "under load" in 10% of Kiln's sessions while 4 or fewer agent sessions ran on the computer, and 21% while 5 to 8 did, whoever ran them.
- Kiln has run 2 PRDs at once for 79 hours and 3 for minutes, so the realistic worst case is 2 PRDs at up to 3: six phases, 36 test workers on 18 cores. A limit can be added later without undoing anything.

**If they choose otherwise**: Kiln counts the running phases of every PRD against one limit, and a phase waits for a place even when its own PRD's number would let it start.

**Confirm or Correct**:
- [ ] Correct — each PRD's number is its own
- [ ] Wrong — limit the phases running at once across every PRD to: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-15 (two passes); the owner's brief, the roadmap idea, every earlier PRD and assumptions register for a limit on runs or sessions (none), Kiln's code, how many Kiln sessions ran at once across PRDs and how many Claude Code and Codex sessions ran on the computer (Kiln's, Claude Code's and Codex's records), the owner's messages about his computer's load, the computer's low-memory events in December and what was running at each, sessions whose tests failed under load against every agent session running, how the test suite sizes itself to the computer, GitLab Runner's, Jenkins's and agent tools' limits; the second pass found nothing new that changes the answer; not tried: the second computer's records, measured memory and processor use per session.

---

### STOP-002. With several phases running, what does a pause of one phase hold, and what does a pause of the whole run do?

**Assumption**: **A pause of one phase holds that phase alone; a pause of the whole run holds everything until any phase it paused is handed back, and lets a phase whose agent it can't pause run on to its end and merge back.**

1. **Pausing one phase** (Pause now on its own session page, `kiln take-over`, or taking it over in a terminal): the other phases carry on, phases that don't need its work keep starting, and those that need it wait. It keeps its place among the two or three at once, as a stopped phase does (STOP-001).
2. **After Pause now on the run's page,** Kiln starts nothing on its own, not even after a usage wait or a restart, until the person hands back **any one** of the phases that came to rest during it (with its Resume, or any other way a paused phase is handed back now), or cancels the pause before every phase has stopped. Each phase keeps its own Resume.
3. **A phase whose agent the run's Pause now can't pause,** such as one on Codex, runs on to the end of its phase and merges back, as Pause after lets a phase do; it is then done and frees its place, though nothing new starts while the pause holds. Until it finishes, the page names it and says why.

**Depends on**: STOP-001

**Example**: At up to 2 at once, phase 3 runs on Claude Code and phase 4 on Codex. The person presses Pause now on the run's page to close the laptop. Phase 3 stops after its current command; the page says phase 4 runs on Codex and finishes its phase first, which it does and merges back. Back the next morning, the person presses Resume on phase 3, which ends the run's pause, and phase 6 starts in the place phase 4 left.

**Why we think so**:
- **Part 1:** the owner wants anything that makes a run stop "prevented if at all possible" (December 2026). The run's own Pause now is one click away, so pausing one phase is a choice to pause only that one.
- Today's pause also holds the plan, though the owner asked only to "stop the session at a safe point … They then hand it back" (October 2026). What the hold protects, one owner for the terminal conversation and its folder, covers only the held phase once each phase has its own worktree.
- **Against part 1:** a person who takes over because something has gone wrong, or to change the plan, may not want new phases starting on the old one.
- **Part 2:** the owner asked for Pause now to "shut my laptop and go somewhere ... pause it until I come back", and "easily resume it later" (2026-11-19). Starting again at the first phase handed back means the run doesn't wait on which card he presses last. **Against:** waiting until every paused phase is handed back is the more predictable reading.
- **Part 3:** of Pause now, the owner said "if there's a bunch of gotchas in it, then I will probably just be scared away from it" (2026-11-19). He ruled that Exit Kiln with several runs is one action over everything working, never withheld, listing each run with what will happen to it: "make the impact of that clear" (2026-12-02). With a Codex phase live on 2026-11-28, he chose Pause after and let its activity run 41 more minutes.
- Withholding the run's Pause now leaves only **Pause after these phases**, which waits for whole phases: a median **2.3 hours**, 1 in 10 over 5 hours. Codex built phases in **5 of 27** PRDs.
- **Against part 3:** until that phase finishes, the laptop can't be closed, about **79 minutes** on average for a Codex activity paused at a random moment; a withheld button says so before he presses it.

**If they choose otherwise**: If pausing one phase holds the whole run, nothing new starts until that phase is handed back. If a pause of the whole run waits for every paused phase, nothing new starts until the last is handed back. If the run's Pause now is withheld while a phase whose agent it can't pause is running, the button is unavailable, naming that phase, and the person pauses the others one by one or chooses Pause after these phases.

**Confirm or Correct**:

Pausing one phase:
- [ ] Correct — the others keep going
- [ ] Wrong — it holds the whole run until it is handed back

After a pause of the whole run:
- [ ] Correct — phases start again once any phase it paused is handed back
- [ ] Wrong — only once every phase it paused is handed back

A phase whose agent the run's Pause now can't pause:
- [ ] Correct — it finishes its phase and merges back; nothing new starts until the pause ends
- [ ] Wrong — withhold the run's Pause now while such a phase is running

- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-15 (two passes); the Pause Now PRD and its rulings, live session control's criteria, its history and the conversation in which it was worked out, the owner's messages of 2026-11-19 asking for Pause now, his ruling on Exit Kiln with several runs, the parallel brief and approved prototype, Kiln's control commands and pause records, Kiln's run records (control receipts and the owner's own pauses, which agents built which PRDs, how long Codex and Claude Code activities run), Argo Workflows' and Airflow's documentation; the second pass found nothing new that changes the answer; not tried: how often and how long the owner has used Pause now in the browser (those presses aren't recorded), a full read of every Codex session.

---

## Technical Assumptions

> Facts the build relies on that research could not reach. Answered by the build team, not business stakeholders; the stakeholder review package leaves this section out.

### EST-002. How many more tokens does a parallel build use for each phase that merges back after another?

**Assumption**: Up to about **2% of the build's tokens for each phase that merges back after another phase in its group**, from bringing in the other phase's work and re-running the tests. The estimate's Tokens figure is worked out for the plan from that: for the mockups' 8-phase plan, **"Up to about 6% more"** at 2 at once, where 3 phases merge back after another, and **"Up to about 8% more"** at 3, where 4 do.

**Evidence**: The nearest thing Kiln has measured is its merge sessions, which bring days of other work into a whole PRD's branch, resolve the conflicts and re-run the tests: all seven cost **0.5 to 3.6% of their PRD**. A phase merging back brings in a few hours of another phase's work, inside a session already open, so up to 2% each is generous, and for a long plan the figure overstates, on the safe side. The extra grows with how many phases merge back after another, not with the number chosen; the design's first figures (5–10% at two, 10–15% at three) had no basis and doubled at three. The owner asked only for "some sort of estimate", placing the cost in "rework with the merges" (December 2026).

**Blocked by**: No PRD has been built in parallel yet, so neither the cost of merging back nor the rework from two phases making clashing choices can be measured. Codex sessions record no tokens.

**Would settle it**: The cost of merging back in the first parallel builds, read from Kiln's run records beside the same PRDs' phase costs.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 45% | **Impact**: 🟢 LOW

**Researched**: 2026-12-15; the owner's brief, the approved prototype's estimate, the cost of phase, audit and merge sessions in Kiln's run records, Claude Code's documentation on agent teams; not tried: Codex token use (not recorded), parallel runs done by hand, the share of a usage limit each session uses.

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| AUDIT-001 | With In parallel chosen, a test audit's batches of test fixes run one at a time, in the audit's order; phases a test audit adds run in parallel | Written up 2026-12-15 | Research settled it at 95%. The owner wanted them in parallel "if they're able to run in parallel" (December 2026); the method's test audit publishes nothing that says which batches can run together, since each fixing chat takes the first batch whole and may re-cut the rest, and Kiln adds nothing the method doesn't say. In the PRD: AC-AUDIT-01, Out of Scope |
| SCOPE-001 | Each phase's session keeps what it runs (a dev server, a local database, test records) apart from the others by the method's rule; Kiln adds nothing of its own | Written up 2026-12-15 | Research settled it at 95%. The owner published that rule ("Share nothing that runs") on 2026-12-15 with the dependency rules that make parallel builds safe; every alternative adds setup or a rule only Kiln has. In the PRD: AC-TREE-03, Out of Scope |
| TIME-001 | While phases run at once, the PRD total's running time counts each stretch of time once | Written up 2026-12-15 | Research settled it at 95%: it is the only reading under which running plus waiting still equals the time since the PRD started, and Kiln already counts overlapping sessions once. In the PRD: AC-PAGE-05 |
| RULE-001 | A phase that must run alone, while it is the earliest that can start, waits until every phase already started is done, one stopped at Needs you included, then runs with nothing beside it; nothing else starts while a phase that merges early holds a place, stopped or not | Written up 2026-12-15 | The team's call, one sensible answer once the owner agreed which phases run alone (December 2026). Starting it while another phase could still carry on would undo running alone: an early merge's pull request is opened from the PRD's branch, so it would carry another phase's work. Running it last instead would delay the phases that need its early merge. Waiting for one stopped at Needs you rests on a stopped phase keeping its place: STOP-001. While a phase planned as needing the person is stopped: STOP-001. In the PRD: AC-ALONE-01, AC-STOP-01 |
| TREE-001 | A parallel phase's worktree and branch are removed once its work has merged back; one holding work that hasn't merged back stays | Written up 2026-12-15 | One sensible answer: the owner asked that Kiln "just handle that complexity" of worktrees (December 2026) and approved the settings note saying each one is removed once its phase has merged back (2026-12-15). It is new: Kiln v1 never deletes a branch. In the PRD: AC-TREE-02, AC-MODE-03 |
| TREE-001 (part) | Who makes and who removes a parallel phase's worktree and branch | Left to the design 2026-12-15 | A build choice. Weighed: the phase's session, as the method's worktree steps say, against Kiln, which would then start the session in the worktree it made. Whichever is chosen, each parallel phase works in one worktree of its own, the person never makes or removes one, and its worktree and branch are removed only once its work is in the PRD's feature branch on origin, which the method's own clearing up also requires. A phase can still fail its done check after its worktree is removed, as with a missing Closed line, and is then resumed from Needs you as today (AC-STOP-01). In the PRD: AC-TREE-01, AC-TREE-02 |
| MODE-001 | The choice and the number can be changed during a run, applying to phases that haven't started | Written up 2026-12-15 | One sensible answer: the owner ruled the same for the optional steps, another setting for each PRD that shapes how each phase runs: "it would just honor that for any new phase" (2026-12-04), and every setting Kiln lets change during a run works this way. In the PRD: AC-MODE-04 |
| UI-001 | The run's page mockups settle where each new part sits; inside each part, the arrangement and wording follow Kiln's existing cards and rows | Written up 2026-12-15 | One sensible answer: the run's page was drawn to show where the design sits and wasn't walked through with the owner (2026-12-15), as on the optional steps, where he said of such a state "I don't think it's a UI thing that we need to worry about here" (2026-12-04). Building it as drawn would drop what today's card shows. In the PRD: Design to Build |
| STOP-001 (part) | Whether a phase that Kiln's launch rules would put on an account at its limit is launched, or held back until that account has usage | Left to the design 2026-12-15 | A build choice. Weighed: launching it as today's rules do (with no fallback that can be used, a launch stays on the first choice, is refused before any work and waits for usage, holding a place), against holding it back unstarted so its place is free for a phase that can use another account. Whichever is chosen, it waits for that account's usage, and the page says what it waits on. In the PRD: AC-STOP-01, AC-PAGE-04 |
| PLAN-001 (part) | A dependency list Kiln can't read in full makes its phase wait for every phase before it; it is never read as naming fewer phases | Written up 2026-12-15 | One sensible answer under the PRD's intent that no phase starts before the work it depends on: a list read only in part would let a phase start before one its document names. Research found Kiln's reading today picks out the phases it can and passes over the rest: of 1,987 phase documents in the plans split so far, 18% would read as naming fewer phases than they do, and 15% as naming none ("All prior phases", a range such as "45-49", a sentence after the last phase); in Kiln's own history, 4 of the 6 pairs of phases that would have run together and reworked each other's code had named the dependency. In the PRD: AC-START-02 |
| EST-001 (part) | The estimate treats every phase as the same length | Written up 2026-12-15 | One sensible answer before Start: Kiln keeps no timing across PRDs, and a phase's model tier is a weak guide to its length. Against real lengths the same-length figure is a median 3 to 7 points too hopeful. In the PRD: AC-EST-02 |
| STOP-001 (part) | While a phase waits for a usage limit, phases that don't depend on it keep starting by Kiln's usual launch rules; a stop that concerns the whole run starts nothing new | Written up 2026-12-15 | The team's call, one sensible answer for each. A usage wait is only a matter of time, with nothing wrong with the work, and Kiln's usage-limit recovery exists so a run doesn't sit idle. A whole-run stop leaves nothing known to be safe to start. In the PRD: AC-STOP-01 |
| PLAN-001 (part) | Kiln's public guide says a plan split before 2026-12-15 may leave a dependency unlisted, and that the method's phase-split can re-check its lists before In parallel is chosen | Written up 2026-12-15 | One sensible answer: the guide tells the person what Kiln can't tell from the plan; saying nothing would leave an older plan's short lists undisclosed. In the PRD: AC-GUIDE-01 |
| EST-001 (part) | Beside the Time figure, the person is told that it covers the planned phases only and that the audits and delivery aren't counted | Written up 2026-12-15 | Research settled it at 95%: trust is the gate for the feature, the owner thinks in whole-build hours, so a bare "Half the time" would read as the whole build, about twice the real saving; the first wording he saw named the planned phases. The words drawn may be reworded in the build (Design to Build). In the PRD: AC-EST-02, mockups 2, 3, 4 and 14 |
| EST-001 (part) | The Time figure never rounds the saving up, and gives no figure in hours | Written up 2026-12-15 | One sensible answer: a figure rounded up overstates the saving (the prototype's placeholder showed any saving under 30% as "A quarter less", so plans saving 20% and 9% would both have read so), and Kiln keeps no timing across PRDs, so hours would look precise without being so. In the PRD: AC-EST-02 |
| STOP-002 (part) | With several phases running, Pause now on the run's page pauses the whole run: every running phase, and nothing new starts | Written up 2026-12-15 | Research settled it at 95%. The owner asked for Pause now so he could "shut my laptop and go somewhere ... pause it until I come back" (2026-11-19), which a pause of one phase wouldn't do, and each phase's own Pause now is already one link away on its card. In the PRD: AC-STOP-02, AC-STOP-03 |
| THRESH-001 (part) | With In parallel chosen, only the phases on an account lower its threshold; an account no phase is on, a fallback included, keeps its agent's own | Written up 2026-12-15 | Research settled it at 95%. Counting only the phases on an account and counting every phase of the PRD make the same launch decision in nearly every case, about 1 launch in 1,000 builds apart on real plans. Where they differ, only counting every phase works against the reason for lowering the threshold: it can skip a fallback because of phases running elsewhere, and leave the phase on the account the lowering was meant to protect. The design the owner approved says "while two phases run on an account", and its card keeps the fallback at its own figure (2026-12-15). In the PRD: AC-THRESH-01 |
