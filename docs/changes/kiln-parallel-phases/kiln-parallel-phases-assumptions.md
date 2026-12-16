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

**Last Updated**: 2026-12-16
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Parallel Phases](kiln-parallel-phases-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** are documented in the [technical design](kiln-parallel-phases-technical-design.md).

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said, or is easy to change later. The stakeholder review shows them in an optional closing section.

### EST-001. Does the estimate's Time figure cover the planned phases only, rather than the whole build?

**Assumption**: **Yes: the Time figure says how much less time the phases in the plan take, not the whole build.** The audits at the end add phases and time of their own, which no estimate can know beforehand. A plan of 8 phases that Kiln can run in 5 steps (groups of phases that run together, one after another) reads **"A third less"**, with **"8 planned phases in the time of 5. Audits and delivery not counted"** beneath it.

**Why we think so**:
- The owner named "the time" as one of the estimate's three parts and approved the design with it; the figure drawn was a placeholder. The first wording he saw covered the planned phases, "The 8 planned phases take about as long as 5 do one at a time" (2026-12-15), and he asked only that it be easier to take in at a glance.
- **Before Start, Kiln knows only the plan.** Planned phases are a median **44%** of the time a build's sessions work (21 PRDs whose audits ran under Kiln), so "Half the time" for the phases is about **18–23% less** for the whole build, and "A third less" about **15%**. A whole-build figure needs an assumed share, which ranges from **10% to 77%** across PRDs.
- **Against:** the owner thinks in whole-build hours: "40 hours of consecutive time to implement", and "the auditing is a decent chunk of the time as well" (December 2026). That is why the line beneath says what isn't counted.

**If they choose otherwise**: The Time figure becomes a share of the whole build, worked out from an assumed share for the planned phases (about 15% less for the 8-in-5 plan), and the line beneath no longer says audits and delivery aren't counted.

**Confirm or Correct**:
- [ ] Correct — the planned phases only
- [ ] Wrong — give it as a share of the whole build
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

### STOP-002. After pausing the whole run, does Kiln start new phases again as soon as the person resumes any one phase it holds, even one that was already waiting, or only once every paused phase is resumed? Does a Codex phase finish and merge back meanwhile?

**Assumption**: **As soon as the person resumes any one; and yes, a phase whose agent the run's Pause now can't pause runs on to the end of its phase and merges back.**

1. **After Pause now on the run's page,** Kiln starts nothing on its own, not even after a usage wait or a restart, until the person hands back **any one phase holding a place** (with its Resume, Resume now or any other way a phase is handed back now), or cancels the pause before every phase has stopped. That includes a phase that was **already waiting for usage** when the pause began. Every other paused phase keeps its own Resume.
2. **A phase whose agent the run's Pause now can't pause,** such as one on Codex, runs on to the end of its phase and merges back, as Pause after lets a phase do; it is then done and frees its place, though nothing new starts while the pause holds. Until it finishes, the page names it and says why.

**Example**: At up to 2 at once, phase 3 runs on Claude Code and phase 4 on Codex. The person presses Pause now on the run's page to close the laptop. Phase 3 stops after its current command; the page says phase 4 runs on Codex and finishes its phase first, which it does and merges back. Back the next morning, the person presses Resume on phase 3, which ends the run's pause, and phase 6 starts in the place phase 4 left.

**Why we think so**:
- **Resuming one phase:** the owner asked for Pause now to "shut my laptop and go somewhere ... pause it until I come back", and "easily resume it later" (2026-11-19). Starting again at the first phase handed back means the run doesn't wait on which card he presses last. **Against:** waiting until every paused phase is handed back is the more predictable reading.
- **A phase already waiting:** while the run is paused, a usage wait's automatic resume doesn't run, so a waiting phase is at rest because of the run's pause as well, and on the page it looks no different from one the pause stopped. Treating its Resume now differently would be the kind of gotcha the owner said would scare him away from Pause now (2026-11-19). **Against:** in Kiln's usage-limit recovery, a pause already asked for stays pending through a usage wait, so a pause that outlasts a wait has a precedent.
- **A Codex phase:** of Pause now, the owner said "if there's a bunch of gotchas in it, then I will probably just be scared away from it" (2026-11-19). He ruled that Exit Kiln with several runs is one action over everything working, never withheld, listing each run with what will happen to it: "make the impact of that clear" (2026-12-02). With a Codex phase live on 2026-11-28, he chose Pause after and let its activity run 41 more minutes.
- Today's Pause now is withheld while a Codex session runs because Live Session Control limited its scope (its SCOPE-001), not because the owner asked for it, so letting a Codex phase finish departs from nothing he said.
- Withholding the run's Pause now leaves only **Pause after these phases**, which waits for whole phases: a median **2.3 hours**, 1 in 10 over 5 hours. Codex built phases in **5 of 27** PRDs.
- **Against letting it finish:** until that phase finishes, the laptop can't be closed, about **79 minutes** on average for a Codex activity paused at a random moment; a withheld button says so before he presses it.

**If they choose otherwise**: If the run's pause waits for every paused phase, nothing new starts until the last paused phase is handed back, and resuming one phase alone doesn't restart the schedule. If only a phase the pause itself brought to rest ends it, Resume now on a phase that was already waiting lets that phase go on alone: the run stays paused, and its panel says so until one of the phases the pause stopped is resumed. If a Codex phase can't finish under it, the run's Pause now is unavailable while a Codex phase is running, naming that phase; the person pauses the other phases one by one or uses Pause after these phases, which is how a single Codex session is handled today.

**Confirm or Correct**:

After pausing the whole run:
- [ ] Correct — new phases start again as soon as any one phase it holds is resumed, one that was already waiting included
- [ ] Wrong — only once every paused phase is resumed
- [ ] Wrong — only a phase the pause stopped ends it; resuming one that was already waiting lets that phase go on alone

A phase whose agent the run's Pause now can't pause, such as one on Codex:
- [ ] Correct — it finishes its phase and merges back; nothing new starts until the pause ends
- [ ] Wrong — withhold the run's Pause now while such a phase is running

- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🟡 MEDIUM (which hand-back ends the pause, on its own: 🟢 LOW)

**Researched**: 2026-12-16 (three passes); the Pause Now PRD and its rulings, live session control's criteria, its history and the conversation in which it was worked out, the owner's messages of 2026-11-19 asking for Pause now, his ruling on Exit Kiln with several runs, the parallel brief and approved prototype, Kiln's control commands and pause records, Kiln's run records (control receipts and the owner's own pauses, which agents built which PRDs, how long Codex and Claude Code activities run), Argo Workflows' and Airflow's documentation; the second pass found nothing new that changes the answer; the third, on a phase already waiting when the run pauses, read the design's handling of a usage wait under the run's pause and usage-limit recovery's handling of a pause pending through a wait, and widened the answer to cover it; not tried: how often and how long the owner has used Pause now in the browser (those presses aren't recorded), a full read of every Codex session.

---

### MODE-002. Can a build whose requirements Kiln wrote run in parallel from its first phase, or does it start one at a time until changed on the run's page? — ⏳ PENDING (Added 2026-12-16 — new question; 85% confidence)

**Assumption**: **It can run in parallel from its first phase: the Phases run choice, the number and the estimate are also on the final review,** the requirements run's last screen, in its How Kiln will deliver it panel beside **Start the build**, and the build starts as chosen there. The screen before a requirements run starts has no phase plan yet, so it doesn't offer the choice. The setup panel shown when a PRD's folder has gone missing is unchanged.

**Why we think so**:
- **The owner has ruled on this kind of setting.** Of a run that began from requirements: "it didn't give me the ability anywhere to change things like what each implementation phase runs … it seems like you should be able to set that before you even start. That's what I want to address here" (2026-12-08). That was fixed by putting the optional steps on the final review "so both can be set before the run or the build starts" (Kiln Optional Implementation Steps, AC-STEPS-01). His brief places the Phases run choice "in the settings for a PRD" too.
- **Starting one at a time costs a whole phase.** Changed on the run's page, the phase already working finishes with nothing beside it (AC-MODE-04), a median **2.3 hours**. **4 of 20** PRDs Kiln has started since 2026-12-02 began from source material.
- **Against:** the approved design drew the choice only on Documents found and a run's page, and the owner does "not want to over-optimize for parallelization" (December 2026).

**If they choose otherwise**: The final review keeps its delivery settings as they are, so a build whose requirements Kiln wrote starts **One at a time**. The person chooses In parallel with **Change** on the run's page once the build is running, and its first phase runs with nothing beside it.

**Confirm or Correct**:
- [ ] Correct — the choice is on the final review too, so the build can run in parallel from its first phase
- [ ] Wrong — leave the final review as it is; In parallel is chosen with Change on the run's page
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

**Researched**: 2026-12-16; the owner's brief, his messages of 2026-12-08 about setting a build's options before a requirements run, Kiln Optional Implementation Steps' and Kiln Requirements Stages' criteria for the final review, Kiln's final review and Documents found screens, the approved prototype and mockups, Kiln's run records (how PRDs began since 2026-12-02, how long phases run).

---

### PAGE-001. With more than one phase running, does the run's working line on the home screen still say the step it is on and the step that follows? — ⏳ PENDING (Added 2026-12-16 — new question; 70% confidence)

**Assumption**: **Yes: it keeps its Running now lead and names the phases being implemented.** After the header's words, as in "Implementing 2 phases", it says **Running now** `implement-from-requirements` **"Phases 3 and 4"**, then the skill of the step the run's page marks **Next**: `implement-from-requirements` while a phase is left to start, or `delivery-audit` once none is. Each running phase's Build piece is outlined on the track.

**Example**: At up to 2 at once, phases 3 and 4 are running and phase 6 is marked Next on the run's page. The line reads "Implementing 2 phases", then Running now `implement-from-requirements` "Phases 3 and 4", then `implement-from-requirements`. Once every planned phase has started, the step after is `delivery-audit`.

**Why we think so**:
- In the brief for the home screen's next step (2026-12-08), the owner asked that steps be "never left as a bare count": "there's always a very specific next step … run a particular skill".
- Only phases that implement can hold a place beside another (AC-AUDIT-01), so the skill named for the step it is on is never in doubt.
- **Against:** the header already gives the count, and the line was designed for one step at a time; naming several phases on it is our reading, not something the owner drew. Hence **70%** that it names the phases, against **85%** that it keeps a lead at all.

**If they choose otherwise**: The working line gives only the header's words, as in "Implementing 2 phases", with no skill and no step after it, while more than one phase holds a place.

**Confirm or Correct**:
- [ ] Correct — it names the phases being implemented and the step marked Next
- [ ] Wrong — just the count, with no skills
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

**Researched**: 2026-12-16; the owner's brief for the home screen's next step and his feedback on it, Kiln Home Next Step's criteria, how the home screen's working line builds its words today, which work can hold a place beside a phase in this PRD.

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
| RULE-002 | With In parallel chosen, a phase that opens by merging in earlier work ("First step: merge Phase N") runs alone, the whole phase, in the PRD's worktree, stopped or not; its Runs alone tag says which phases it merges in | Written up 2026-12-16 | The team's call, one sensible answer. Something must hold such a phase: a phase never starts before the work it depends on is in place, and the phases it merges in count as done, so a phase needing their work could otherwise start beside it from a feature branch that doesn't hold that work yet. Running alone is the form the owner accepted for a merge known in advance ("Or if it knows in advance, it's going to do an early merge. I guess that makes sense as well", December 2026), and fits "I do not want to over-optimize for parallelization". In the PRD: AC-ALONE-01, AC-PAGE-04; Technical Design §The Schedule, Which phases start |
| TREE-001 | A parallel phase's worktree and branch are removed once its work has merged back; one holding work that hasn't merged back stays | Written up 2026-12-15 | One sensible answer: the owner asked that Kiln "just handle that complexity" of worktrees (December 2026) and approved the settings note saying each one is removed once its phase has merged back (2026-12-15). It is new: Kiln v1 never deletes a branch. In the PRD: AC-TREE-02, AC-MODE-03 |
| TREE-001 (part) | Who makes and who removes a parallel phase's worktree and branch | Moved to design 2026-12-16 | A build choice: Technical Design §Design Decisions and §A Parallel Phase's Workspace. Kiln makes both before the session starts and removes both after its done check passes; that beat the phase's session doing so by the method's worktree steps. Either way, each parallel phase works in one worktree of its own, the person never makes or removes one, and its worktree and branch are removed only once its work is in the PRD's feature branch on origin, which the method's own clearing up also requires. A phase can still fail its done check after its worktree is removed, as with a missing Closed line, and is then resumed from Needs you as today (AC-STOP-01). In the PRD: AC-TREE-01, AC-TREE-02 |
| MODE-001 | The choice and the number can be changed during a run, applying to phases that haven't started | Written up 2026-12-15 | One sensible answer: the owner ruled the same for the optional steps, another setting for each PRD that shapes how each phase runs: "it would just honor that for any new phase" (2026-12-04), and every setting Kiln lets change during a run works this way. In the PRD: AC-MODE-04 |
| UI-001 | The run's page mockups settle where each new part sits; inside each part, the arrangement and wording follow Kiln's existing cards and rows | Written up 2026-12-15 | One sensible answer: the run's page was drawn to show where the design sits and wasn't walked through with the owner (2026-12-15), as on the optional steps, where he said of such a state "I don't think it's a UI thing that we need to worry about here" (2026-12-04). Building it as drawn would drop what today's card shows. In the PRD: Design to Build |
| STOP-001 (part) | Whether a phase that Kiln's launch rules would put on an account at its limit is launched, or held back until that account has usage | Moved to design 2026-12-16 | A build choice: Technical Design §The Schedule, Held back for an account. It is held back unstarted, so its place is free for a phase that can use another account; that beat launching it as today's rules do (with no fallback that can be used, a launch stays on the first choice, is refused before any work and waits for usage, holding a place). Either way, it waits for that account's usage, and the page says what it waits on. In the PRD: AC-STOP-01, AC-PAGE-04 |
| PLAN-001 (part) | A dependency list Kiln can't read in full makes its phase wait for every phase before it; it is never read as naming fewer phases | Written up 2026-12-15 | One sensible answer under the PRD's intent that no phase starts before the work it depends on: a list read only in part would let a phase start before one its document names. Research found Kiln's reading today picks out the phases it can and passes over the rest: of 1,987 phase documents in the plans split so far, 18% would read as naming fewer phases than they do, and 15% as naming none ("All prior phases", a range such as "45-49", a sentence after the last phase); in Kiln's own history, 4 of the 6 pairs of phases that would have run together and reworked each other's code had named the dependency. In the PRD: AC-START-02 |
| EST-001 (part) | The estimate treats every phase as the same length | Written up 2026-12-15 | One sensible answer before Start: Kiln keeps no timing across PRDs, and a phase's model tier is a weak guide to its length. Against real lengths the same-length figure is a median 3 to 7 points too hopeful. In the PRD: AC-EST-02 |
| STOP-001 (part) | While a phase waits for a usage limit, phases that don't depend on it keep starting by Kiln's usual launch rules; a stop that concerns the whole run starts nothing new | Written up 2026-12-15 | The team's call, one sensible answer for each. A usage wait is only a matter of time, with nothing wrong with the work, and Kiln's usage-limit recovery exists so a run doesn't sit idle. A whole-run stop leaves nothing known to be safe to start. In the PRD: AC-STOP-01 |
| PLAN-001 (part) | Kiln's public guide says a plan split before 2026-12-15 may leave a dependency unlisted, and that the method's phase-split can re-check its lists before In parallel is chosen | Written up 2026-12-15 | One sensible answer: the guide tells the person what Kiln can't tell from the plan; saying nothing would leave an older plan's short lists undisclosed. In the PRD: AC-GUIDE-01 |
| EST-001 (part) | Beside the Time figure, the person is told that it covers the planned phases only and that the audits and delivery aren't counted | Written up 2026-12-15 | Research settled it at 95%: trust is the gate for the feature, the owner thinks in whole-build hours, so a bare "Half the time" would read as the whole build, about twice the real saving; the first wording he saw named the planned phases. The words drawn may be reworded in the build (Design to Build). In the PRD: AC-EST-02, mockups 2, 3, 4 and 14 |
| EST-001 (part) | The Time figure never rounds the saving up, and gives no figure in hours | Written up 2026-12-15 | One sensible answer: a figure rounded up overstates the saving (the prototype's placeholder showed any saving under 30% as "A quarter less", so plans saving 20% and 9% would both have read so), and Kiln keeps no timing across PRDs, so hours would look precise without being so. In the PRD: AC-EST-02 |
| STOP-002 (part) | With several phases running, Pause now on the run's page pauses the whole run: every running phase, and nothing new starts | Written up 2026-12-15 | Research settled it at 95%. The owner asked for Pause now so he could "shut my laptop and go somewhere ... pause it until I come back" (2026-11-19), which a pause of one phase wouldn't do, and each phase's own Pause now is already one link away on its card. In the PRD: AC-STOP-02, AC-STOP-03 |
| STOP-002 (part) | In a parallel run, pausing one phase, or taking it over in a terminal, holds only that phase: the others carry on, phases that don't need its work keep starting, and it keeps its place | Written up 2026-12-16 | The team's call, one sensible answer: with In parallel the run has its own Pause now and Pause after these phases, so a pause of one phase holding everything would only copy those controls. It follows the owner's wish that anything stopping a run be "prevented if at all possible" (December 2026) and the confirmed STOP-001; the case for holding everything was imagined, not something he said. In the PRD: AC-STOP-03; Technical Design §Pausing, One phase |
| THRESH-001 (part) | With In parallel chosen, only the phases on an account lower its threshold; an account no phase is on, a fallback included, keeps its agent's own | Written up 2026-12-15 | Research settled it at 95%. Counting only the phases on an account and counting every phase of the PRD make the same launch decision in nearly every case, about 1 launch in 1,000 builds apart on real plans. Where they differ, only counting every phase works against the reason for lowering the threshold: it can skip a fallback because of phases running elsewhere, and leave the phase on the account the lowering was meant to protect. The design the owner approved says "while two phases run on an account", and its card keeps the fallback at its own figure (2026-12-15). In the PRD: AC-THRESH-01 |
| THRESH-001 | With In parallel chosen, an account's threshold comes down 5 points for each phase in progress on it beyond the first, and moves as phases start and finish; it is not one fixed figure set by the number chosen | 2026-12-16 | Per the reply to the stakeholder review (2026-12-16): Confirmed, the moving figure and the 5 points both. A session with nothing beside it on its account, an audit included, meets its agent's own threshold. In the PRD: AC-THRESH-01 to AC-THRESH-03, Out of Scope |
| STOP-001 | While a phase is stopped with a question for the person, phases that don't depend on it keep starting and those that do wait; while a phase planned as needing the person is stopped, nothing else starts; a phase that is stopped or waiting for usage keeps its place, so while waiting phases hold every place nothing new starts, on the fallback included | 2026-12-16 | Per the reply to the stakeholder review (2026-12-16): Confirmed, all four parts. In the PRD: the term "holds a place", AC-START-01, AC-ALONE-01, AC-STOP-01 |
| PLAN-001 | In parallel is offered for every plan, whenever it was split, and nothing on the screen differs for one split before the Enso Method tightened its dependency rules on 2026-12-15 | 2026-12-16 | Per the reply to the stakeholder review (2026-12-16): Confirmed. In the PRD: Business Context, AC-MODE-01, Out of Scope; what the guide says of an older plan is AC-GUIDE-01 |
