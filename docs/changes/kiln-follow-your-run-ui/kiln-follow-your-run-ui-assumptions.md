# Kiln Follow Your Run UI - Assumptions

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

**Last Updated**: 2026-12-22
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Follow Your Run UI](kiln-follow-your-run-ui-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

---

## Saved Defaults Assumptions

### DEFAULTS-002. Can a person save Merge automatically, so that every new PRD starts with it on?

**Assumption**: **No: every new PRD starts on Wait for me, and Merge automatically is chosen on each PRD.** **This changes the design the owner approved on 2026-12-22**, which saves it with the rest. The owner was never told that it does.

**Save as my defaults** is a new button on the Settings tab. Every new PRD, in every project on that computer, then starts with the settings it saved. It leaves out this choice, an audit limit of 0 (DEFAULTS-005), the branch, and the two settings the owner has ruled are chosen on each PRD: **Extra steps in each phase** and **Allow early merges**.

**If they choose otherwise**: Once it is saved, **every new PRD in every project on that computer merges its own pull request**, unless it is turned off on that PRD. Saved for each project by itself, it reaches only that project's new PRDs. Either way the start page says **Merges by itself** before anything runs, and an audit's critical finding still holds the merge.

**Example**: A person saves the settings of a PRD that has **Up to 2 at once** and **Merge automatically**. The next PRD starts with **Up to 2 at once** and **Wait for me**.

**Why we think so**:
- One saved choice would reach projects that differ: some merge into develop and some into main, and a merge may start a deployment.
- The owner described choosing it when a build starts: "Right when you start the build, you can select that you want it to be automatically merged to the target branch at the end" (2026-12-19).
- Kiln once remembered, for each project, whether it may merge partway through a build. The owner had that removed, to "keep early-merge permission scoped to the current PRD" (2026-10-30).
- The two mistakes aren't equal. Leaving it out costs a press and one confirmation on each PRD, whether before the start or later. Saving it by mistake merges work nobody chose to merge.
- **Against:** the owner has said "I rarely ever merge anything myself anymore" (2026-11-21), and that Kiln "exists so that we can minimize stopping points as much as possible" (2026-11-15, about merges partway through a build).

**Confirm or Correct**:
- [ ] Correct — chosen on each PRD
- [ ] Wrong — it can be saved, for every project at once
- [ ] Wrong — it can be saved, for each project by itself
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🔴 HIGH

**Researched**: 2026-12-22; the owner's words, the approved design, earlier rulings, run records, seven other tools. A second pass that day (other chats, branches, pull requests) found nothing new. Out of reach: the full October and December chats.

---

### DEFAULTS-005. Can a person save an audit limit of 0, so that every new PRD skips that audit?

**Assumption**: **No: every new PRD starts with both audits on, and a 0 skips one on that PRD only.** **This changes the design the owner approved on 2026-12-22**, which saves a 0 with the rest. The owner was never told that it does. The next PRD gets the number of loops last saved, or **4** if none was.

**Depends on**: DEFAULTS-002

**If they choose otherwise**: Once a 0 is saved, every new PRD in every project on that computer skips that audit, until the limit is raised and saved again. The start page says so before anything runs.

**Why we think so**:
- The reasoning is DEFAULTS-002's. Leaving a 0 out costs a few presses on each PRD. Saving one by mistake leaves every later PRD without that check.
- The audits find something nearly every time. Of the 20 PRDs whose audits are on record, the delivery audit found something not fully built in 18, and the test audit found tests to fix in all 20.
- Nobody has set a 0 in any run on record.
- Of skipping the extra steps in each phase, the owner said "I don't think we should have any global way to set this" (2026-12-04). That was about the steps, not the audits.
- **Against:** every other number of loops is saved. Of a 0 itself the owner has said that Kiln "should honor that and basically skip it if that's what you said" (2026-12-04), though nobody had asked about saving one.

**Confirm or Correct**:
- [ ] Correct — a 0 stays on its PRD
- [ ] Wrong — a 0 can be a saved default too
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-22; the owner's words, the approved design, earlier rulings, run records, the audits of 20 PRDs. A second pass that day (other chats, branches, pull requests) found nothing new. Out of reach: the full chat of 2026-12-04.

---

## Run Page Assumptions

### VIEW-001. In a narrow pane, or with three phases running, does everything still have to fit without scrolling?

**Assumption**: **No: in either, some of it may need a scroll.**

| In a pane beside a terminal, of about | Before scrolling, with one or two phases running, a person sees |
|---|---|
| **1,100 by 1,120** pixels, half of a large screen | Everything: how far the PRD has got, each agent's last message, and the limits of the account in use |
| **860 by 1,320** | How far the PRD has got and each agent's last message. The limits, under the cards, may need a scroll |
| **560 by 860** | How far the PRD has got and the top of the first card: its phase, agent and model |

With **three phases** running, the third card stands below the other two, in a full-width window too. At **1,280 by 900** none of it shows without a scroll. The limits of a second account in use may need one there too.

**If they choose otherwise**: In a narrow pane the limits go above the cards, or the cards say less. Either one makes everything fit at about 860 wide, nearly always. At about 560 neither can, and with the limits on top no card shows until a person scrolls.

For three phases, a full-width window has **three narrow cards side by side**. At 1,280 by 900 a person then sees each one's phase, agent, model and the first **four or so short lines** of its agent's message. A phase's steps move below that, so they and the command it is running need a scroll in all three.

**Why we think so**:
- The owner agreed that "without scrolling, you can see how far the PRD is, what each phase is doing and on which model, and how close you are to a fallback" (2026-12-22). No window size was named.
- The owner on phases at once: "I do not want to over-optimize for parallelization because I don't know how many times we will actually choose parallelization" (December 2026).
- In the approved design's own drawing of three phases at once, a window of 1,280 by 900 shows only two cards.
- **Against:** "each phase" covers three as well, and a person can choose **Up to 3 at once**.
- **Against:** the owner does watch Kiln in a narrow pane. The owner's own pictures show one about 1,100 wide twice and 860 once (2026-12-21 and 22), and 560 once (2026-11-22). We don't know which is usual.

**Confirm or Correct**:
- [ ] Correct — either may need a scroll
- [ ] Wrong — in a narrow pane, put the limits above the cards
- [ ] Wrong — in a narrow pane, make the cards say less
- [ ] Wrong — all three phases must show in a full-width window
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-22; the owner's words, the pages measured at these sizes and others, run records, public figures on window sizes. A second pass that day (the owner's other chats) found the pictures. Out of reach: how often each width is used.

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### STOP-001. Is a stopped audit's terminal command always in view on its card?

**Assumption**: **Yes: the command shows on the card, as at every other stop.** This replaces a closed section, **Or run it yourself in a terminal**, in the design of Kiln Run It Again, a planned change to Kiln that isn't built yet. The owner suggested that section, approved it on 2026-12-19 and saw it again without comment on 2026-12-21.

**If they choose otherwise**: The command is in that closed section on the card, one press away.

**Why we think so**:
- Before approving the redesign on 2026-12-22, the owner was told that "every screen that stops for you shows the terminal command on the card".
- The brief written with that design (2026-12-22) says the command at a stop "is on the card, never behind a link", and names an audit among the work that uses the card. That is the brief's wording, not the owner's.
- **Against:** the owner was also told that the redesign left out the stopped audit's own page.

**Confirm or Correct**:
- [ ] Correct — in view on the card
- [ ] Wrong — in the closed section, one press away
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the owner's words, both approved designs, earlier rulings, run records, comparable tools. A second pass that day found what the owner saw on 2026-12-21 and was told on 2026-12-22. Out of reach: the full chat of 2026-12-19.

---

### DEFAULTS-001. Do saved settings reach runs already under way, as saved models do?

**Assumption**: **No: a run under way keeps the settings it has, and only PRDs that haven't started get the saved ones.** A PRD that hasn't started keeps all its settings too, once a person has changed one there that can be saved. Settings work differently from models here: saved models also reach a run under way, from the next thing it starts. A run takes the saved settings only when a person presses **Go back to my defaults** on it.

**If they choose otherwise**: Saving also changes the runs under way where nobody has changed a setting. Such a run could then build more phases at once, run more or fewer audit loops, or go past a review that a person meant to read.

**Why we think so**:
- Settings decide what work is done and where Kiln stops, in runs that nobody may be looking at.
- **Against:** a person who saves both may expect them to work the same way. The approved design says "Every new PRD starts with them." of saved settings and saved models alike, so it doesn't tell them apart.

**Confirm or Correct**:
- [ ] Correct — only PRDs that haven't started
- [ ] Wrong — runs under way too, as with models
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-22; the approved design, the owner's words, rulings on saved models, today's code, run records, comparable tools. A second pass that day (other chats, branches, pull requests) found nothing new. Out of reach: the owner's chats of October to December.

---

### DEFAULTS-003. Is there a page for saved settings, as Model defaults is for models?

**Assumption**: **No: a person sees them on the Settings tab of a new PRD, before it starts.** To change one, a person changes it on a PRD's Settings tab and presses **Save as my defaults**.

When every open PRD is already running, that means changing it on a run that still allows it, saving, and changing it back there; the run uses the new setting in between. Otherwise it waits for the next new PRD.

**If they choose otherwise**: Model defaults also gets the rows of the Settings tab that can be saved.

**Why we think so**:
- The approved design has no such page, and every new PRD shows the saved settings before anything runs on them.
- **Against:** models have a page, and the owner hasn't said where saved settings should be found.

**Confirm or Correct**:
- [ ] Correct — on a PRD's Settings tab only
- [ ] Wrong — add them to Model defaults
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-22; the approved design, what the owner was told and said, rulings on models, today's pages, run records, comparable tools. A second pass that day (other chats, branches, pull requests) found nothing new. Out of reach: the owner's chats of October to December.

---

### SCREENS-001. Do the pages this change doesn't redraw keep today's look?

**Assumption**: **Yes: a part that also stands on another page changes only on the pages the design names.** These keep the look they have today:
- The commands to copy on the home screen, on the page shown once Kiln has exited, and in the notice of a new version.
- The state line at the top of the Folder missing page, and the settings a person sees on it. Its models table and Accounts card do change.

**If they choose otherwise**: Those pages get the new command box, state line and settings rows too, so a command or a setting looks the same everywhere in Kiln.

**Why we think so**:
- The approved design draws the start page, the run page and the session page, and none of these others.
- Its list of the pages it touches doesn't name the home screen, and it says that the notice of a new version isn't drawn.
- **Against:** the owner wants it consistent. Of the button that leads back, the owner said that it "is more of a global change wherever we might have such a button", and of the whole design, that "the UI is consistent".
- **Against:** a command to copy will look one way on a run's page and another on the home screen.

**Confirm or Correct**:
- [ ] Correct — those pages stay as they are
- [ ] Wrong — give them the new look too
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the approved design, what it leaves out, the owner's words, and which of today's pages share a part with it.

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| SESSION-001 | A command that reopens a conversation shows only once Kiln has let go of the work | Written up 2026-12-22 | AC-SESSION-03. The approved design draws it beside a running session. There, a second Claude Code session would work on the same files unseen, and Codex refuses to open one |
| REVIEW-001 | The early review uses the final review's page, without the technical design overview | Written up 2026-12-22 | AC-START-01 and AC-REVIEW-01. How feedback is answered there stays as today: AC-REVIEW-02 |
| MODELS-001 | Model defaults sets the defaults only, and loses its switch to one PRD | Written up 2026-12-22 | AC-MODELS-06. The page had the switch because it was the only place to change one PRD's models. The Models tab is now that place |
| FIGURES-001 | Before the phases are planned, each number of phases at once shows the most it can do | Answered 2026-12-22 | AC-SETTINGS-03. The owner, 2026-12-22: "you have to specify here the stuff about how many more tokens and how much time you're going to save". Told that only at-best figures are possible before planning, the owner approved the design that shows them. The token figures are Kiln Parallel Phases' own rule for six phases |
| SCOPE-001 | Every part is built, and none is marked to go first | Written up 2026-12-22 | Nothing is cut, and the phase plan sets the order |
| DEFAULTS-002 (early merges) | Allow early merges is off on every new PRD, and saved defaults never hold it | Answered 2026-12-22 | AC-DEFAULTS-04. The owner, 2026-10-30: "remove the remember/reuse feature and its preference storage, update the requirements, and keep early-merge permission scoped to the current PRD." |
| DEFAULTS-004 | Deliverable review, test hardening and the refactor pass are on for every new PRD, and saved defaults never hold them | Answered 2026-12-22 | AC-DEFAULTS-04. The owner, 2026-12-04: "It's just always on a per-PRD basis … I don't think we should have any global way to set this. Anytime you start a new PRD, these are all checked off by default, and you should have to come in here and explicitly uncheck it if you want that" ("checked off" meant ticked) |
