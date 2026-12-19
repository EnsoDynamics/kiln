# Kiln development deployments — Business assumptions

<!-- EDITING THIS FILE? Load assumptions-document-writing before editing, and
     assumptions-document-feedback when recording stakeholder answers.
     Assumption IDs are permanent. Keep one Last Updated line; remove superseded
     entry text, which version control retains. -->

**Last Updated:** 2026-12-18
**Status:** One assumption awaits business validation

These are the business assumptions used in the [development-deployments PRD](kiln-development-deployments-prd.md). We are proceeding with AUTH-003 as stated; business validation confirms or corrects it.

## Authentication Assumptions

### AUTH-003. Does Allow early merges, switched on during a run, also cover a repository added after it?

**Assumption**: No. Switching **Allow early merges** on during a run covers the repositories the confirmation names, each at its base branch: the run's repositories at that moment. A repository a later phase adds gets no early-merge permission from the switch, as a repository added after Start gets none from the checkbox before Start (AC-PERMIT-04). When a phase needs to merge into it, the run stops at Needs you, which offers **Authorize early merges** for that repository. Switching the setting off and on again covers every repository the run has by then. For example, a run in `shop-docs` with early merges allowed adds `storefront` in phase 2; a phase 3 that needs a deployment of `storefront` stops at Needs you until the person authorizes `storefront` into `develop`.

**If they choose otherwise**: The switch would stay a standing permission: every repository the run adds while it is on would be covered at its base branch as soon as it is set up, with no confirmation naming it.

**Confirm or Correct**:
- [ ] Correct: the switch covers only the repositories its confirmation named
- [ ] Wrong: while the switch is on, it also covers repositories added later
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM


## Validated Assumptions

| ID | Assumption | Validated | Notes |
|---|---|---|---|
| <a id="auth-001"></a>AUTH-001 | Cross-PRD remembering and reuse removed; early-merge permission belongs only to the current PRD execution | 2026-10-30 | Doug: “remove the remember/reuse feature and its preference storage”; PRD AC-PERMIT-03 |
| AUTH-002 | Approve early merges to a named repository and configured base branch for this execution, without an environment field or non-production attestation; retain the grant across restarts without resuming | 2026-10-26 | Doug corrected the earlier environment-based ruling in conversation `01a17975-ea88-7082-ae74-c10be2ad7121`: “the whole thing is we’re merging to a Git branch”; PRD AC-PERMIT-02/05 and Technical Design → Execution grants |
