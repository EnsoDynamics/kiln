// A finished run's offer to continue on the branch holding its later work, as the plan check saves
// it (Kiln Pick Up Work Built by Hand, mockup states 1, 3 and 5), for the page's and `kiln status`'s
// unit tests. The engine's own tests read real ones from Git.
import type { CompletedPlanCheck, CompletedPlanResult } from "../engine/completed-plan-discovery.js";

export const OFFER_BRANCH = "feature/return-labels";

/** Phase 5 closed on the branch and the delivery audit run by hand, so Continue goes on to the test audit. */
export function branchOffer(change: Partial<CompletedPlanResult> = {}, proposal: Record<string, unknown> = {}): CompletedPlanCheck {
  const result = {
    baselineId: "b", candidateId: "c", source: { kind: "branch", branch: OFFER_BRANCH, revision: "9f2c1d4" }, uncommitted: [], added: [], problems: [],
    startFrom: { selected: { branch: OFFER_BRANCH }, choices: [
      { branch: OFFER_BRANCH, available: true, aheadOfOrigin: 3, worktree: "/work/return-labels/acme-shop", uncommittedCount: 2, prdUncommitted: [] },
      { branch: "feature/refund-emails", available: false, reason: "Refund emails is running on it.", aheadOfOrigin: 0, uncommittedCount: 0, prdUncommitted: [] },
      { newFromBase: true },
    ] },
    addedSinceRun: [{ id: "5", title: "Return labels", file: "phase-5-return-labels.md", closedOn: OFFER_BRANCH }],
    countedByHand: [{ kind: "delivery_audit", commit: "4c1e7a2000000000000000000000000000000000", committedAt: "2026-12-11T15:00:00Z", subject: "docs(customer-returns): delivery audit complete (whole PRD)" }],
    continueLabel: { kind: "step", step: "test_audit" },
    proposal: {
      id: "p-1", completedExecutionId: "e-1", readiness: "ready", problems: [], added: [], prerequisites: [], preparation: [],
      repositories: [{ name: "acme-shop", identity: "acme/acme-shop", path: "/work/acme-shop", baseBranch: "develop", baseRevision: "1a2b3c4" }],
      branchView: { closedCount: 5, repositories: [{ name: "acme-shop", hasBranch: true, ref: "local", aheadOfOrigin: 3 }] }, ...proposal,
    },
    ...change,
  };
  return { status: result.problems.length ? "blocked" : "available", attemptedAt: "2026-12-12T15:00:00Z", lastSuccessfulAt: "2026-12-12T15:00:00Z", errors: [], result } as unknown as CompletedPlanCheck;
}
