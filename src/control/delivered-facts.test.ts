// `kiln status` text for a finished run (Kiln Deliver When Audit Loops Run Out AC-LEFT-02, AC-BOT-02):
// the loop line and each pull request, For you after them or first when it lists a critical
// finding, and the check for new phases with its offer.
import { describe, expect, it } from "vitest";
import type { CompletedPlanCheck } from "../engine/completed-plan-discovery.js";
import { branchOffer, OFFER_BRANCH } from "../test-support/branch-offer-fixture.js";
import { afterDeliveryText, continuationFacts, continuationText, deliveredFacts, deliveredText } from "./delivered-facts.js";
import { appendLoop, startedLedger } from "../state/audit-loops.js";

const loops = { delivery: { used: 4, limit: 4 }, test: { used: 2, limit: 4 } };
const pullRequests = [{ repository: "product", number: 214, url: "https://github.com/acme/product/pull/214" }, { repository: "returns-api", number: 31, url: "https://github.com/acme/returns-api/pull/31" }];

describe("a finished run in kiln status text (AC-LEFT-02)", () => {
  it("prints the loop line and each pull request, then For you with Waived tags and the after-delivery actions", () => {
    const text = deliveredText({ loops, pullRequests, forYou: { items: [{ kind: "test", line: "Test gap: AC-1 has no test. Write one.", waived_tag: "waived at Final delivery, 2026-11-19 10:00 UTC · browser · alex" }], afterDelivery: ["Release to production."] } }, true);
    expect(text).toBe([
      "Closing audits: Delivery audit: 4 loops (max 4). Test audit: 2 loops (max 4).",
      "Pull request (product): https://github.com/acme/product/pull/214",
      "Pull request (returns-api): https://github.com/acme/returns-api/pull/31",
      "For you:",
      "  - Test gap: AC-1 has no test. Write one. (Waived: waived at Final delivery, 2026-11-19 10:00 UTC · browser · alex)",
      "  - Release to production.",
    ].join("\n"));
  });
  it("prints For you first when it lists a critical finding, and leaves it out when empty", () => {
    const critical = deliveredText({ loops, pullRequests: pullRequests.slice(0, 1), forYou: { items: [{ kind: "critical", line: "Critical finding: Keys are logged. Rotate them." }], afterDelivery: [] } }, false)!;
    expect(critical.split("\n")).toEqual(["For you:", "  - Critical finding: Keys are logged. Rotate them.", "Closing audits: Delivery audit: 4 loops (max 4). Test audit: 2 loops (max 4).", "Pull request: https://github.com/acme/product/pull/214"]);
    expect(deliveredText({ loops, pullRequests: [], forYou: { items: [], afterDelivery: [] } }, false)).toBe("Closing audits: Delivery audit: 4 loops (max 4). Test audit: 2 loops (max 4).");
    expect(deliveredText(null, false)).toBeUndefined();
  });
});

describe("an item waived at a closing audit, in kiln status (Kiln After Delivery AC-AUDIT-01, AC-BOT-02)", () => {
  it("names the audit by what it does in the Waived tag, in JSON and text, never by round or continuation", () => {
    const ledger = startedLedger("2026-11-22T00:00:00.000Z");
    appendLoop(ledger, { kind: "test", startedAt: "2026-11-22T00:02:00.000Z", activityKey: "audit-t1" });
    const record = { settings: { auditLoops: { deliveryLimit: 4, testLimit: 4 } }, auditLoops: ledger, completionAudits: { activities: [{ activityId: "t1", kind: "test_audit", round: 1, continuationIndex: 1 }, { activityId: "t1-2", kind: "test_audit", round: 1, continuationIndex: 2 }] } } as unknown as Parameters<typeof deliveredFacts>[1];
    const waiver = { waiverId: "w1", activityKey: "audit-t1-2", at: "2026-11-22T10:00:00.000Z", via: "browser" as const, account: "alex" };
    const item = { id: "item-2", kind: "test" as const, words: "Test gap", problem: "AC-RET-04 is Weak.", action: "Add a test.", line: "Test gap: AC-RET-04 is Weak. Add a test.", listedBy: "Test audit loop 1", listedByActivityId: "t1", waiver };
    const facts = deliveredFacts({ loops, forYou: { items: [item], afterDelivery: [] }, pullRequests: [] } as unknown as Parameters<typeof deliveredFacts>[0], record);
    const tag = "waived at Fixing tests, 2026-11-22 10:00 UTC · browser · alex";
    expect((facts.forYou as { items: { waived_tag: string }[] }).items[0]!.waived_tag).toBe(tag);
    const text = deliveredText(facts as unknown as Parameters<typeof deliveredText>[0], false)!;
    expect(text).toContain(`  - Test gap: AC-RET-04 is Weak. Add a test. (Waived: ${tag})`);
    expect(JSON.stringify(facts) + text).not.toMatch(/Round|Continuation/);
  });
});

describe("an offer on the branch holding later work in kiln status (Kiln Pick Up Work Built by Hand AC-PICKUP-07, AC-HAND-02)", () => {
  const facts = (check: CompletedPlanCheck) => continuationFacts(check, "docs/changes/customer-returns");
  const text = (check: CompletedPlanCheck) => continuationText(facts(check) as unknown as Parameters<typeof continuationText>[0])!.split("\n").slice(1);
  it("reports Start from with the one selected, the phases closed on it, and each audit run by hand with its commit, in JSON and text", () => {
    expect(facts(branchOffer())).toMatchObject({
      answer: { source: { kind: "branch", branch: OFFER_BRANCH }, phases: [], startFrom: { selected: { branch: OFFER_BRANCH } }, addedSinceRun: [{ id: "5", closedOn: OFFER_BRANCH }], countedByHand: [{ kind: "delivery_audit", commit: expect.stringMatching(/^4c1e7a2/) }] },
      proposal: { id: "p-1", phases: [], continueLabel: { kind: "step", step: "test_audit" }, baseBranch: "develop" },
    });
    expect(text(branchOffer())).toEqual([
      "  1 phase was added to this PRD after Kiln finished it: 5, on feature/return-labels. Run kiln continue-with-phases to go on to the test audit.",
      "Start from:",
      "  * feature/return-labels · 3 commits not on origin yet (selected)",
      "    Worktree: /work/return-labels/acme-shop · 2 uncommitted files",
      "  - feature/refund-emails · unavailable: Refund emails is running on it.",
      "  - A new branch from develop",
      "  Phase 5 · Return labels · closed on feature/return-labels",
      "  Delivery audit · run by hand · Dec 11 · “docs(customer-returns): delivery audit complete (whole PRD)” · Done (4c1e7a2)",
      "Continue with the test audit (ready), proposal p-1",
    ]);
  });
  it("counts the phases left among those added, and names a changed plan when none was added", () => {
    const left = { id: "6", title: "Return emails", file: "phase-6-return-emails.md" };
    const some = text(branchOffer({ added: [left], addedSinceRun: [{ id: "5", title: "Return labels", file: "phase-5.md", closedOn: OFFER_BRANCH }, left], continueLabel: { kind: "phases", count: 1 } }, { added: [left] }));
    expect(some[0]).toBe("  2 phases were added to this PRD after Kiln finished it: 5, 6, on feature/return-labels. Run kiln continue-with-phases to build the phase left.");
    expect(some).toContain("  Phase 6 · Return emails · planned, not built");
    expect(some).toContain("Continue with 1 phase (ready), proposal p-1:");
    const changed = text(branchOffer({ addedSinceRun: [], countedByHand: [], changedPhases: [{ id: "4", title: "Return status emails", change: "edited" }], continueLabel: { kind: "step", step: "delivery_audit" } }));
    expect(changed[0]).toBe("  This PRD’s phase plan changed after Kiln finished it, on feature/return-labels. No phase was added. Run kiln continue-with-phases to go on to the delivery audit.");
    expect(changed).toContain("  Phase 4 · Return status emails · edited on feature/return-labels");
    expect(changed.at(-1)).toBe("Continue with the delivery audit (ready), proposal p-1");
  });
});

describe("the offer to continue in kiln status text (AC-BOT-02)", () => {
  it("prints the latest check's status and time, and the offer's phases, readiness, problems and proposal id", () => {
    expect(continuationText({ check: { status: "available", attemptedAt: "2026-11-20T01:00:00Z", lastSuccessfulAt: "2026-11-20T01:00:00Z", errors: [] }, proposal: { id: "p-1", readiness: "blocked", phases: [{ id: "4", title: "Refund reports" }], problems: ["Phase 4 needs Authorize early merges."] } })).toBe([
      "Check for new phases: available at 2026-11-20T01:00:00Z",
      "Continue with 1 phase (blocked), proposal p-1:",
      "  - Phase 4: Refund reports",
      "  Problem: Phase 4 needs Authorize early merges.",
    ].join("\n"));
    expect(continuationText({ check: { status: "unchanged", attemptedAt: "2026-11-20T01:00:00Z", lastSuccessfulAt: null, errors: [] } })).toBe("Check for new phases: unchanged at 2026-11-20T01:00:00Z");
    // The terminal's words for the answer, waiting to merge included (Kiln After Delivery AC-BOT-02).
    const waiting = continuationFacts({ status: "awaiting_merge", attemptedAt: "2026-11-20T01:00:00Z", errors: [], awaitingMerge: { repository: "acme-shop", number: 218, url: "https://github.com/acme/acme-shop/pull/218", baseBranch: "develop", closed: false } });
    expect(continuationText(waiting as unknown as Parameters<typeof continuationText>[0])).toBe("Check for new phases: awaiting_merge at 2026-11-20T01:00:00Z\n  New phases: Kiln can check for them once #218 has merged into develop. It checks as soon as it confirms the merge.");
    expect(continuationText(null)).toBeUndefined();
  });
  it("prints the first answer, No new phases found, and the second with where its phases came from: committed here and not pushed, which Continue pushes first (Kiln After Delivery AC-BOT-02)", () => {
    const source = { kind: "main_checkout", branch: "develop", revision: "0a3d75d" };
    const unchanged = continuationFacts({ status: "unchanged", attemptedAt: "2026-11-20T01:00:00Z", lastSuccessfulAt: "2026-11-20T01:00:00Z", errors: [], result: { baselineId: "b", candidateId: "c", source, uncommitted: [], added: [], problems: [] } } as unknown as Parameters<typeof continuationFacts>[0]);
    expect(unchanged).toMatchObject({ summary: "No new phases found. Earlier delivery remains complete.", answer: { origin: null, phases: [] } });
    expect(continuationText(unchanged as unknown as Parameters<typeof continuationText>[0])).toBe("Check for new phases: unchanged at 2026-11-20T01:00:00Z\n  No new phases found. Earlier delivery remains complete.");
    const unpushed = continuationFacts({ status: "available", attemptedAt: "2026-11-20T01:00:00Z", lastSuccessfulAt: "2026-11-20T01:00:00Z", errors: [], result: { baselineId: "b", candidateId: "c", source, uncommitted: [], added: [{ id: "9", title: "Lending" }], problems: [], origin: { kind: "unpushed" } } } as unknown as Parameters<typeof continuationFacts>[0]);
    expect(unpushed).toMatchObject({ answer: { source, origin: { kind: "unpushed" }, phases: [{ id: "9", title: "Lending" }] } });
    expect(unpushed.summary).toContain("committed on this machine's develop and not pushed; Continue pushes them first");
    expect(continuationText(unpushed as unknown as Parameters<typeof continuationText>[0])).toContain("committed on this machine's develop and not pushed; Continue pushes them first");
  });
});

// Catches a merge or a push of the plan said to be running while Kiln can't check its session (Kiln Run It Again AC-LIVE-01).
it("says a merge or a push of the plan is being checked while its session can't be", () => {
  const after = (state: Record<string, unknown>) => ({ pullRequests: [{ repository: "acme-shop", number: 218, state: "open" }], ...state }) as unknown as Parameters<typeof afterDeliveryText>[0];
  expect(afterDeliveryText(after({ merge: { state: "unconfirmed" } }), false)).toBe("Merging: Kiln is checking whether the merge session is still running.");
  expect(afterDeliveryText(after({ planPush: { state: "unconfirmed" } }), false)).toBe("Pushing the plan: Kiln is checking whether the push session is still running.");
});

// Catches a plan that was pushed read as a push cut off, which would send the person to push it again (Kiln Run It Again AC-HOLD-03).
it("says a pushed plan waits for kiln continue, apart from a push that was interrupted", () => {
  const after = (pushed?: true) => ({ pullRequests: [], planPush: { state: "interrupted", ...(pushed ? { pushed } : {}) } }) as unknown as Parameters<typeof afterDeliveryText>[0];
  expect(afterDeliveryText(after(true), false)).toBe("Pushing the plan: pushed. Run kiln continue to have Kiln check for new phases again and start the build.");
  expect(afterDeliveryText(after(), false)).toBe("Pushing the plan, interrupted: resume with kiln continue.");
});

describe("the merge in kiln status's text, before a merge session exists (Kiln Follow Your Run UI AC-JOURNEY-04, AC-CLI-01)", () => {
  type After = NonNullable<Parameters<typeof afterDeliveryText>[0]>;
  const after = (...states: string[]) => ({ pullRequests: states.map((state, at) => ({ repository: at ? "api" : "web", number: 218 + at, state, readAt: "2026-12-23T14:00:00Z", ...(state === "merged" ? { mergedAt: "2026-12-23T13:00:00Z", mergeCommit: "a".repeat(40) } : {}) })), offer: { kind: "offered", available: true, note: "It merges them." } }) as unknown as After;
  it("says Needs you with what to merge or reopen, as the header does", () => {
    expect(afterDeliveryText(after("open"), false, "Needs you")).toBe("Needs you: merge #218.\nMerge with the agent: It merges them. Run kiln merge to start it.");
    expect(afterDeliveryText(after("merged", "open"), true, "Needs you")).toMatch(/^Needs you: merge api #219\./);
    expect(afterDeliveryText(after("open", "closed"), true, "Needs you")).toMatch(/^Needs you: reopen api #219\./);
  });
  it("says it is merging while Kiln is about to merge by itself", () => {
    expect(afterDeliveryText(after("open"), false, "Merging")).toBe("Merging: Kiln starts the merge session by itself.");
  });
});
