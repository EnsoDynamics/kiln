// What Kiln tells the session of a phase built beside others (Kiln Parallel Phases AC-TREE-03).
import { describe, expect, it } from "vitest";
import { phaseSessionPrompt, resumePrompt, type PhasePromptValues } from "./prompts.js";

const values: PhasePromptValues = {
  phaseDoc: "docs/prds/gift-cards/phase-2-refunds.md", featureName: "Gift cards", prdFile: "docs/prds/gift-cards/gift-cards-prd.md",
  worktreePath: "/w/gift-cards-phase-2/shop", branch: "wt/gift-cards-phase-2", baseBranch: "release/2.4", parentFolder: "~/w",
  parallel: { featureBranch: "feature/gift-cards", prdWorktreePath: "/w/gift-cards/shop", workspaceFolder: "/w/gift-cards-phase-2" },
};

describe("a phase built beside others", () => {
  it("is told where it works, that others work beside it, and how it lands", () => {
    const prompt = phaseSessionPrompt(values);
    expect(prompt).toContain("Other phases of this PRD are being built beside this one, each in a workspace of its own. Work in this worktree, `/w/gift-cards-phase-2/shop`, on branch `wt/gift-cards-phase-2`.");
    // The base branch its PRD's pull request opens into (Kiln Start the Build Repositories AC-SETUP-02).
    expect(prompt).toContain("already made for this phase from the PRD's branch, `feature/gift-cards`, base `release/2.4`, so");
    expect(prompt).toContain("Stay inside this workspace, `/w/gift-cards-phase-2`, and the PRD's worktree, `/w/gift-cards/shop`.");
    expect(prompt).toContain("Work by the method's rules for working beside another session");
    expect(prompt).toContain("land it on `feature/gift-cards` by the method's landing steps");
    expect(prompt).toContain("The last step fast-forwards the PRD's worktree, `/w/gift-cards/shop`.");
    expect(prompt).toContain("leave this workspace and `wt/gift-cards-phase-2` in place");
    expect(prompt).not.toContain("not a parallel-session worktree");
    expect(prompt).not.toContain("development-delivery");
    expect(prompt).not.toMatch(/\{\{|\}\}/);
  });

  it("is given each repository's two worktrees when the PRD has several", () => {
    const prompt = phaseSessionPrompt({ ...values, workspace: { folder: "/w/gift-cards-phase-2", repositories: [
      { name: "shop", github: "acme/shop", worktreePath: "/w/gift-cards-phase-2/shop", baseBranch: "develop", isPrd: true, prdWorktreePath: "/w/gift-cards/shop" },
      { name: "api", github: "acme/api", worktreePath: "/w/gift-cards-phase-2/api", baseBranch: "main", isPrd: false, prdWorktreePath: "/w/gift-cards/api" },
    ] } });
    expect(prompt).toContain("Work in this phase's workspace, `/w/gift-cards-phase-2`");
    expect(prompt).toContain("Other phases of this PRD are being built beside this one, each in a workspace of its own.");
    expect(prompt).toContain("one worktree of each repository below, every one on branch `wt/gift-cards-phase-2`");
    expect(prompt).toContain("Stay inside this workspace and the PRD's worktrees listed below");
    expect(prompt).toContain("- `shop` (`acme/shop`): `/w/gift-cards-phase-2/shop`, base `develop` (the PRD's repository); the PRD's worktree is `/w/gift-cards/shop`");
    expect(prompt).toContain("- `api` (`acme/api`): `/w/gift-cards-phase-2/api`, base `main`; the PRD's worktree is `/w/gift-cards/api`");
    expect(prompt).toContain("Work by the method's rules for working beside another session");
    expect(prompt).toContain("commit to `wt/gift-cards-phase-2` and land it on `feature/gift-cards` on origin without forcing, in each repository you change");
    expect(prompt).toContain("The last step fast-forwards the PRD's worktree of that repository, listed above.");
    expect(prompt).not.toContain("Work only in this Kiln workspace");
    expect(prompt).not.toContain("not parallel-session worktrees");
    expect(prompt).not.toMatch(/\{\{|\}\}/);
  });

  it("is told to record its development assessment after landing, and no checkpoint", () => {
    const prompt = phaseSessionPrompt({ ...values, deliveryAuthority: "Development delivery is authorized." });
    expect(prompt).toContain("Record this phase's development-delivery assessment after the landing push succeeds");
    expect(prompt).toContain("Development delivery is authorized.");
    // It can merge nothing early, so what it may not do stays said.
    expect(prompt).toContain("You are not authorized to open a pull request, merge, deploy, or touch any other branch.");
  });

  it("is resumed on its own branch, landing steps included", () => {
    const prompt = resumePrompt({ time: "2026-12-16T15:00:00Z", phaseDoc: values.phaseDoc, parallel: { branch: values.branch, featureBranch: "feature/gift-cards" } });
    expect(prompt).toContain("Other phases of this PRD are being built beside this one");
    expect(prompt).toContain("stay on `wt/gift-cards-phase-2` and land your work on `feature/gift-cards`");
    expect(prompt).toContain("Everything in the first message still applies.");
    expect(prompt).toContain("check the worktree first");
    expect(prompt).not.toMatch(/\{\{|\}\}/);
  });
});
