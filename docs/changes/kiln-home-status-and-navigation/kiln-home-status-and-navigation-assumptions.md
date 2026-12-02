# Kiln Home Status and Navigation - Assumptions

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

**Last Updated**: 2026-12-02
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with the home screen's status and navigation changes. We're not waiting for answers. We're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

**Requirements** are in the [PRD](kiln-home-status-and-navigation-prd.md).

---

## Billing Card Assumptions

### BILL-001. Should the warning before separate charges, and its tick, move into the card of the account that would be charged?

**Assumption**: Yes. With the spending card gone, **the account card of whoever would be charged** carries the warning and the tick, and only when the run can use a route billed separately from a subscription. **Cursor CLI gets an account card** like Claude Code's and Codex's. Which model each activity uses, and its fallbacks, stay on that activity's row in the plan.

**If they choose otherwise**: Keeping a single spending section would leave one short block under the account cards, shown only when a separately billed route exists. Dropping the warning from the run's pages altogether would mean a run could reach a separately billed route with no notice before Start, which the billing rules don't allow.

**Example**: A run whose Audits row falls back to an Anthropic API key. Today the spending card lists every stage for every agent, then the API charge. After this change the **Anthropic API** card says charges are separate from the subscription, that Anthropic bills them, names Audits, and holds "Allow separate charges for this run." A run with every stage on a subscription shows no such wording anywhere.

**Evidence**: The product owner, 2026-12-02, of the spending card: "I don't really even understand what the heck it is", and "doesn't this section that's directly above it address it?" The owner asked for the card to go and invited a better idea for what only it carries. This placement was proposed in reply and **has not been confirmed**. The earlier ruling that a separately billed route is warned about before its first use still stands, so the warning has to appear somewhere.

**Confirm or Correct**:
- [ ] Correct — warning and tick in the paying account's card, and a Cursor CLI account card
- [ ] Wrong — keep one short spending section, shown only when a separately billed route exists
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. A stakeholder can still correct any of them.

### TRACK-001. Are the five steps named Source, PRD, Design, Plan and Build, with the reviews counted inside PRD and Plan?

**Assumption**: Yes. Every line shows **Source, PRD, Design, Plan, Build**, and a line is on the first step that isn't finished:

| Step | What it covers |
|---|---|
| Source | Bringing the source material in |
| PRD | The PRD draft, its refinement and the early review |
| Design | The technical design, its review and its refinement |
| Plan | The phase plan and the final review |
| Build | The phases and both audits, until the work is merged |

**If they choose otherwise**: Other names or a different number of steps change the labels on every line. Giving each review a step of its own would make seven steps and a narrower track.

**Evidence**: The owner clicked through a prototype with these five names and said "it works reasonably well". The notes with the prototype list the names, and which stages each covers, as not final.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — use these steps: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

### LIST-001. Should PRDs that have no phase plan and no sign of work keep their own closed list at the end?

**Assumption**: Yes. They stay in **the closed list the home screen has today**, at the end with Finished and Set aside. Kiln can't tell from the files whether such a PRD was built by hand or left unfinished, so it is neither Idle nor Finished.

**If they choose otherwise**: Listed under Idle, each would show in the open list until the person set it aside. Kiln's own repository would open on **nine Idle lines that need nothing**.

**Example**: `docs/changes/kiln-needs-you-handoff/` in Kiln's repository has a PRD and a technical design, no phase documents, and was built. It is one of the nine.

**Evidence**: The owner asked for two folded groups, Finished and Set aside, and did not mention this third one, which already exists. The owner's complaint was a list holding "a bunch of stuff in it that is outdated", which argues against moving nine more lines into it.

**Confirm or Correct**:
- [ ] Correct — keep the closed list as it is
- [ ] Wrong — list them under Idle, where each can be set aside
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

### LIST-002. Is a finished build that only waits to be merged listed under Idle, not Needs you?

**Assumption**: Yes: **Idle**. Its line says the build is done and that its branch or pull request is not merged yet, and it can be set aside. It moves to Finished by itself once merged.

**If they choose otherwise**: Under Needs you, every pull request left open for someone else's review would sit at the top of the page, in the group meant for work that is stalled until the person acts, and could not be set aside.

**Evidence**: The owner kept Needs you first because "a run waiting on the person is stalled until they act". A finished build is not stalled, and a pull request often waits on other people. The prototype drew no line for this case.

**Confirm or Correct**:
- [ ] Correct — Idle
- [ ] Wrong — Needs you
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### SET-001. Is Set aside offered on Idle lines only, and not on source material?

**Assumption**: Yes. **Only Idle lines** have Set aside. Source material under Ready to start or Not ready yet stays listed until a PRD is written from it or it is removed from the repository.

**If they choose otherwise**: Each Ready to start and Not ready yet line would gain a Set aside button, and the Set aside group would hold source material as well as PRDs.

**Evidence**: The prototype the owner approved offers Set aside on Idle lines only. The owner's words, "a line that is not running", could also cover source material nobody means to build.

**Confirm or Correct**:
- [ ] Correct — Idle lines only
- [ ] Wrong — source material can be set aside too
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### NAV-001. Does a run started in its own terminal show All work only while a home screen that lists it is running?

**Assumption**: Yes. While such a home screen runs, the run's pages show **All work**, the header counts and the header's Exit Kiln. With no home screen running, the run's pages look as they do today, with none of the three.

**If they choose otherwise**: Always showing All work would need the run's page to open a home screen for its folder when none is running.

**Evidence**: The owner: "wherever you're at, navigate back to this main screen", and of the two ways to start, "both are fine". Neither says what a run page shows when no home screen exists to go back to.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — always show All work, and open a home screen when none is running
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### EXIT-001. On a run the home screen started, does the header's Exit Kiln replace the one on the finished page?

**Assumption**: Yes. Such a run's finished page **no longer has an Exit Kiln of its own**. The header's Exit Kiln, which stops the home screen and every run it started, is the only one. A run started in its own terminal keeps the finished page's Exit Kiln.

**If they choose otherwise**: Keeping both would put two buttons named Exit Kiln on one page: the header's, stopping everything the home screen started, and the page's, stopping that one run.

**Evidence**: The owner asked for Exit Kiln as "the same button in the header of every page", and described the result as "still just one web app". Two buttons with one name and two effects works against both.

**Confirm or Correct**:
- [ ] Correct — the header's Exit Kiln is the only one
- [ ] Wrong — keep the finished page's Exit Kiln as well
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### SCOPE-001. Are terminal commands for Set aside, Fetch and exiting after the current step left out?

**Assumption**: Yes. These three are **browser controls only** in this change. Ctrl+C in the home screen's terminal still stops it and the runs it started, as it does today.

**If they choose otherwise**: Each would get a command, listed with the other controls, so a bot could set work aside, fetch, or exit Kiln after the current step.

**Evidence**: Earlier changes gave every new control on a run's page a command. The home screen's own controls have never had commands, and the owner did not ask for any here.

**Confirm or Correct**:
- [ ] Correct — browser only for now
- [ ] Wrong — add commands for: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
