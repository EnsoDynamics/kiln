# Kiln Pick Up Work Built by Hand - Assumptions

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

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Pick Up Work Built by Hand](kiln-pick-up-work-built-by-hand-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

**Technical details** are documented in the [Technical Design Document](kiln-pick-up-work-built-by-hand-technical-design.md).

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or is easy to change later. A stakeholder can still correct any of them.

### RULE-001. On a finished PRD's page, does Kiln offer to continue on a branch only when that branch adds or changes a phase document?

**Assumption**: **Yes: the branch has to add or change one of the PRD's phase documents.** A branch that adds no phase but edits or cancels one is offered too, under the heading "This PRD's phase plan changed after Kiln finished it". A branch that only amends the PRD's criteria, marks one as superseded or records an audit is **not offered**, and the finished page stays as it is.

**Why we think so**:
- The home screen already works almost this way, and will use the same rule: a finished PRD **leaves Finished only when an unmerged branch changes a phase document**. With one rule, the page never offers work the home screen doesn't show, or denies work it does.
- Later PRDs routinely amend an earlier PRD's text without giving it new work to build.
- Against: an edit to a finished phase's document is often only a note, so some offers will have little behind them.

**Example**: In Kiln's own repository, the branch `feature/delivery-matcher-correction` amends the PRD and technical design of **Kiln Development Deployments**, whose three phases are all closed, and changes none of its phase documents. That branch would not be offered on that PRD's page. The branch `wt/ph10-cursorc-impl` adds phase documents to **Kiln Cursor CLI and Ordered Fallbacks**, which is the kind of change that counts.

**If they choose otherwise**:
- **Any change to the PRD's folder counts**: many more finished PRDs show an offer to continue, often with nothing to build, and the home screen moves them out of Finished to match.
- **Only added phases count**: when a branch changed a phase without adding one, the home screen names an audit as next and the PRD's page offers no way to run it.

**Confirm or Correct**:
- [ ] Correct — only a branch that adds or changes a phase document
- [ ] Wrong — any branch that changes the PRD's folder
- [ ] Wrong — only a branch that adds a phase
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-11; the home screen's code and tests, the Kiln Home Status and Navigation and Kiln Home Next Step requirements, the method's rules for stakeholder feedback, and the unmerged branches of Kiln's own repository.
