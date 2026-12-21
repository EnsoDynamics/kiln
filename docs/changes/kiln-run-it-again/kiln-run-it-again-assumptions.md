# Kiln Run It Again - Assumptions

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

**Last Updated**: 2026-12-21
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Run It Again](kiln-run-it-again-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** are documented in the [Technical Design](kiln-run-it-again-technical-design.md).

---

## Scope Assumptions

### SCOPE-001. Does the new run-again page cover only the delivery audit and the test audit, while quiet retries cover every session Kiln starts?

**Assumption**: **Yes: the new run-again page covers only the delivery audit and the test audit, while quiet retries cover every session Kiln starts.**

| Applies to | What |
|---|---|
| **Every session**: a phase, a requirements stage, the preflight, an audit, a batch of test fixes, the final delivery, a merge, a push of the plan | Kiln starting it again by itself when a launch ended before a conversation began |
| **The delivery audit and the test audit only** | The page that leads with **Run the audit again** |

A stopped batch of test fixes, preflight, final delivery, requirements stage, merge or push keeps the page it has today.

**Why we think so**:
- The owner approved the design on 2026-12-19 with this scope in front of them without ruling on it separately, and hoped the change could stay bounded.
- **Why quiet retries cover every session:** every session Kiln starts shares the same launch path, and retrying a launch that never began loses no work—even for a merge or push of the plan, where Kiln's existing rule against fresh sessions applies only after a session has begun.
- **What stays out of the new page:** five of the excluded steps already have a start-again button (phases, requirements stages, preflight) or forbid fresh sessions once started (merge, push). Only **two** excluded steps still lack a Kiln run-again button when a conversation never began or can't be reopened: **test-fix batches ("Fixing tests")**, which share the same stopped-audit page today, and **final delivery**.

**If they choose otherwise**: more steps—most likely test-fix batches ("Fixing tests") or final delivery—also get a page that leads with running them again; or quiet retries are limited to audits, leaving other steps to stop on the first failed launch.

**Confirm or Correct**:
- [ ] Correct — quiet retries for every session, the new run-again page for the delivery audit and the test audit only
- [ ] Wrong — give these other steps the run-again page too (e.g., test-fix batches, final delivery): _______________
- [ ] Wrong — limit quiet retries to audits only
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-21; 2026-12-19 brief and prototype, prior PRDs and assumptions, all Kiln session launchers and stop screens in code

---

### UI-003. What should the card say when a command doesn't identify who sent it? — ⏳ PENDING (Added 2026-12-21 — new question; 80% confidence)

**Assumption**: **Say “command line, caller unknown”** when the sender hasn't said whether they're a person or a bot. Let either identify themselves with the command. Keep accepting existing commands. For an older instruction with no record of how it arrived, say “caller unknown”.

**Example**: If a bot identifies itself when changing the Audits model, the card says a bot gave the instruction. The same command without that information leaves the caller unknown.

**Why we think so**:
- AC-HOLD-03 asks for a person, a bot or Kiln. Today's command records cannot distinguish a person typing a command from a bot sending the same command. Calling every command a bot's could send someone looking for a bot that never acted.
- Requiring an answer from every sender would break existing scripts. The sender's description affects only the label and grants no permission.

**If they choose otherwise**: Kiln could refuse new changing commands until the sender identifies themselves. Older saved instructions would still have gaps.

**Confirm or Correct**:
- [ ] Correct — keep accepting commands and say when the caller is unknown
- [ ] Wrong — require a person or bot to be named on every new changing command
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### MODEL-001. Does a change of agent or model on the run-again card apply to this audit only?

**Assumption**: **Yes: this audit only.** The agent, model and effort picked on the card are what the new session runs on, and any later session of the same audit. The PRD's **Audits** setting and later unstarted audits stay as they are.

**Example**: a delivery audit that started on Claude Code is stopped, and the person picks Codex on the card. This delivery audit carries on with Codex. The test audit that follows still runs on Claude Code unless the person changes it on **Model defaults** (via **Change models** on the run page) or with **Change** on that audit's row in the plan.

**Why we think so**:
- The approved 2026-12-19 design puts "It will run on" and **Change** inside the card for running *this* audit again (both when it ran partway and when it never began) with no mention of changing later audits.
- Matches the owner's earlier preferences to keep PRD-wide model settings changed in one place (2026-12-04) and avoid silent permanent changes from a single-session adjustment (2026-11-26). Updating the PRD's **Audits** setting from this card would silently mark the later test audit and future audit loops as "Changed by you," detaching them from Model defaults (even overriding "One model for everything"); anyone who wants to change later audits can still do so on **Model defaults** (via **Change models** on the run page) or with **Change** on an audit's row in the plan.
- **Against:** someone switching agents because of an ongoing outage may want the rest of the run's audits to switch too.

**If they choose otherwise**: a pick on the card also becomes the PRD's Audits setting, so every audit that hasn't started (the delivery audit, the test audit and later audit loops) runs on it too; preflight and final delivery keep their own settings.

**Confirm or Correct**:
- [ ] Correct — this audit only
- [ ] Wrong — make it the Audits choice for the rest of the run too
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

**Researched**: 2026-12-21; 2026-12-19 brief and prototype, prior PRDs and assumptions on model choices and accounts, Kiln model-choice and stop-screen code

---

### UI-001. Does the run-again card say why the earlier conversation can't be reopened, as a stopped phase's card does?

**Assumption**: **Yes: when the audit had a conversation that can't be reopened, the card says why under its button**, showing the quiet reason text from a stopped phase's card (for example, "Claude Code has no saved conversation for this session," and the copyable fix command when a folder or file permission blocked reopening), without duplicating the side column's **Check again** button. The side column's **Check again** rechecks whether the conversation can now be reopened so **Resume** returns once fixed. Never shown when no conversation began.

**Why we think so**:
- The page leads with **Resume** whenever the conversation can be reopened, which the stakeholder review confirmed on 2026-12-21. So silently dropping **Resume** after a long audit with no reason repeats the 2026-11-11 pain point that led to showing the reopen reason (and permission fix command) on stopped phases—where an intact conversation was blocked by a fixable folder permission.
- **Against:** the approved 2026-12-19 prototype omits this block on the partway-exited card, and in the same session the owner pushed back on extra UI clutter ("I don't want it to just be some additional button").

**If they choose otherwise**: the card shows no reason, and the page looks as the approved prototype drew it.

**Confirm or Correct**:
- [ ] Correct — say why, as a stopped phase's card does
- [ ] Wrong — leave the reason off the card
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

**Researched**: 2026-12-21; 2026-12-19 brief and prototype, Kiln Run Restart PRD/assumptions/mockups, Kiln carry-on card and reopen-check code, git history

---

### UI-002. Does the held-instruction card say what its button does above the button, with the button reading Stop waiting and check the run? — ⏳ PENDING (Added 2026-12-21 — new question; 80% confidence)

**Assumption**: **Yes: the card says what pressing its button does, above the button and in ordinary type, and the button reads Stop waiting and check the run** in place of **Clear it**. The explanation says Kiln records the instruction as **not finished**, reads the run again, shows where the run stands, **starts no session** and doesn't carry the instruction out again by itself. What the button does is unchanged.

**Example**: under "Kiln can't tell whether 'Change the Audits model' finished", the card reads "If you stop waiting: Kiln records this instruction as not finished, reads the run again from its documents, git and processes, and shows you where the run stands, so you can see whether the Audits model changed. No session starts, and Kiln doesn't make the change again by itself." Then the button, **Stop waiting and check the run**.

**Why we think so**:
- Per the stakeholder review returned 2026-12-21, on this card: "It's not super intuitive and clear to me what the 'Clear it' button is going to do. Can we make that more intuitive?"
- **How we read it:** "Clear" names no effect. It could mean dismiss the card, cancel the instruction or undo it, and the only explanation sat in **small print under the button**, after the point of deciding.
- Kiln's other buttons already name what they do: **Check again**, **Mark delivery audit complete**, **Run the delivery audit again**, **Start anyway**.
- **Against:** the reviewer named no wording, the new label is longer, and "stop waiting" could suggest something is still running, though the card says nothing is.

**If they choose otherwise**: the button carries the wording they give, or the explanation sits elsewhere on the card. What the button does stays as it is.

**Confirm or Correct**:
- [ ] Correct — say what the button does above it, and label it Stop waiting and check the run
- [ ] Wrong — use this wording instead: _______________
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

**Researched**: 2026-12-21; the reviewer's 2026-12-21 comment, the PRD's held-instruction criteria, the button labels in Kiln's browser view, how Kiln's control code words an instruction it can't settle

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| RERUN-001 | The stopped audit's page leads with Resume when the audit's conversation can be reopened, and offers Run the audit again only when it can't or when no conversation began; it never shows both | 2026-12-21 | Confirmed as proposed in the stakeholder review (version 5c93d1b04788): PRD `AC-PAGE-02`, Out of Scope |
| RETRY-001 | Kiln makes up to three launches in all (first launch and two retries) before stopping when launches end before they begin | Written up 2026-12-21 | The team's call, one sensible answer (two stops on a single brief spike; four or more risks 6–10 minutes of silent waiting on slower agents; approved 2026-12-19 design showed three): PRD `AC-RETRY-01`, `AC-RETRY-03` |
| RETRY-001 (part) | No retry count is shown while Kiln is trying | Answered 2026-12-21 | PRD `AC-RETRY-02`, Out of Scope; owner's 2026-12-19 review feedback: "Does the user even really need to have that visibility into that?" |
| SCOPE-001 (part) | Never showing an ended session as running and never letting a failed launch lock the page apply to every session Kiln starts | Written up 2026-12-21 | The team's call, one sensible answer (no stakeholder would keep stuck spinners or locked pages on other steps): PRD `AC-LIVE-01`, `AC-LIVE-02`, `AC-HOLD-01`–`AC-HOLD-04` |
