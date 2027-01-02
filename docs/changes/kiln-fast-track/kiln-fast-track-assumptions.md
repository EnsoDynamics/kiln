# Kiln Fast Track - Assumptions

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

**Last Updated**: 2027-01-01
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Fast Track](kiln-fast-track-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### DEFAULTS-001. Does Save as my defaults on Fast store Fast's own audit-loop defaults separately from Full's?

**Assumption**: **Yes: saving defaults while on Fast stores Fast's own starting audit-loop limits separately from Full's** (allowing `0` for the test audit on Fast), while leaving Full's saved audit-loop defaults untouched. Track-independent settings (how many phases run at once, resume after a usage limit, keep awake) stay shared across both tracks, and **Final stakeholder review** on Fast always starts on **Carry on without me** per PRD.

**If they choose otherwise**: Fast always starts at 1 delivery audit loop and 0 test audit loops on every new PRD, and **Save as my defaults** on Fast saves only the track-independent settings without storing separate Fast audit defaults.

**Example**: A person who wants every Fast PRD to start with 2 delivery audit loops and 0 test audit loops sets **Max delivery audit loops** to 2 on a Fast PRD and presses **Save as my defaults**. Future Fast PRDs start at 2 delivery / 0 test, while Full PRDs still start at 4 delivery / 4 test.

**Why we think so**:
- The approved prototype stores Fast's audit-loop defaults separately from Full's and shows "These are your defaults for Fast." at the top of Settings when unchanged on Fast.
- Keeping Full's defaults separate protects Full PRDs from accidentally inheriting Fast's `0` test audit limit, respecting the earlier ruling that Full PRDs start with both audits on.
- **Against:** the product owner approved changing audit limits on Fast as per-PRD overrides ("you should still be able to go down below and set the delivery audit loops to 2...") and did not specifically ask for a separate saved Fast default profile.

**Confirm or Correct**:
- [ ] Correct — save Fast's audit-loop defaults separately from Full's
- [ ] Wrong — keep Fast starting at 1 delivery / 0 test and save only shared settings
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

### SWITCH-001. When a person switches tracks while a requirements stage is already running, does the running stage finish first?

**Assumption**: **Yes: switching between Full and Fast while a requirements stage is in progress lets the running stage finish and applies the new track from the next stage to start** — matching how every other Kiln setting applies during a run.

**If they choose otherwise**: Switching from Full to Fast while a Full-only stage (such as full PRD refinement or design refinement) is currently running interrupts that stage immediately and discards or hands off its in-progress edits so Fast's shorter stage starts right away.

**Example**: A run started on Full from a brief, drafted a PRD that recommends Fast, and has already started **Refine the PRD**. Five minutes later, the person presses **Switch to Fast** on the run page banner. **Refine the PRD** finishes its current stage, and Kiln then skips the early stakeholder review, technical design overview, design refinement, final stakeholder review and test audit.

**Why we think so**:
- Every setting in Kiln follows one consistent rule: a change made during a run applies to work that hasn't started yet, avoiding interrupted sessions and half-written documents in the worktree.
- The two mid-run banners in the prototype were shown without asking for a special session-kill flow, and switching before the next stage still skips the remaining multi-hour stages (design overview, design refinement, stakeholder reviews, and test audit).
- **Against:** if the person clicks **Switch to Fast** just after **Refine the PRD** starts, waiting for full PRD refinement to finish can take an hour before Fast takes effect.

**Confirm or Correct**:
- [ ] Correct — let the running stage finish, then apply the new track from the next stage
- [ ] Wrong — stop a Full-only stage right away when switching to Fast
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM
