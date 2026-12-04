# Kiln Accounts and Usage - Assumptions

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

**Last Updated**: 2026-12-04
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Accounts and Usage. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** will be documented in the technical design, which is not written yet.

---

## Scope Assumptions

### SCOPE-001. Do the accounts show on a run's pages and Model defaults only, and not on the home screen? — ⏳ PENDING (Added 2026-12-04 — new question; 85% confidence)

**Assumption**: Yes: the Accounts card is on **a run's pages and on Model defaults**. The **home screen shows no accounts or usage**.

**If they choose otherwise**: The home screen would also carry the Accounts card, or a one-line form of it, so usage is in view before a run is opened.

**Evidence**: You asked for usage where a run is watched and where a fallback is chosen: "I would like to be able to see the usage of all of them, not necessarily just the actively running one", and, of choosing a fallback, "I definitely want to know, before I even make that change, how much I have left on it". Neither is the home screen.

Kiln Home Status and Navigation, which redesigned the home screen two days earlier, keeps it to what is needed to decide whether to open a run, and lists a run's output, sessions and cost as staying on the run's own pages. You left this open when you approved the prototype on 2026-12-04, with this answer proposed.

**Confirm or Correct**:
- [ ] Correct — a run's pages and Model defaults only
- [ ] Wrong — the home screen shows the accounts too
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

## Accounts Card Assumptions

### ROLE-001. When different kinds of work put different agents first, does an account's tag show its place for the work running now? — ⏳ PENDING (Added 2026-12-04 — new question; 70% confidence)

**Assumption**: Yes: the tag is the account's place for **the activity running now**, or the **next one to start** when none is running. An account that activity can't use, but **a later activity can**, is tagged **Used later** and shown in full. Only an account **no remaining activity** can use is tagged Not used by this run and folded to one line.

**If they choose otherwise**: The tag would name every place the account holds across the run, as in "First choice for Demanding · Fallback 1 for Standard", and would not change as the run moves from one activity to the next.

**Example**: Demanding phases run on Claude Code first, with Codex as Fallback 1. Mechanical phases run on Codex first, with Cursor CLI as Fallback 1. While a Demanding phase runs, Claude Code is tagged In use now, Codex Fallback 1 and Cursor CLI Used later. When a Mechanical phase is next, Codex is tagged First choice and Cursor CLI Fallback 1.

**Evidence**: The prototype you approved shows one tag for each account, and every row in it puts the same agent first, so this case isn't drawn. You said "the actively running one is obviously the most important", which is the reading taken here. **Used later** is our addition: without it, an account a later phase depends on would read "Not used by this run", which is untrue. You left this open on 2026-12-04, with the first sentence above proposed.

**Confirm or Correct**:
- [ ] Correct — the place for the activity running now or next, with Used later for an account only a later activity uses
- [ ] Wrong — name every place the account holds in the run
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

## Threshold Assumptions

### THRESH-001. Does a fallback threshold belong to the agent, and stay when a different account signs in to it? — ⏳ PENDING (Added 2026-12-04 — new question; 75% confidence)

**Assumption**: Yes: there is **one threshold for each agent** (Claude Code, Codex, Cursor CLI). It **stays until you change it**, including when you sign in to that agent with a different account or the account's plan changes.

**If they choose otherwise**: Kiln would keep a threshold for each signed-in account. Signing in to a different account would start that account at 95%, and signing back in would bring the earlier account's threshold back.

**Example**: Cursor CLI is set to 80% while signed in to a small plan. You sign in to Cursor CLI with an account on a larger plan. The threshold is still 80%, and Model defaults shows it beside the new plan's name so the mismatch is visible.

**Evidence**: You described the threshold by agent: "what the actual fallback percentage is, I think, needs to be on each one", and gave the plans as the reason, "On smaller plans, I probably need to have it cut off at more like 80% or something rather than 95%". The reason is about the plan, which belongs to the account, so the other answer is a fair reading too.

By agent is simpler and never changes a setting behind your back. Kiln already uses whichever account is signed in when it resumes, without asking. Model defaults shows each threshold beside the plan and the reading, so a threshold that no longer fits is in view where it is changed. You left this open on 2026-12-04, with this answer proposed.

**Confirm or Correct**:
- [ ] Correct — one threshold for each agent, kept until changed
- [ ] Wrong — one threshold for each signed-in account
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

## Naming Assumptions

### NAME-001. Is "Model for each kind of work" the name for that choice on every page, with the command option keeping its present name? — ⏳ PENDING (Added 2026-12-04 — new question; 80% confidence)

**Assumption**: Yes: **"Recommended model for each phase" becomes "Model for each kind of work"** everywhere Kiln names it: Model defaults, the Models card and block, what the commands print, their help, and the guide. The command option that selects it, **`--recommended`, keeps working as it is**, and no option with a new name is added.

**If they choose otherwise**: A different name would replace it in the same places. If the command option should follow the name, a new option would be added and `--recommended` kept as a second spelling of it.

**Evidence**: You said: "The recommended part is for the phases. Those have recommendations on demanding, standard, or mechanical. The rest of it's not really recommendations." The prototype you approved uses "Model for each kind of work" on Model defaults and on the Models card.

What is not confirmed is the name itself for every page, and the command option. Scripts and bots already call `--recommended`, and Kiln's releases keep an old command working or refuse it with a message, so keeping it is the smaller change. You left this open on 2026-12-04, with this answer proposed.

**Confirm or Correct**:
- [ ] Correct — the new name everywhere, and `--recommended` unchanged
- [ ] Wrong — the new name everywhere, and add a command option that matches it
- [ ] Wrong — a different name: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

## Models Card Assumptions

### MODELS-001. Does a running or paused page keep its switch between the two ways of picking models? — ⏳ PENDING (Added 2026-12-04 — new question; 80% confidence)

**Assumption**: Yes: while Kiln works or is paused, **Settings for this PRD keeps both options**, Model for each kind of work and One model for this PRD, as it does today. The first takes the new name, and the line under it names each account's threshold. The **card with two labelled settings and no controls** is for the pages that only show the choice today: Needs you, a wait, a phase handed back and the setup panel for a missing folder.

**If they choose otherwise**: A running or paused page would show the card with two labelled settings in place of the two options. Switching a PRD to one model part-way through a run would then be done from Model defaults, saved for this PRD only, or from a terminal.

**Evidence**: The prototype's running page shows the card without controls, so taken literally it removes the switch. Nothing you said asked for that. You asked to "improve the UI/UX around this part", and said of the whole change "Most of this is just UI/UX treatment. It's not really much new functionality". Kiln Model Modes put the switch on the running page so that one model for a PRD is one step and not a visit to another page (its AC-PRD-01).

You left this open on 2026-12-04, with this answer proposed. The mockups draw the running page with both options.

**Confirm or Correct**:
- [ ] Correct — a running or paused page keeps both options
- [ ] Wrong — it shows the two labelled settings with no controls, as the prototype drew it
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### THRESH-002. Does every agent's threshold start at 95%? — ⏳ PENDING (Added 2026-12-04 — new question; 75% confidence)

**Assumption**: Yes: **each agent's threshold is 95%** until you change it. A threshold you saved before this change becomes every agent's threshold. Kiln never picks a lower number for an account because its plan is small.

**Depends on**: THRESH-001

**If they choose otherwise**: Kiln would start an agent lower when its account is on a small plan, such as 80% for a plan Kiln recognizes as the provider's smallest.

**Evidence**: 95% is the one threshold Kiln ships today. Your 95, 95 and 80 were an example of what you would set: "On smaller plans, I probably need to have it cut off at more like 80% or something rather than 95%." Kiln reads a plan's name, not its size, and which plan counts as small changes as providers change their plans. A number Kiln guessed would also be a setting you never chose.

**Confirm or Correct**:
- [ ] Correct — every agent starts at 95%
- [ ] Wrong — start lower on small plans: _______________
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

### MODELS-002. Does the Models card keep its Audits line under the two labelled settings? — ⏳ PENDING (Added 2026-12-04 — new question; 70% confidence)

**Assumption**: Yes: the card shows **Using**, **Fallbacks**, and then the **Audits line as it is today**, with its Change where the page offers one.

**If they choose otherwise**: The card would show only Using and Fallbacks. The audits' model for a PRD would be changed from the Delivery audit or Test audit row in the plan, which already offers the same Change.

**Evidence**: The prototype's card shows only the two settings. The notes with it say its settings card was shortened and that the cards it shortens or leaves out don't change, and nothing you said asked for the Audits line to go. Keeping it removes nothing a person can do today. Dropping it later is a small change.

**Confirm or Correct**:
- [ ] Correct — keep the Audits line
- [ ] Wrong — only Using and Fallbacks, as the prototype drew it
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
