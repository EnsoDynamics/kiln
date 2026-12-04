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

## Model Defaults Assumptions

### VIEW-004. Are changes on Model defaults saved as they are made, with no Save button? — ⏳ PENDING (Added 2026-12-04 — new question; 85% confidence)

**Assumption**: Yes: Model defaults has **no Save and no Discard**. A choice is saved when it is made, a cell when **Done** is pressed, and a threshold when you leave its field. The panel at the top says what was saved and where. **Restore Kiln's defaults asks once** before it applies, since it can no longer wait for Save.

**If they choose otherwise**: The page would keep Save and Discard as it has today. Changes would wait for Save, and going back to the PRD with unsaved changes would be refused until you save or discard them.

**Example**: With This PRD only in view you choose One model for everything. Customer returns runs its remaining work on one model from that moment, the panel says "Saved for this PRD only (Customer returns)", and the button back to Customer returns works at once.

**Evidence**: You asked on 2026-12-04: "Do we even need a Save button at this point? Should it just be the thing at the top, and as soon as you make a change, they're basically immediately saved?" and to be "as consistent as possible" with the rest of the app.

Model defaults is the only page in Kiln with a Save button. Keep awake, Resume after a usage limit, the audit loop numbers and a phase's Change all save as they are made. The page saved that way too until 2026-11-26, when Save was added to carry the choice between every PRD and one PRD. The switch at the top now carries that choice.

What is given up: a set of changes can no longer be looked over before any of it reaches a run underway, and Discard no longer undoes a batch. A change is undone by changing it back, by Use my defaults here, or by Restore Kiln's defaults.

**Confirm or Correct**:
- [ ] Correct — saved as they are made, no Save or Discard
- [ ] Wrong — keep Save and Discard
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### MODELS-002. Is the Models card only its two settings and one link, with no Audits line and no Use my defaults here? — ⏳ PENDING (Added 2026-12-04 — new question; 75% confidence)

**Assumption**: Yes: on a run's pages the Models card shows **Using**, **Fallbacks**, a line saying the PRD has its own settings when it has, and the link **Change in Model defaults**. The **Audits line and its Change go**, and so does the **Use my defaults here** button.

Both still have a home. The audits' model for one PRD is changed with **Change** on the Delivery audit or Test audit row in the plan. Use my defaults here stays on Model defaults.

**If they choose otherwise**: The card would keep the Audits line with its Change, and the Use my defaults here button beside the own-settings line, as the Models block has them today.

**Evidence**: You said the page should give "some sort of intuitive, concise summary" of the models it will use, and "a link to go in and change that. That way, you only are changing it from one spot" (2026-12-04). The prototype you approved draws the card with only the two settings and the link.

A summary that kept two controls of its own would bring back the second place to change things. Neither removal takes away something a person can do, and putting either back later is a small change.

**Confirm or Correct**:
- [ ] Correct — two settings and one link, nothing else
- [ ] Wrong — keep the Audits line and its Change
- [ ] Wrong — keep Use my defaults here on the card
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

### VIEW-001. Does Model defaults open on Every PRD on this computer unless the PRD has its own settings? — ⏳ PENDING (Added 2026-12-04 — new question; 70% confidence)

**Assumption**: Yes: opened from a PRD that follows the defaults, the page shows **Every PRD on this computer**. Opened from a PRD with **its own settings**, it shows **This PRD only**.

**If they choose otherwise**: The page would always open on This PRD only, since it is always opened from a PRD. A person changing their defaults would press Every PRD on this computer first.

**Example**: Customer returns follows the defaults, and you want it to run on one model. You press Change in Model defaults, and the page opens on Every PRD on this computer. You press This PRD only, choose One model for everything, and Save.

**Evidence**: This is where the page starts today. You ruled on 2026-11-26 that a save goes to every PRD unless the person chooses one PRD. The switch is at the top and names what is in view before anything is changed, so a wrong start costs one press. A change is saved as it is made (VIEW-004), so a stray press changes whatever is in view: your defaults on one answer, this PRD's settings on the other.

The other answer has a case: this page is now the only place to change how one PRD picks its models, and it is reached from that PRD.

**Confirm or Correct**:
- [ ] Correct — Every PRD on this computer, unless the PRD has its own settings
- [ ] Wrong — always This PRD only
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### VIEW-002. Does saving for every PRD leave a PRD's own settings alone? — ⏳ PENDING (Added 2026-12-04 — new question; 80% confidence)

**Assumption**: Yes: with Every PRD on this computer in view, **Save changes the defaults only**. A PRD with its own settings keeps them, and the page says so. **Restore Kiln's defaults** also restores the defaults only. A PRD goes back to the defaults through **Use my defaults here** and no other way.

**If they choose otherwise**: As today, a save for every PRD made from a PRD with its own settings would also write the changed settings into that PRD's own, and Restore Kiln's defaults would return that PRD to the defaults.

**Example**: Customer returns has its own settings and runs on one model. With Every PRD on this computer in view you change the Standard row's fallback and save. Every other PRD gets the new fallback. Customer returns still runs on one model, and its own copy of the Standard row is unchanged.

**Evidence**: You asked to "go back and forth" between "this is what I want to have for just this PRD" and "this is what I want to have set for every PRD on this computer" (2026-12-04). Two views kept apart only work if a save in one leaves the other alone.

Today's rule writes to both because the page showed one set of settings and could save it to either place. With a view for each, that reason is gone.

**Confirm or Correct**:
- [ ] Correct — a save for every PRD changes the defaults only
- [ ] Wrong — it also updates the PRD the page was opened from
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| THRESH-002 | Every agent's fallback threshold starts at 95% until the person changes it. Kiln never starts an agent lower because its plan is small. | 2026-12-04 | Per the owner (2026-12-04): "They should all default to 95% unless the user changes it". The 95, 95 and 80 in the mockups are an example. In the PRD as AC-THRESH-01. |
| MODELS-001 | A run's pages show how models are picked as a summary with no switch, a running or paused page included. The choice is changed only on Model defaults. | 2026-12-04 | Corrected by the owner (2026-12-04); the proposal kept both options on a running page. "It'll tell you, in some sort of intuitive, concise summary, what models it's going to use ... Then it gives you a link to go in and change that. That way, you only are changing it from one spot." In the PRD as AC-MODELS-01 and AC-MODELS-02. |
| VIEW-003 | Unsaved changes carry over when the view is switched | Written up 2026-12-04 | No longer a question: changes are saved as they are made (VIEW-004), so there are none to carry over. In the PRD as AC-VIEW-03. |
