// Documents found with Start from (Kiln Run Restart AC-LOOK-01 for Phase 2, with AC-FROM-01 to 04
// and AC-CURRENT-01), rendered to HTML from the mockup's two Documents found states
// (docs/changes/kiln-run-restart/mockups/kiln-run-restart.html): today's screen with the drawn change.

import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { documentsFoundRepositoriesSnapshot, documentsFoundSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { settingRow } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const config = { token: "t", base: "/customer-returns" };
const html = (snapshot: Snapshot) => renderPage({ snapshot, config, connected: true }).body.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** The Settings tab's Branch section, which holds what a start from a branch asks (Kiln Follow Your Run UI AC-KEEP-01). */
const branch = (page: string) => settingRow(page, "branch");
const SHA = "a".repeat(40);

/** Documents found on a branch someone built phases 1, 2a and 2b on, with its open pull request #48. */
function builtByHand(): Snapshot {
  const base = documentsFoundSnapshot();
  const phases = base.documents!.plan!.phases.map(phase => ["1", "2a", "2b"].includes(phase.id) ? { ...phase, closed: true } : phase);
  return documentsFoundSnapshot({
    settings: { featureBranch: "feature/receipts-by-hand" },
    documents: {
      plan: { ...base.documents!.plan!, closedCount: 3, phases },
      start: {
        from: "existing", bringUpToDate: true, previewId: "p".repeat(64),
        branches: [{ name: "feature/old-try", available: true }, { name: "feature/receipts-by-hand", available: true }, { name: "develop", available: false }],
        planSource: { kind: "branch", branch: "feature/receipts-by-hand", sha: SHA },
        repositories: [{ name: "acme-shop", hasBranch: true, pullRequest: { number: 48, url: "https://github.com/acme/acme-shop/pull/48" } }],
        closedCount: 3, startAt: { id: "3", title: "Returns dashboard" },
      },
    },
  });
}

/** Documents found on Kiln's own untouched branch, checked out in its worktree and 4 commits behind develop. */
function untouchedBehind(): Snapshot {
  return documentsFoundSnapshot({
    documents: {
      start: {
        from: "existing", bringUpToDate: true, previewId: "q".repeat(64),
        branches: [{ name: "feature/customer-returns", available: true }, { name: "feature/old-try", available: true }],
        planSource: { kind: "base_after_catch_up", branch: "develop", sha: SHA },
        repositories: [{ name: "acme-shop", hasBranch: true, worktree: { path: "~/work/.worktrees/customer-returns/acme-shop", adopted: true, uncommittedFiles: 0 } }],
        closedCount: 0, catchUp: { repositories: [{ name: "acme-shop", branch: "feature/customer-returns", base: "develop", behind: 4 }] },
      },
    },
  });
}

describe("Documents found, starting from a branch someone built phases on (AC-FROM-01, 02, 04)", () => {
  it("asks which branch to work on, lists the branches, reads Merge into and says Kiln never rewrites the branch", () => {
    const section = branch(html(builtByHand()));
    expect(text(section)).toMatch(/^Branch Work on A new branch A branch that exists Feature branch feature\/old-try feature\/receipts-by-hand develop Merge into develop main Kiln adds its commits to this branch and pushes them\. It never rewrites, resets or force-pushes it\. Worktree /);
    expect(section).toMatch(/aria-pressed="false"[^>]*>(?:(?!<\/button>).)*A new branch/s);
    expect(section).toMatch(/aria-pressed="true"[^>]*>(?:(?!<\/button>).)*A branch that exists/s);
    // Feature branch is a list, every name by name alone.
    expect(section).toMatch(/<select id="[^"]*-branch"[^>]*>.*<option value="feature\/old-try"[^>]*>feature\/old-try<\/option><option value="feature\/receipts-by-hand"[^>]*>feature\/receipts-by-hand<\/option><option value="develop"/s);
    expect(section).not.toMatch(/<input id="[^"]*-branch"/);
    expect(text(section)).not.toContain("Branch from");
  });

  it("reads the plan from the branch, keeps its closed marks, marks where Kiln starts, and names the open pull request", () => {
    const words = text(html(builtByHand()));
    expect(words).toContain("Phase plan 6 phase docs Read from feature/receipts-by-hand 3 of 5 phases are already closed on that branch. Kiln starts at Phase 3.");
    expect(words).toContain("1 Return intake Done before Kiln");
    expect(words).toContain("3 Returns dashboard Next");
    expect(words).toContain("Starting lets Kiln Commit and push to feature/receipts-by-hand Use its open pull request into develop , #48 , once every phase closes Merge the delivery’s pull requests only when you press Merge with Claude Code on the finished page Push this PRD’s documents to develop only when you press Continue on the finished page Never deploy or touch other branches");
    expect(words).toContain("Start at Phase 3 Phases 1, 2a and 2b are closed on the branch and won't run. Confirm refinement to start.");
  });

  it("shows today's screen for a new feature branch, with the plan read from the base branch", () => {
    const snapshot = documentsFoundSnapshot({ documents: { start: { from: "new", bringUpToDate: true, previewId: "r".repeat(64), branches: [], planSource: { kind: "base", branch: "develop", sha: SHA }, repositories: [{ name: "acme-shop", hasBranch: false }], closedCount: 0 } } });
    const page = html(snapshot);
    const words = text(page);
    expect(branch(page)).toMatch(/<input id="[^"]*-branch"[^>]*value="feature\/customer-returns"/);
    expect(text(branch(page))).toContain("Branch from, and merge into");
    expect(words).not.toContain("never rewrites");
    expect(words).toContain("Phase plan 6 phase docs Read from develop 5 phases to implement, in this order");
    expect(words).toContain("Open one pull request into develop once every phase closes Merge the delivery’s pull requests only when you press Merge with Claude Code on the finished page Push this PRD’s documents to develop only when you press Continue on the finished page Never deploy or touch other branches");
  });
});

describe("Documents found on a new feature branch with phases closed on the base (AC-FROM-02)", () => {
  it("counts them, marks where Kiln starts and labels Start with that phase", () => {
    const snapshot = builtByHand();
    snapshot.settings.featureBranch = "feature/customer-returns";
    snapshot.documents!.start = { ...snapshot.documents!.start!, from: "new", branches: [], planSource: { kind: "base", branch: "develop", sha: SHA }, repositories: [{ name: "acme-shop", hasBranch: false }] };
    const words = text(html(snapshot));
    expect(words).toContain("Read from develop 3 of 5 phases are already closed on develop. Kiln starts at Phase 3.");
    expect(words).toContain("3 Returns dashboard Next");
    expect(words).toContain("Start at Phase 3 Phases 1, 2a and 2b are closed on develop and won't run.");
  });
});

describe("Documents found on an untouched branch behind its base (AC-FROM-03 row 6, AC-CURRENT-01)", () => {
  it("fixes the worktree it is checked out in, offers to bring it up to date, ticked, and says Start will", () => {
    const page = html(untouchedBehind());
    const words = text(page);
    expect(text(branch(page))).toContain("Worktree ~/work/.worktrees/customer-returns/acme-shop The branch is checked out in this folder, so Kiln works here. It has no uncommitted files.");
    expect(branch(page)).not.toMatch(/<input id="[^"]*-worktree"/);
    expect(words).toContain("This branch is 4 commits behind develop . Bring the branch up to date with develop first Offered because the branch has no commits of its own and nothing uncommitted, so nothing can be lost or overwritten. Kiln does this when you press Start.");
    expect(branch(page)).toMatch(/<input type="checkbox" checked/);
    expect(words).toContain("Read from the latest commit on develop , because the branch is brought up to date first");
    expect(words).toContain("Starting lets Kiln Bring feature/customer-returns up to date with develop , as ticked above Commit and push to feature/customer-returns Open one pull request into develop once every phase closes");
    // The offer follows the line.
    expect(text(branch(page))).toMatch(/never rewrites.*Bring the branch up to date/);
  });

  it("drops the Starting lets Kiln line when the box is unticked", () => {
    const snapshot = untouchedBehind();
    snapshot.documents!.start!.bringUpToDate = false;
    snapshot.documents!.start!.planSource = { kind: "branch", branch: "feature/customer-returns", sha: SHA };
    const words = text(html(snapshot));
    expect(words).not.toContain("as ticked above");
    expect(words).toContain("Read from feature/customer-returns");
  });
});

describe("Documents found with an unavailable existing branch selected (AC-FROM-01)", () => {
  it("still reads Merge into, with the branch's reason under Feature branch", () => {
    const snapshot = builtByHand();
    snapshot.settings.fieldErrors.featureBranch = "That branch is the feature branch of Other returns, which Kiln has started. Choose another branch.";
    snapshot.documents!.start!.repositories = [{ name: "acme-shop", hasBranch: false }];
    const words = text(branch(html(snapshot)));
    expect(words).toMatch(/Feature branch .*Other returns, which Kiln has started\. Choose another branch\. Merge into develop/);
    expect(words).not.toContain("Branch from");
  });
});

describe("Starting lets Kiln with development deployments on (AC-FROM-04)", () => {
  it("names the branch's open pull request beside the early-merge line", () => {
    const snapshot = builtByHand();
    snapshot.settings.developmentDeployments = { enabled: true, targets: [] };
    const words = text(html(snapshot));
    expect(words).toContain("Commit and push to feature/receipts-by-hand Use its open pull request into develop , #48 , for the work that stays open Early merges may happen on approved repository branches; remaining work stays open for review");
  });

  it("names a pull request read that failed, too", () => {
    const snapshot = builtByHand();
    snapshot.settings.developmentDeployments = { enabled: true, targets: [] };
    snapshot.documents!.start!.repositories = [{ name: "acme-shop", hasBranch: true, pullRequest: { unknown: "Kiln couldn't read acme/acme-shop's pull requests: offline" } }];
    expect(text(html(snapshot))).toContain("Use its open pull request into develop , or open one, for the work that stays open. Kiln couldn't read acme/acme-shop's pull requests: offline");
  });
});

describe("one catch-up offer across repositories with different bases (AC-CURRENT-01)", () => {
  it("names each repository's own base", () => {
    const snapshot = untouchedBehind();
    snapshot.feature.multiRepository = true;
    snapshot.documents!.start!.catchUp = { repositories: [
      { name: "acme-shop", branch: "feature/customer-returns", base: "develop", behind: 4 },
      { name: "acme-api", branch: "feature/customer-returns", base: "main", behind: 2 },
    ] };
    const words = text(html(snapshot));
    expect(words).toContain("In acme-shop , the branch is 4 commits behind develop . In acme-api , the branch is 2 commits behind main . Bring the branch up to date with each repository’s base first");
  });

  it("names the one base in the box when every repository shares it", () => {
    const snapshot = untouchedBehind();
    snapshot.feature.multiRepository = true;
    snapshot.documents!.start!.catchUp = { repositories: [
      { name: "acme-shop", branch: "feature/customer-returns", base: "develop", behind: 4 },
      { name: "acme-api", branch: "feature/customer-returns", base: "develop", behind: 2 },
    ] };
    const words = text(html(snapshot));
    expect(words).toContain("In acme-api , the branch is 2 commits behind develop . Bring the branch up to date with develop first");
    expect(words).not.toContain("each repository’s base first");
  });
});

describe("Documents found with several repositories and an unavailable existing branch (AC-FROM-05)", () => {
  it("lists every repository under Merge into, saying which one the branch isn't in yet", () => {
    const snapshot = documentsFoundRepositoriesSnapshot();
    snapshot.settings.fieldErrors.featureBranch = "In returns-api: Its local copy is behind or diverged from origin's. Bring the local branch level with origin first.";
    snapshot.documents!.start = {
      from: "existing", bringUpToDate: true, previewId: "s".repeat(64), branches: [{ name: "feature/customer-returns", available: false }],
      repositories: snapshot.repositories!.map(row => ({ name: row.name, hasBranch: row.name === "returns-api" })), closedCount: 0,
    };
    const section = branch(html(snapshot));
    expect(text(section)).toContain("Merge into, in each repository");
    const row = (name: string) => text(new RegExp(`<li data-repository="${name}"[\\s\\S]*?</li>`).exec(section)![0]);
    expect(row("returns-api")).not.toContain("isn’t here yet");
    expect(row("product")).toContain("The branch isn’t here yet. Kiln cuts it from this base.");
  });
});
