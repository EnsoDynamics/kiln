# Kiln Preflight and Pull Request Models - Assumptions

<!-- ⚠️ EDITING THIS FILE? LOAD THE RIGHT SKILL FIRST ⚠️
     Recording a stakeholder's answer to an assumption below, however it
     arrives (a reply, an email, a decision given in chat):
     `assumptions-document-feedback`.
     Any other edit (a new entry, a rewrite, the header):
     `assumptions-document-writing`, which owns this document's format.

     Superseded entry text comes OUT — version control holds it, and each entry
     records its ruling date as the handle. Do not layer history under a live
     entry, do not start a history file, and keep ONE Last Updated line.

     ⚠️ ASSUMPTION IDs ARE PERMANENT - DO NOT RENUMBER ⚠️
     Stakeholders reference these IDs in email feedback.
     Gaps in numbering are expected when assumptions are validated and moved.
     NEVER close gaps. -->

**Last Updated**: 2026-12-02
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Preflight and Pull Request Models. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** are documented in the [Technical Design](kiln-preflight-and-pull-request-models-technical-design.md).

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or is easy to change later.

### PULL-001. Is the Pull request row's fallback Codex · GPT Sol · high? — ⏳ PENDING (Added 2026-12-02 — new question; 90% confidence)

**Assumption**: Yes. The **Pull request** row ships with **Claude Code · Opus · high** as its first choice and **Codex · GPT Sol · high** as its fallback, the same effort on both sides (AC-SPLIT-01).

**If they choose otherwise**: The fallback would be GPT Sol at another effort: medium, as the Preflight row has, or extra high, as the Audits row has.

**Evidence**: On 2026-12-02 you asked for "Opus 5.5 high effort, at least right now, on the pull request", and for the preflight "Opus medium and GPT Sol… medium for that". You named no fallback for the pull request. Every other row pairs its first choice with GPT Sol at the same effort or one step up, and Opus high with GPT Sol high matches the reasoning that the pull request is harder than the preflight without making it an audit.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 90% | **Impact**: 🟢 LOW

---

### PULL-002. Do the merge and push sessions after delivery run on the Pull request row, not the Preflight row? — ⏳ PENDING (Added 2026-12-02 — new question; 90% confidence)

**Assumption**: Yes. The session that merges after delivery and the session that pushes the plan when you press Continue run on the **Pull request** row (Opus high), as the pull request session does, and the **Preflight** row runs only the preflight (AC-SPLIT-01).

**Depends on**: ROW-002 in the [Kiln Model Modes assumptions](../kiln-model-modes/kiln-model-modes-assumptions.md)

**If they choose otherwise**: Both sessions would run on the Preflight row at Opus medium, or on a row of their own.

**Evidence**: Your reason for splitting the rows, on 2026-12-02, was that the pull request "could potentially be pretty hard if there are a lot of merge conflicts". The merge session after delivery is the session that resolves those conflicts, and a push can be rejected and need the branch brought up to date. Kiln Model Modes' ROW-002 already noted that "a merge can resolve code conflicts and fix failing checks, which is more than opening a pull request".

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| SPLIT-001 | The preflight and the pull request session each get a row of their own: Preflight at Opus medium with GPT Sol medium, Pull request at Opus high | 2026-12-02 | Stated in chat. Reverses ROW-001 in the Kiln Model Modes assumptions. In the PRD: AC-SPLIT-01 |
