import { afterEach, expect, it } from "vitest";
import { commitFiles, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { overviewState, reviewPagesState } from "./git.js";

// Kiln Requirements Stages, "When a technical design overview is stale" (AC-FINAL-01, AC-FINAL-02).
let sandbox: Sandbox;
afterEach(async () => { await sandbox?.cleanup(); });

const dir = "docs/prds/count-boxes";
const review = "count-boxes-stakeholder-review.html";
const overview = "count-boxes-technical-design-overview.html";

it("keeps the overview current until the technical design changes after it, and reads the review pages as stale when either page is", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "acme-shop");
  const context = { git: "git", env: sandbox.env };
  const pages = () => reviewPagesState(context, repo, dir);

  // No overview committed: nothing to keep current, and the pages are as current as the review.
  commitFiles(sandbox, repo, dir, { "count-boxes-prd.md": "# PRD\n", "count-boxes-technical-design.md": "# Design\n", [review]: "<h1>Review</h1>" });
  expect(await overviewState(context, repo, dir)).toBeUndefined();
  expect(await pages()).toMatchObject({ current: true, overview: undefined });

  // An overview committed after the design is current; a file beside it that isn't the design leaves it so.
  commitFiles(sandbox, repo, dir, { [overview]: "<h1>Overview</h1>" });
  commitFiles(sandbox, repo, dir, { "phase-1-return-intake.md": "# Phase 1\n", [review]: "<h1>Review again</h1>" });
  expect(await overviewState(context, repo, dir)).toMatchObject({ current: true, file: `${dir}/${overview}` });
  expect((await pages()).current).toBe(true);

  // The design changes, then the review is refreshed but the overview isn't: the overview alone is stale, naming that commit.
  commitFiles(sandbox, repo, dir, { "count-boxes-technical-design.md": "# Design\nStaff lookup.\n" });
  const designChange = git(sandbox, repo, "rev-parse", "HEAD").trim();
  commitFiles(sandbox, repo, dir, { [review]: "<h1>Review, refreshed</h1>" });
  const stale = await pages();
  expect(stale.review.current).toBe(true);
  expect(stale).toMatchObject({ current: false, stale: { file: `${dir}/${overview}`, changed: designChange } });

  // Refreshing the overview makes both pages current again.
  commitFiles(sandbox, repo, dir, { [overview]: "<h1>Overview, refreshed</h1>" });
  commitFiles(sandbox, repo, dir, { [review]: "<h1>Review, last</h1>" });
  expect((await pages()).current).toBe(true);

  // Content decides, as the method's own check does: a design changed and changed back, or renamed, leaves the overview current.
  commitFiles(sandbox, repo, dir, { "count-boxes-technical-design.md": "# Design\nA passing idea.\n" });
  expect((await overviewState(context, repo, dir))?.current).toBe(false);
  commitFiles(sandbox, repo, dir, { "count-boxes-technical-design.md": "# Design\nStaff lookup.\n" });
  expect((await overviewState(context, repo, dir))?.current).toBe(true);
  git(sandbox, repo, "mv", `${dir}/count-boxes-technical-design.md`, `${dir}/technical-design.md`);
  git(sandbox, repo, "commit", "-qm", "rename the design");
  expect((await overviewState(context, repo, dir))?.current).toBe(true);
  commitFiles(sandbox, repo, dir, { "technical-design.md": "# Design under its older name\n" });
  expect((await overviewState(context, repo, dir))?.current).toBe(false);

  // With both stale, the review is named first.
  commitFiles(sandbox, repo, dir, { "count-boxes-prd.md": "# PRD\nChanged.\n" });
  expect((await pages()).stale?.file).toBe(`${dir}/${review}`);

  // With no design left there is nothing to make the overview from, so nothing waits on it.
  git(sandbox, repo, "rm", "-q", `${dir}/technical-design.md`);
  git(sandbox, repo, "commit", "-qm", "drop the design");
  expect(await overviewState(context, repo, dir)).toBeUndefined();
});
