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

**Technical details** will be documented in the technical design, which is not written yet.

---

## Stopped Audit Page Assumptions

### RERUN-001. Is Run the audit again offered only when the earlier conversation can't be reopened, with Resume leading the page when it can?

**Assumption**: **Yes: the page leads with Resume when the audit's conversation can be reopened, and with Run the audit again only when it can't** or when no conversation ever began. The page never shows both, so it always has **one main button**.

**Why we think so**:
- The owner approved the design on 2026-12-19 with this default in front of them, and did not rule on it separately.
- A stopped phase already works this way. The rule for phases was written up on 2026-11-11 from the concept the owner worked through that day: a new session is offered only when the conversation can't be reopened, and each stop page keeps one way forward.
- **Against:** the owner's words were general: "There should definitely be an ability for this to run it again and get itself back on track." An audit whose session ran for a while can usually be reopened, so under this answer the commonest stopped audit shows Resume and no Run the audit again.

**If they choose otherwise**: every stopped audit's page offers Run the audit again. Where the conversation can also be reopened, the page shows both cards, Resume first, and one of the two buttons is drawn as the lesser.

**Confirm or Correct**:
- [ ] Correct — Resume when the conversation can be reopened, Run the audit again only when it can't
- [ ] Wrong — offer Run the audit again on every stopped audit's page, beside Resume
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

## Scope Assumptions

### SCOPE-001. Do the quiet retries and the two safety rules cover every session Kiln starts, while the new page covers only the delivery audit and the test audit?

**Assumption**: **Yes: three things apply to every session Kiln starts, and the new page applies to the two audits only.**

| Applies to | What |
|---|---|
| **Every session**: a phase, a requirements stage, the preflight, an audit, a batch of test fixes, the final delivery, a merge, a push of the plan | Kiln starting it again by itself when it never got its work; never showing an ended session as running; never letting a failed launch lock the page |
| **The delivery audit and the test audit only** | The page that leads with **Run the audit again** |

A stopped batch of test fixes, preflight, final delivery, requirements stage, merge or push keeps the page it has today.

**Why we think so**:
- The owner approved the design on 2026-12-19 with this default in front of them, and did not rule on it separately.
- The failure on 2026-12-18 was in how Kiln launches any session, so the three protections belong everywhere. A fix only for audits would leave the same 22-hour dead end for a phase or the final delivery.
- The owner asked for the run-again button about an audit, and the approved prototype draws only an audit's page. A phase Kiln couldn't launch already has its own page with **Start Phase N again**.
- **One existing rule bends:** Kiln never starts a fresh merge or push session after one has stopped. Under this answer, a merge or push session that ended before it was handed anything is started again, since nothing had begun. One that began is still never replaced.

**If they choose otherwise**: either the retries and safety rules are limited to audits, and other steps keep today's behavior when a launch fails; or more steps get a page that leads with running them again, each needing its own design.

**Confirm or Correct**:
- [ ] Correct — the protections for every session, the new page for the two audits
- [ ] Wrong — limit everything to audits
- [ ] Wrong — give these other steps the run-again page too: _______________
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### RETRY-001. Does Kiln make three launches in all before it stops, without showing a count while it tries?

**Assumption**: **Yes: up to three launches in all, the first and two more, then the stop.** No count shows while Kiln is trying. The stop page says how many launches ended before they began.

**Why we think so**:
- The owner approved the design on 2026-12-19 with this default in front of them, and did not rule on it separately.
- On a first draft that listed each try, the owner asked: "Does the user even really need to have that visibility into that?"
- Too few tries and a busy computer still stops the run. Too many and a real problem takes a long time to surface.

**If they choose otherwise**: Kiln makes a different number of launches before it stops, or the run page shows which try it is on.

**Confirm or Correct**:
- [ ] Correct — three launches in all, no count shown while trying
- [ ] Wrong — a different number: _______________
- [ ] Wrong — show the count while Kiln is trying

**Confidence**: 80% | **Impact**: 🟢 LOW

---

### MODEL-001. Does a change of agent or model on the run-again card apply to this audit only?

**Assumption**: **Yes: this audit only.** The agent, model and effort picked on the card are what the new session runs on, and any later session of the same audit. The PRD's **Audits** choice stays as it is, so audits that haven't started still run on it.

**Example**: a delivery audit that started on Claude Code is stopped, and the person picks Codex on the card. This delivery audit carries on with Codex. The test audit that follows still runs on Claude Code unless the person changes the Audits choice in the run's settings.

**Why we think so**:
- The approved design shows "It will run on" with **Change** on the card and says nothing about other audits.
- Today an audit that has started keeps what it started on, and the Audits choice can only be changed for audits that haven't started. Changing one stopped audit is the smallest step away from that.
- **Against:** someone who changes the agent because the first one keeps failing may expect the rest of the run to follow.

**If they choose otherwise**: a pick on the card also becomes the PRD's Audits choice, so every audit, preflight and final delivery that hasn't started runs on it too.

**Confirm or Correct**:
- [ ] Correct — this audit only
- [ ] Wrong — make it the Audits choice for the rest of the run too
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### UI-001. Does the run-again card say why the earlier conversation can't be reopened, as a stopped phase's card does?

**Assumption**: **Yes: when the audit had a conversation that can't be reopened, the card says why under its button**, in the words a stopped phase's card already uses, for example "Claude Code has no saved conversation for this session." **Check again** checks the conversation again, and the page offers Resume if it can now be reopened.

**Depends on**: RERUN-001

**Why we think so**:
- With RERUN-001, the page shows Resume or Run the audit again depending on a check the person can't see. Without the reason, someone who expected Resume has no way to tell why it is missing.
- A stopped phase's page already does this. The reading recorded with the approved design was that an audit's page should match a phase's page for the same situation, so a person learns one pattern. The owner has not confirmed that reading.
- **Against:** the approved prototype doesn't draw this line.

**If they choose otherwise**: the card shows no reason, and the page looks as the approved prototype drew it.

**Confirm or Correct**:
- [ ] Correct — say why, as a stopped phase's card does
- [ ] Wrong — leave the reason off the card
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
