import { describe, expect, it } from "vitest";
import type { MergeBranch } from "../../../src/engine/engine.js";
import { documentsFoundSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { earlyMergesHelp, loopsExplained, loopsHelp, mergeInto, mergeQuestion, noBranchToMergeInto, phasesNamed, pullRequestHelp, repositoryWork, resumeHelp } from "./settings-tab.js";

const branch = (label: string, baseBranch = "develop", more: Partial<MergeBranch> = {}): MergeBranch => ({ label, target: { repository: `github.com/acme/${label}`, baseBranch }, covered: false, setUp: false, ...more });
const unread = (label: string): MergeBranch => ({ label, covered: false, setUp: false });
const shop = [branch("acme-shop")];
const two = [branch("acme-shop"), branch("acme-payments", "main")];

describe("the lines under the settings (Kiln Follow Your Run UI AC-SETTINGS-01, AC-DEFAULTS-04)", () => {
  it("says into what the final pull request opens, who merges it, and what every new PRD starts with", () => {
    expect(pullRequestHelp({ auto: false, branches: shop, audits: true })).toBe("Opened into develop once every phase and audit is done. Kiln merges it when you press Merge. Every new PRD starts with Wait for me");
    expect(pullRequestHelp({ auto: false, branches: shop, audits: false })).toContain("once every phase is done.");
    expect(pullRequestHelp({ auto: true, branches: shop, audits: true })).toBe("Kiln merges it into develop once its checks pass. Every new PRD starts with Wait for me");
    expect(pullRequestHelp({ auto: true, branches: two, audits: true })).toContain("Kiln merges them into develop in acme-shop and main in acme-payments once their checks pass.");
  });

  it("says why Kiln waits all the same when it held the merge back (Kiln After Delivery AC-MERGE-10)", () => {
    expect(pullRequestHelp({ auto: true, left: "held", branches: shop, audits: true })).toContain("the last audit reported a critical finding, so Kiln waits for you to press Merge.");
    expect(pullRequestHelp({ auto: true, left: "refused", branches: shop, audits: true })).toContain("Kiln couldn’t start the merge by itself, so Kiln waits for you to press Merge.");
    // Once there is nothing left to press, it says where the merge is, whatever Kiln had left to the person (AC-SETTINGS-01).
    expect(pullRequestHelp({ auto: true, left: "held", branches: shop, audits: true, merge: "merged" })).toBe("Merged into develop. Every new PRD starts with Wait for me");
    expect(pullRequestHelp({ auto: false, branches: shop, audits: true, merge: "started" })).toBe("Kiln has started merging it into develop. Every new PRD starts with Wait for me");
    expect(pullRequestHelp({ auto: false, branches: shop, audits: true, merge: "none" })).toBe("This run has no pull request to merge. Every new PRD starts with Wait for me");
  });

  it("names every base branch an early merge may reach, and that it is off on every new PRD", () => {
    expect(earlyMergesHelp(two)).toBe("Merge into develop in acme-shop and main in acme-payments during the build, when a phase needs a deployment to check its work. Off on every new PRD");
    expect(mergeInto([unread("acme-shop")])).toBe("the base branch");
    expect(mergeInto([unread("a"), unread("b")])).toBe("each repository’s base branch");
  });

  it("says what a loop does, and at 0 what is left unchecked and the number a new PRD starts with (Kiln Optional Implementation Steps AC-ZERO-03)", () => {
    expect(loopsHelp("delivery", 4, 4)).toBe("Each loop finds anything not fully built, then builds it");
    expect(loopsHelp("test", 1, 4)).toBe("Each loop finds weak or missing tests, then fixes them");
    expect(loopsHelp("delivery", 0, 4)).toBe("At 0 the delivery audit is skipped, so nothing checks afterwards that every criterion was built. Every new PRD starts with 4");
    expect(loopsHelp("test", 0, 2)).toBe("At 0 the test audit is skipped, so nothing checks afterwards that the tests would notice a broken criterion. Every new PRD starts with 2");
  });

  it("explains a loop, the limit as the most a run makes, and that 0 skips the audit, from the number shown (Kiln Planned Test Fix Batches AC-MAX-02)", () => {
    expect(loopsExplained("delivery", 4)).toBe("Each loop is one delivery audit plus the work it finds. A run makes only the loops it needs; this is the most it will make. Set it to 0 to skip the delivery audit. If a run reaches loop 4, Kiln builds the phases from it and goes on to the test audit.");
    expect(loopsExplained("test", 7)).toContain("If a run reaches loop 7, Kiln finishes the work from it and opens the pull request, after a delivery audit if one is left.");
    expect(loopsExplained("test", 0)).not.toContain("If a run reaches loop");
    // No sentence accepts Weak rows (Kiln Deliver When Audit Loops Run Out AC-CHOICE-01).
    for (const words of [loopsExplained("delivery", 4), loopsExplained("test", 4), loopsHelp("test", 4, 4)]) expect(words).not.toMatch(/\baccept\b|Weak rows/i);
  });

  it("says what happens at a usage limit either way", () => {
    expect(resumeHelp(true)).toBe("Carries on by itself when the limit resets");
    expect(resumeHelp(false)).toBe("Stops and shows you how to finish by hand");
  });
});

describe("the question before Kiln may merge (AC-SETTINGS-04)", () => {
  it("names the base branch in each repository and says a merge may start a deployment", () => {
    expect(mergeQuestion("automatic", shop)).toEqual({ title: "Merge into develop without waiting for you?", body: "Kiln brings develop in, resolves conflicts, waits for the checks on GitHub and merges. CI/CD on develop may deploy once it lands.", yes: "Yes, merge automatically" });
    expect(mergeQuestion("early", shop)).toEqual({ title: "Allow Kiln to merge into develop during the build?", body: "CI/CD on develop may deploy as soon as a merge lands.", yes: "Yes, allow early merges" });
    const several = mergeQuestion("automatic", two);
    expect(several.title).toBe("Merge into develop in acme-shop and main in acme-payments without waiting for you?");
    expect(several.body).toContain("Kiln brings each base branch in");
    expect(several.body).toContain("CI/CD on develop or main may deploy once it lands.");
  });

  it("names a repository Kiln can't read without a branch: covered by the merge at the end, not by early merges", () => {
    const branches = [branch("acme-shop"), unread("acme-payments")];
    expect(mergeQuestion("early", branches)).toMatchObject({ title: "Allow Kiln to merge into develop in acme-shop during the build?", body: expect.stringContaining("acme-payments isn’t covered: Kiln can’t read its base branch yet.") });
    expect(mergeQuestion("automatic", branches).body).toContain("This covers acme-payments too, whose base branch Kiln can’t read yet.");
  });

  it("names the repository when only one of several is asked about", () => {
    expect(mergeQuestion("early", [two[1]!], true).title).toBe("Allow Kiln to merge into main in acme-payments during the build?");
  });

  it("isn't asked while no base branch can be read: the row says why instead", () => {
    expect(noBranchToMergeInto([unread("acme-shop")])).toBe("Kiln can’t read acme-shop’s base branch yet, so there is nowhere to merge. Try again once it can.");
    expect(noBranchToMergeInto([unread("acme-shop"), unread("acme-payments")])).toBe("Kiln can’t read the base branches of acme-shop and acme-payments yet, so there is nowhere to merge. Try again once it can.");
    expect(noBranchToMergeInto([])).toBe("No repository is set up yet, so there is nowhere to merge.");
    expect(noBranchToMergeInto([branch("acme-shop"), unread("acme-payments")])).toBeUndefined();
  });
});

describe("a repository's line in the Branch section (mockup 3.4)", () => {
  it("names phases as a range from three in a row", () => {
    expect(phasesNamed(["1"])).toBe("Phase 1");
    expect(phasesNamed(["1", "2"])).toBe("Phases 1 and 2");
    expect(phasesNamed(["1", "2", "3", "6"])).toBe("Phases 1 to 3 and 6");
    expect(phasesNamed(["2a", "2b", "3"])).toBe("Phases 2a, 2b and 3");
  });

  it("says that it holds the PRD and which phases change it", () => {
    const snapshot = documentsFoundSnapshot();
    const row = { name: "acme-shop", label: "acme-shop", kind: "prd" } as Parameters<typeof repositoryWork>[1];
    expect(repositoryWork(snapshot, row)).toMatch(/^Holds the PRD\. Phases? /);
  });
});
