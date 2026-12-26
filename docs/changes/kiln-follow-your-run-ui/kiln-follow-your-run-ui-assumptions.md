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
| DEFAULTS-002 | Every new PRD starts on Wait for me, and Merge automatically is chosen on each PRD | Confirmed 2026-12-22 | AC-DEFAULTS-04. The owner, 2026-12-22: "your first two there sound right. I agree with that." |
| DEFAULTS-005 | An audit limit of 0 stays on its PRD, and every new PRD starts with both audits on | Confirmed 2026-12-22 | AC-DEFAULTS-04. The owner's same answer as for DEFAULTS-002 |
| VIEW-001 | In a narrow pane, or with three phases running, some of the page may need a scroll | Accepted 2026-12-22 | AC-NOW-03. The owner, 2026-12-22: "I'm not 100% following, but it sounds fine." |
| DEFAULTS-001 | Saved settings reach only PRDs that haven't started, and a run under way takes them when the person presses Go back to my defaults on it | Accepted 2026-12-22 | AC-DEFAULTS-02 and AC-DEFAULTS-03. The owner, 2026-12-22, accepted it and preferred that going back to the defaults also work on a run already started, which AC-DEFAULTS-02 has for every row that can still be changed |
