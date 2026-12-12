# Kiln Home Unrecognized Source Folders - Assumptions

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

**Last Updated**: 2026-12-11
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Home Unrecognized Source Folders. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

---

## Which Folders Are Listed

### SCOPE-001. Is every such folder listed however old it is, with Set aside the way to clear one for good?

**Assumption**: **Yes.** There is **no time window**: a folder last changed years ago is listed like one written today. **Set aside** hides a line for good on this machine, as it does for any Not ready yet line.

You asked whether older folders would always show. On 2026-12-11, every repository on this machine with a `source-material/` folder held **19 folders** with no brief, intake record or `received/` folder, in **four repositories**. **17 are feedback** by the PRD's rule (12 by name, 5 named by a document under `docs/`) and stay off. **Two would be listed**, both in one repository, and **neither is new work**:

- a prototype handoff whose PRD was written under another name;
- a bug report's findings, written up as one file.

Their names are withheld here because the repository holding them is private. Each would be **set aside once**. A time window would hide them for a while, but would also hide a real folder that sat unnoticed longer than the window, which is the case this change exists for.

**If they choose otherwise**: Kiln lists only folders changed within a set time, such as the last 90 days, and older ones stay off the home screen with nothing saying they exist.

**Confirm or Correct**:
- [ ] Correct — no time window; Set aside clears a folder
- [ ] Wrong — only folders changed in the last ___ days
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-11; every branch of every repository on this machine with a `source-material/` folder; the brief; HOME-004 in Kiln Requirements Stages, whose 2026-11 count of such folders this supersedes.

---

### UI-002. Where the prototype differs from today's home screen in ways the brief doesn't ask for, does today's screen win?

**Assumption**: **Yes**, in the two places they differ:

- The line's summary has **More**, which shows the branch, the folder and when it last changed, as every line outside Finished does. The prototype instead puts "changed today" beside the summary and has no More.
- Step 1 has the note saying what to type for Codex in place of `claude`, as the **Bring in something new** panel's step 1 does. The prototype leaves it out.

The brief asks for the line's summary as drawn, and the summary's words stay as drawn. **More** is kept because it holds the line's **Branch**, with its **Not committed** or **On origin only** mark, which shows nowhere else: without it a user can't see that the folder isn't on the shared branch yet. The brief lists what makes this line different on purpose (the amber button, the Needs you sentence, no track), and neither More nor the Codex note is on that list.

**If they choose otherwise**: this line alone shows when it last changed beside its summary and has no More, so its branch and its marks don't show, and step 1 has no Codex note.

**Confirm or Correct**:
- [ ] Correct — keep today's More and Codex note
- [ ] Wrong — build the prototype exactly
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

**Researched**: 2026-12-11; the brief, the prototype and its design canvas notes, the home screen's code, the Kiln Home Next Step PRD (AC-LINE-01, AC-LINE-02).

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or is easy to change later. A stakeholder can still correct any of them.

### UI-001. Does the line for a folder Kiln can't start from also carry "Why is this here?"?

**Assumption**: **No.** Its only main button is **See what to fix**, beside **Set aside**. The sibling change, Kiln Home Why Is This Here, gives every other Not ready yet line a **Why is this here?** button; this line is the one exception.

**See what to fix** already answers why the line is there: its panel's first part is **Why it isn't ready**, with the folder's files. A second button opening a second panel that also explains the line would put two "why" panels on one line, and the brief calls for this line's **only** button to be the amber one. The other use of **Why is this here?**, a user who thinks Kiln has it wrong (say, the folder is really feedback), is covered by **Set aside**, and by the `requirements-intake` session itself, which stops when the folder turns out not to be new work.

**If they choose otherwise**: the line shows **Why is this here?** first among its buttons, as other Not ready yet lines will, and its panel adds a Not ready yet row for these folders. The line then has two buttons that open panels under it.

**Confirm or Correct**:
- [ ] Correct — See what to fix only
- [ ] Wrong — carry Why is this here? as well
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

**Researched**: 2026-12-11; the brief and prototype for this change, the Why Is This Here PRD and its prototype (AC-WHY-01, AC-WHY-04), the requirements-intake skill's handling of such folders.

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
