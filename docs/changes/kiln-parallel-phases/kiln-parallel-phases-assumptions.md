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

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Parallel Phases](kiln-parallel-phases-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

**Technical details** will be documented in the technical design, once it is written.

---

## Fallback Assumptions

### THRESH-001. Does Kiln lower an account's fallback threshold by itself, 5 points for each extra phase running on it, with no new setting?

**Assumption**: **Yes: Kiln takes 5 points off for each extra phase, and there is nothing new to set.** With an agent's threshold at **95**, its account hands over at **95** while one phase runs on it, **90** while two do and **85** while three do. An agent set to 80 goes 80, 75, 70.

**Why we think so**:
- The owner asked for the threshold to come down while several phases run, without getting "too crazy with that", and left the method open: either the person picks another level, or Kiln "intelligently pulls it down based on the number that you have in parallel".
- The owner also asked for setup to stay at two choices: how phases run, and how many. A second percentage for each agent would be a third thing to set.
- The approved mockup draws this version.

The **5 points** is a placeholder nobody has measured. It is meant to leave room for the extra sessions to finish what they started before the limit is reached.

**If they choose otherwise**: Model defaults gains a second percentage for each agent, used while more than one phase runs on its account, and the Accounts card shows that figure in place of the lowered one.

**Confirm or Correct**:
- [ ] Correct — Kiln lowers it by 5 points for each extra phase, with no setting
- [ ] Wrong — Kiln lowers it by itself, but by a different amount: _______________
- [ ] Wrong — the person sets a second percentage for each agent
- [ ] Wrong — different approach: _______________

**Confidence**: 60% | **Impact**: 🟡 MEDIUM

---

## Workflow Assumptions

### STOP-001. When one phase stops and needs the person, do the other running phases finish while no new phase starts?

**Assumption**: **Yes: the phases already running finish and merge back, and Kiln starts nothing new until the stopped phase is resolved.** The same holds while a phase waits for a usage limit to reset. With phases 3 and 4 running, if phase 3 ends with a question, phase 4 carries on to the end and merges back; phase 6, which could otherwise start, waits until the person has dealt with phase 3.

**Why we think so**:
- Today no later phase starts while a phase needs the person or waits for usage. This keeps that rule for phases that haven't started.
- Stopping phase 4 as well would throw away work that has nothing to do with phase 3's problem.
- The owner asked that running in parallel not be over-built, so the simpler rule is proposed. It costs time only when a phase stops, which the requirements work is meant to make rare.

**If they choose otherwise**: Kiln keeps starting every phase that doesn't depend on the stopped one, so a run's page can show a phase needing the person beside new phases starting, and the build gets further before anyone returns to it.

**Confirm or Correct**:
- [ ] Correct — running phases finish, nothing new starts
- [ ] Wrong — keep starting phases that don't depend on the stopped one
- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🟡 MEDIUM

---

### AUDIT-001. Do a test audit's batches of test fixes still run one at a time when In parallel is chosen?

**Assumption**: **Yes: test-fix batches run one at a time, in the audit's order.** Phases a test audit adds for a delivery gap still run in parallel, like any other added phase.

**Why we think so**:
- The owner wants test fixing in parallel where it can be: "If there are multiple test-fixing phases, if they're able to run in parallel, it would probably be good and save time."
- The Enso Method's test audit plans its fixing as batches that run strictly in order, each handing on to the next through one file, and a batch can re-cut the batches after it. Nothing in that file says which batches are independent, so Kiln has nothing to read that would make running two at once safe.
- Changing that would be a change to the method, which this PRD leaves alone.

**If they choose otherwise**: Kiln runs up to the chosen number of test-fix batches at once. That first needs the method's test audit to say which batches can run together, as the phase documents do for phases.

**Confirm or Correct**:
- [ ] Correct — test-fix batches stay one at a time in this version
- [ ] Wrong — run test-fix batches in parallel too
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

## Scope Assumptions

### SCOPE-001. Does Kiln leave it to the sessions to keep parallel phases from colliding outside git, adding nothing of its own?

**Assumption**: **Yes: Kiln adds nothing of its own in this version.** Separate worktrees keep two phases' files apart. They don't keep apart a dev server port, a local database or test records, so one phase's tests could fail or pass because of the other. The Enso Method already tells a session working beside another to use **its own port, its own database name and its own tagged test records**, and Kiln relies on that.

**Why we think so**:
- Kiln can't know in general which ports, databases or services a project's tests use. The session can, because it reads the project.
- The owner's principle is that Kiln adds nothing the method doesn't already ask for, so a plan runs the same way by hand.

**If they choose otherwise**: Kiln gives each phase running beside another something of its own to use, such as a port range and a database name, and tells its session what they are.

**Confirm or Correct**:
- [ ] Correct — rely on the method's rule; Kiln adds nothing
- [ ] Wrong — Kiln hands each parallel phase its own ports and names
- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. A stakeholder can still correct any of them.

### RULE-001. When a phase that must run alone is next, does Kiln start nothing new, let the running phases finish, then run it?

**Assumption**: **Yes: once such a phase is the earliest one in the plan that can start, nothing else starts until it has run.** Kiln lets the phases already running finish and merge back, runs it with nothing beside it, then carries on. A phase runs alone when it was planned as needing the person or when it merges to a shared branch when it finishes; the owner agreed to both.

**Why we think so**: The owner said which phases run alone, not what happens around them. Waiting for the running phases wastes none of their work, and holding the phases behind it stops a phase that needs a person, or that merges early, from being pushed back again and again.

**If they choose otherwise**: Kiln keeps filling places with other phases and runs the lone phase only when nothing else can start, so it can run much later than its place in the plan.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

### TREE-001. Does Kiln remove a phase's own worktree and branch once that phase has merged back?

**Assumption**: **Yes: Kiln removes them as soon as the phase's work is in the PRD's feature branch on origin.** It removes only what it made for a phase, and never one holding work that hasn't merged back. The PRD's own worktree is kept, as today.

**Why we think so**: The owner asked that Kiln "just handle that complexity" of worktrees. A long build would otherwise leave a folder for every phase that ran beside another. Today Kiln never deletes a worktree or a branch, so this is new, but nothing is lost: the work is already in the feature branch.

**If they choose otherwise**: Kiln keeps every phase's worktree and branch and lists them when the run ends, for the person to remove.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

### MODE-001. Can the person change how phases run, and the number, while the PRD is running?

**Assumption**: **Yes: the choice can be changed during a run, and the change applies to phases that haven't started.** Phases already running carry on. After a change to One at a time, or from 3 to 2, Kiln starts nothing until fewer than the new number are running.

**Why we think so**: The approved mockup shows the choice on a run's page with Change beside it. A person who sees an account running low, or a build going well, would want to turn parallel down or up without starting again.

**If they choose otherwise**: The choice is fixed at Start, as the worktree and branches are, and a run's page shows it without Change.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

### EST-001. Does the estimate give a time figure, worked out by treating every phase as the same length?

**Assumption**: **Yes: the estimate shows about how much sooner the build ends, counting every phase as the same length.** A plan of 8 phases that would run in 5 groups reads **"A third less"**, with **"8 phases in the time of 5"** beneath it.

**Why we think so**:
- The owner asked for the number of phases that can run in parallel and an estimate of the extra tokens. The time figure was added in the design, which the owner reviewed and approved.
- Kiln doesn't know how long a phase will take before it runs, so equal lengths is the simplest honest basis. The line beneath the figure shows the counts it came from.

**If they choose otherwise**: The Time figure is left out, or is worked out some other way, such as from how long each tier of phase has taken in earlier runs.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — leave the time figure out
- [ ] Wrong — correct answer: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### EST-002. Does the estimate say parallel uses 5 to 10% more tokens at two at once, and 10 to 15% more at three?

**Assumption**: **Yes: "5–10% more" at 2 and "10–15% more" at 3, whenever at least one phase can run beside another.** The extra is merging phases back and re-running tests.

**Why we think so**: The owner asked for a rough figure, knowing it can't be accurate: "it might be at least worth giving some sort of estimate just so that we can put something in front of the user to let them know this." These ranges are the mockup's placeholders. **Nobody has measured them**; no PRD has been built in parallel yet.

**If they choose otherwise**: The Tokens figure shows different ranges, or says only that parallel uses more tokens without giving a number.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — different ranges: _______________
- [ ] Wrong — say it uses more, with no number

**Confidence**: 50% | **Impact**: 🟢 LOW

---

### TIME-001. While phases run at the same time, does the PRD total count that time once?

**Assumption**: **Yes: the PRD total's running time counts each stretch of time once, however many phases were running in it.** Two phases that each run for an hour, side by side, add **one hour** to the total, not two. Each phase's own row still shows its own hour.

**Why we think so**: The point of running in parallel is a build that ends sooner, and the PRD total is where a person reads how long a build took. Adding every session's time would show the same total whether or not anything ran in parallel.

**If they choose otherwise**: The total adds every session's time, so a parallel build shows more running time than passed on the clock.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

### UI-001. Is the run's page built in the mockup's arrangement, though the owner didn't go through it state by state?

**Assumption**: **Yes: the parts of a run's page that running in parallel adds are built as the mockups arrange them.** Those are one card for each running phase, side by side; the line on a card bringing in another phase's work; the header's count; each waiting phase's line and the Runs alone tag; and the Accounts entry's tag and threshold line. Everything else on the page stays as Kiln has it today.

**Why we think so**: The owner went through the settings and the estimate closely, then approved the whole board ("ok the mockup looks great"). The run's page was drawn to show where the design sits and wasn't walked through with the owner one state at a time.

**If they choose otherwise**: The run's page shows the same facts in an arrangement worked out during the build, and only the settings and the estimate follow the mockups exactly.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
