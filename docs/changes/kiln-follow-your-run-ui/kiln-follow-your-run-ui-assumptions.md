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

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Follow Your Run UI](kiln-follow-your-run-ui-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

---

## Session Assumptions

### SESSION-001. Does the command that takes a running session over show only once the session has stopped?

**Assumption**: **Yes: while a session runs, the place of its command says to pause it first, and the command shows once the session has paused, stopped or ended.** Two sessions then never work on the same files at once.

**Example**: Phase 3 is running. Its session page says **"Pause it first. The command shows here once the session has stopped, so two sessions never work on it at once."** The person presses **Pause now**, and seconds later the command is there to copy.

**Why we think so**:
- It is today's rule: Kiln shows the command only when a terminal can safely take over (AC-TAKE-02 in Kiln Live Session Control, AC-PAUSE-03 in Kiln Pause Now). A second session on the same conversation would write to the same files.
- The owner asked for the command wherever Kiln stops: "if it's stopping you because it needs you, one of the key things that you might need to do is get the `--resume` command. I just want to make sure that that's doable everywhere" (December 2026). Every stop has it (AC-STOP-02).
- Pausing takes seconds, and one press goes on from it.
- **Against:** the design approved on 2026-12-22 draws the command beside a running session. The owner didn't comment on it there.

**If they choose otherwise**: The command stands beside a running session too, with a warning to pause first. Someone who pastes it without pausing has two sessions writing the same files.

**Confirm or Correct**:
- [ ] Correct — only once the session has stopped
- [ ] Wrong — show it beside a running session too, with a warning
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-22; the owner's brief, the approved design, the earlier criteria on taking a session over and on pausing; not tried: how often a session is taken over in a terminal while it runs.

---

## Saved Defaults Assumptions

### DEFAULTS-002. Can a person's saved defaults let Kiln merge without asking on each PRD?

**Assumption**: **Only the final pull request's merge: Merge automatically can be a saved default. Allow early merges can't, and is off on every new PRD.** The start card says on each PRD that Kiln will merge by itself.

**Example**: A person saves settings with **Merge automatically** and **Up to 2 at once**. The next PRD's start card says **"Merges by itself, without waiting for you"**, and **Allow early merges** is off.

**Why we think so**:
- The owner ruled on 2026-10-30 to "remove the remember/reuse feature and its preference storage … and keep early-merge permission scoped to the current PRD" (AUTH-001 in Kiln Development Deployments).
- The two merges differ. An early merge puts one phase on the shared branch in the middle of a build, and may deploy it before anyone has looked. The final merge comes after every phase and audit, and a critical finding holds it back.
- Saved settings exist so that a person doesn't choose the same things on each PRD, and where Kiln waits is one of them.
- **Against:** in the approved design, **Save as my defaults** saved every row, early merges included. The 2026-10-30 ruling could also be read to cover **Merge automatically**, which Kiln got later.

**If they choose otherwise**: Either both can be saved, so a new PRD may merge a phase early without the person choosing it there; or neither can, and **Merge automatically** is chosen on each PRD, as today.

**Confirm or Correct**:
- [ ] Correct — the final merge can be a saved default, early merges can't
- [ ] Wrong — both can be saved
- [ ] Wrong — neither can be saved
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-22; the owner's brief, the approved design, the 2026-10-30 ruling and the criteria on early and automatic merges; not tried: how often each has been turned on.

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said, or is easy to change later. The stakeholder review shows them in an optional closing section.

### DEFAULTS-001. Do saved settings reach only the PRDs that haven't started?

**Assumption**: **Yes: a PRD takes the person's saved settings until it starts, and keeps its own from then on.** A setting the person changed on that PRD stays as they set it. A PRD that was reset counts as not started.

**Why we think so**:
- It is how a PRD's settings work today: Kiln keeps them from the moment it starts (AC-START-06 in Kiln v1).
- A saved change that reached a run under way could add audit loops, or more phases at once, to work nobody is looking at.
- **Against:** saved models do reach a run under way, from the next thing it starts, so the two tabs differ.

**If they choose otherwise**: Saving also changes every run under way that hasn't changed that setting itself, for what hasn't started.

**Confirm or Correct**:
- [ ] Correct — only PRDs that haven't started
- [ ] Wrong — runs under way too, as with models
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the owner's brief, the approved design, how Kiln keeps a PRD's settings and its model choices today; not tried: nothing else found to check.

---

### DEFAULTS-003. Is there a page for saved settings, as Model defaults is for models?

**Assumption**: **No: saved settings are seen and changed from any PRD's Settings tab.**

**Why we think so**:
- The approved design has no such page, and the owner wants few: "a sane structure for reusable UI controls, rather than just have this ridiculous spaghetti mess of a million different HTML pages" (December 2026).
- A new PRD's Settings tab shows the saved settings, with **Save as my defaults** there as soon as one is changed.
- **Against:** with no PRD open there is nowhere to see them, and models do have a page.

**If they choose otherwise**: Model defaults also gets the rows of the Settings tab that can be saved.

**Confirm or Correct**:
- [ ] Correct — from a PRD's Settings tab only
- [ ] Wrong — put them on a page of their own, or on Model defaults
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the owner's brief and the approved design; not tried: nothing else found to check.

---

### REVIEW-001. Does the early review use the final review's page?

**Assumption**: **Yes, without the technical design overview, which isn't written yet.** Its button is **Continue to the technical design**. Once feedback is worked in, Kiln goes on to the design by itself unless the person asked to see the review again, as today.

**Why we think so**:
- The owner wants the same choices wherever a run stands: "It should always be the same, and it should always be in the same spot" (December 2026).
- The approved design doesn't draw the early review. Someone who has used one review page then knows the other.
- **Against:** it puts the settings of a build that isn't planned yet beside a review the person came only to read.

**If they choose otherwise**: The early review keeps today's page, with only the review and the ways to answer it.

**Confirm or Correct**:
- [ ] Correct — one page for both reviews
- [ ] Wrong — keep the early review's page as it is
- [ ] Wrong — different approach: _______________

**Confidence**: 88% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the owner's brief, the approved design and the criteria on both reviews; not tried: nothing else found to check.

---

### MODELS-001. Does Model defaults lose its switch between every PRD and this one?

**Assumption**: **Yes: Model defaults sets the defaults only, and a PRD's own models are set on its Models tab.**

**Why we think so**:
- The Models tab holds everything the page sets for one PRD. Keeping both would leave two places for one choice, which is what the owner asked to end.
- **Against:** the owner said of the page, "I actually don't mind the screen that we have right now. There's a lot to it, but it gives you pretty good flexibility" (December 2026).

**If they choose otherwise**: The switch stays, and a PRD's models can be changed in two places that show the same choices.

**Confirm or Correct**:
- [ ] Correct — the page is for the defaults only
- [ ] Wrong — keep the switch
- [ ] Wrong — different approach: _______________

**Confidence**: 88% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the owner's brief, the approved design and today's Model defaults page; not tried: nothing else found to check.

---

### VIEW-001. What does "without scrolling" mean?

**Assumption**: **A page area 1440 pixels wide and 900 high, with up to two phases in progress.** On screen then are the bar, each card down to the agent's last message, and every limit of the account in use.

**Why we think so**:
- The owner gave the aim and no size: what matters goes "either above the fold or at least towards the top of it" (December 2026).
- The mockups fit it at that size, measured in a browser.
- **Against:** a laptop's browser often leaves less height than that, and three phases at once need scrolling.

**If they choose otherwise**: They name a smaller page area, and a card or the account's limits show less until the person asks for more.

**Confirm or Correct**:
- [ ] Correct — 1440 by 900, up to two phases
- [ ] Wrong — it has to fit in: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the owner's brief, and the mockups measured at 1440 by 900; not tried: the size of the owner's own browser window.

---

### FIGURES-001. Which figures stand in before the phases are planned?

**Assumption**: **The most each number can do. Up to 2 at once: as little as half the time, up to 10% more tokens. Up to 3 at once: as little as a third of the time, up to 15% more.** A line says that the PRD's own figures show once its phases are planned.

**Why we think so**:
- The approved design has these figures. The times are arithmetic: two at once can't take less than half the time.
- The tokens rest on Kiln Parallel Phases' own estimate of up to about 2% for each phase that merges back after another (EST-002). A plan of eleven phases has five of those at 2 at once (**10%**) and seven at 3 (**14%**). Every plan in this repository has had fewer than ten phases, leaving out those an audit added.
- **Against:** most plans save far less. Of 19 plans here with three or more phases, 2 would have saved any time (checked 2026-12-21). A plan of more than eleven phases can also use more tokens than this says.

**If they choose otherwise**: No figures show until the phases are planned, only the line that says so.

**Confirm or Correct**:
- [ ] Correct — the most each number can do, said to be at best
- [ ] Wrong — show no figures until the phases are planned
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the owner's brief, the approved design, Kiln Parallel Phases' estimate and this repository's phase plans; not tried: measuring what merging phases back has cost since Kiln Parallel Phases was built.

---

### SCOPE-001. If the build has to be cut short, what goes first?

**Assumption**: **What the merge page reads from GitHub (AC-MERGE-03), so it is built last.** The settings, and the same choices in the same places, are never what goes.

**Why we think so**:
- The owner calls the settings "some of the most important UI/UX parts of the whole thing" (December 2026).
- It is the only part that needs a new regular reading from outside Kiln, and nothing else rests on it. Without it the card still shows what the agent is doing.
- **Against:** a merge that seems to do nothing is one of the problems the owner named: "Can you tell if this is actually merging or if it is just spinning here?" (December 2026).

**If they choose otherwise**: The part they name goes first, and the order in which the parts are built changes with it.

**Confirm or Correct**:
- [ ] Correct — what the merge page reads from GitHub goes first
- [ ] Wrong — this goes first: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

**Researched**: 2026-12-22; the owner's brief, which leaves this open and proposes the same answer; not tried: nothing else found to check.

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
