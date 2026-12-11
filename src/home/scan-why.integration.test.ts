// Why each home line is where it is, as the scan reads it from a real repository (Kiln Home Why Is This Here AC-WHY-01,
// AC-WHY-04, AC-WHY-05): an Idle PRD on an unmerged branch with some phases closed, a brief and a planned PRD under Ready
// to start, a brief not committed under Not ready yet, and no reason on a Finished line or one set aside.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type HomeItem, type RepositoryScan } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const line = (scan: RepositoryScan, title: string): HomeItem => { const found = scan.items.find(item => item.title === title); expect(found, `${title} in ${JSON.stringify(scan.items.map(item => item.title))}`).toBeDefined(); return found!; };
const phase = (id: number, closed: boolean) => [`phase-${id}-p${id}.md`, `# Phase ${id}: P${id}\n${closed ? "\n**Closed:** 2026-11-01\n" : ""}`] as const;

// Catches a reason that names the wrong branch, miscounts the Closed lines, says what would move a line in general terms
// rather than in its own names, or that leaks onto lines with no button.
it("gives each line under Idle, Ready to start and Not ready yet the facts its place rests on, in its own names, and none elsewhere (AC-WHY-01, AC-WHY-04, AC-WHY-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "remote", "set-head", "origin", "develop");
  commitFiles(sandbox, repo, "source-material/gift-cards", { "gift-cards-brief.md": "# Brief: Gift cards\n" });
  commitFiles(sandbox, repo, "docs/initiatives/loyalty", {
    "loyalty-initiative-prds.md": "# Loyalty Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Redemption](loyalty-prd-contracts.md#redemption) | None | planned |\n",
    "loyalty-prd-contracts.md": "## Redemption\n\n**PRD directory, when written:** `docs/prds/redemption`\n",
  });
  // Finished: every phase closed and merged.
  commitFiles(sandbox, repo, "docs/prds/saved", { "saved-prd.md": "# PRD: Saved\n", ...Object.fromEntries([phase(1, true)]) });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  // Idle: two of three phases closed on a branch that isn't merged.
  git(sandbox, repo, "switch", "-qc", "feature/returns");
  commitFiles(sandbox, repo, "docs/prds/returns", { "returns-prd.md": "# PRD: Returns\n", ...Object.fromEntries([phase(1, true), phase(2, true), phase(3, false)]) });
  git(sandbox, repo, "switch", "-q", "develop");
  // Not ready yet: a brief only in the checkout.
  mkdirSync(join(repo, "source-material/digest"), { recursive: true });
  writeFileSync(join(repo, "source-material/digest/digest-brief.md"), "# Brief: Digest\n");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }), setAside: { schemaVersion: 1, repositories: {} } });

  const returns = line(scan, "Returns");
  expect(returns.group).toBe("idle");
  expect(returns.why).toMatchObject({ sharedBranch: "develop", changed: returns.lastChanged });
  expect(Number.isNaN(Date.parse(returns.why!.changed!))).toBe(false);
  expect(returns.why!.because).toBe("2 of 3 phases are marked built, and its next step is “Phase 3: P3 (3 of 3)”.");
  expect(returns.why!.facts).toEqual([
    "Its documents are in docs/prds/returns/ on feature/returns.",
    "feature/returns isn't merged into develop.",
    "Phases 1 and 2 each have a Closed line.",
    "Phase 3 doesn't.",
    "No Kiln run is working on it.",
    "Its next step is “Phase 3: P3 (3 of 3)”, with implement-from-requirements.",
  ]);
  expect(returns.why!.move).toBe("Kiln shows it under Finished once phase 3 has a Closed line and feature/returns is merged into develop.");

  const brief = line(scan, "Gift cards");
  expect(brief.group).toBe("ready");
  expect(brief.why).toEqual({
    because: "Kiln found a brief, and no PRD written from it.",
    facts: ["A brief is in source-material/gift-cards/ on develop.", "No PRD, change or initiative folder is named gift-cards, on any branch.", "No Kiln run started from this brief."],
    move: "Kiln stops showing it here once a PRD, change or initiative folder named gift-cards is on any branch, or a Kiln run starts from it.",
    sharedBranch: "develop",
  });

  const planned = line(scan, "Loyalty: Redemption");
  expect(planned.group).toBe("ready");
  expect(planned.why!.facts).toEqual(["docs/initiatives/loyalty/loyalty-initiative-prds.md on develop lists Redemption with the status planned.", "No PRD or change folder is named redemption, on any branch.", "No Kiln run started from it."]);
  expect(planned.why!.move).toBe("Kiln stops showing it here once its row in docs/initiatives/loyalty/loyalty-initiative-prds.md is no longer marked planned, a PRD or change folder named redemption is on any branch, or a Kiln run starts from it.");

  const digest = line(scan, "Digest");
  expect(digest.group).toBe("notReady");
  // The panel's sentence is the line's next step, without the step that moves it up (AC-WHY-04, Not ready yet row).
  expect(digest.nextStep).toMatchObject({ title: "A brief not yet committed on develop. Commit it there and it moves up." });
  expect(digest.why).toEqual({
    because: "A brief not yet committed on develop.",
    facts: ["It's in source-material/digest/.", "A brief is in this checkout or a worktree, not committed on develop."],
    move: "Kiln shows it under Ready to start once the brief is committed on develop.",
    sharedBranch: "develop",
  });

  expect(line(scan, "Saved").group).toBe("finished");
  expect(line(scan, "Saved").why).toBeUndefined();

  // Set aside, the brief has no reason: the group has no button (AC-WHY-01).
  const aside = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }),
    setAside: { schemaVersion: 1, repositories: { [repo]: { "source-material/gift-cards": { at: "2026-12-01T00:00:00Z" } } } } });
  expect([line(aside, "Gift cards").group, line(aside, "Gift cards").why]).toEqual(["setAside", undefined]);
});

// Catches facts that are false for the lines one step from ready and for an Idle PRD the local shared branch hasn't caught up
// with: blaming the list for another file's change, calling a behind branch missing, or looking for a folder Kiln never checks.
it("states true facts for a PRD only origin's shared branch holds, a planned row with no PRD directory, a changed initiative, an unfinished intake and a brief only on origin (AC-WHY-04, AC-WHY-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "remote", "set-head", "origin", "develop");
  const list = (name: string, row: string) => `# ${name} Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [${row}](${name.toLowerCase()}-prd-contracts.md#${row.toLowerCase()}) | None | planned |\n`;
  // A row whose entry names no PRD directory, beside a PRD folder of its name: Kiln matches no folder to it.
  commitFiles(sandbox, repo, "docs/initiatives/loyalty", { "loyalty-initiative-prds.md": list("Loyalty", "Tiers"), "loyalty-prd-contracts.md": "## Tiers\n\nA tier for each spend band.\n" });
  commitFiles(sandbox, repo, "docs/prds/tiers", { "tiers-prd.md": "# PRD: Tiers\n" });
  commitFiles(sandbox, repo, "docs/initiatives/growth", { "growth-initiative-prds.md": list("Growth", "Referrals"), "growth-prd-contracts.md": "## Referrals\n\n**PRD directory, when written:** `docs/prds/referrals`\n" });
  // Only origin's develop holds a PRD and a brief: the local develop is one commit behind.
  commitFiles(sandbox, repo, "docs/prds/behind", { "behind-prd.md": "# PRD: Behind\n" });
  commitFiles(sandbox, repo, "source-material/maps", { "maps-brief.md": "# Brief: Maps\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  git(sandbox, repo, "reset", "-q", "--hard", "HEAD~2");
  // The growth initiative's contracts file changed and isn't committed; its list didn't change.
  writeFileSync(join(repo, "docs/initiatives/growth/growth-prd-contracts.md"), "## Referrals\n\n**PRD directory, when written:** `docs/prds/referrals`\n\nMore.\n");
  // Material brought in, with no intake record written.
  mkdirSync(join(repo, "source-material/locator/received"), { recursive: true });
  writeFileSync(join(repo, "source-material/locator/received/call.txt"), "transcript\n");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }), setAside: { schemaVersion: 1, repositories: {} } });

  const behind = line(scan, "Behind");
  expect([behind.group, behind.branch]).toEqual(["idle", { name: "develop", marks: ["origin_only"] }]);
  expect(behind.why!.facts[0]).toBe("Its documents are in docs/prds/behind/ on origin's develop, and your local develop doesn't have them yet.");

  const tiers = line(scan, "Loyalty: Tiers");
  expect(tiers.group).toBe("ready");
  expect(tiers.why!.facts[1]).toBe("Its entry in the initiative names no PRD directory, so Kiln looks for no PRD folder written from it.");
  expect(tiers.why!.move).toBe("Kiln stops showing it here once its row in docs/initiatives/loyalty/loyalty-initiative-prds.md is no longer marked planned, or a Kiln run starts from it.");

  const referrals = line(scan, "Growth: Referrals");
  expect(referrals.group).toBe("notReady");
  expect(referrals.why!.facts).toEqual(["It's in docs/initiatives/growth/.", "docs/initiatives/growth/growth-initiative-prds.md lists Referrals as planned.", `Files under docs/initiatives/growth/ in the checkout have changes not committed on develop.`]);
  expect(referrals.why!.move).toBe("Kiln shows it under Ready to start once the checkout's copy of docs/initiatives/growth/ is committed on develop.");

  const locator = line(scan, "Locator");
  expect(locator.group).toBe("notReady");
  expect(locator.why!.facts).toContain("Material is brought in under received/, and no intake record is written yet.");
  expect(locator.why!.move).toBe("Kiln shows it under Ready to start once source-material/locator/locator-requirements-intake.md is committed on develop.");

  const maps = line(scan, "Maps");
  expect(maps.group).toBe("notReady");
  expect(maps.why).toMatchObject({ because: "Committed on origin's develop only.", facts: ["It's in source-material/maps/.", "A brief is committed on origin's develop, and your local develop doesn't have it yet."], move: "Kiln shows it under Ready to start once your local develop is brought up to date from origin." });
});

// Catches a reason that calls a branch the shared one where Kiln can't tell it.
it("says Kiln can't tell the shared branch, for material only on disk in such a repository (AC-WHY-04, AC-WHY-05, Not ready yet row)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "branch", "-m", "trunk");
  git(sandbox, repo, "push", "-qu", "origin", "trunk");
  mkdirSync(join(repo, "source-material/digest"), { recursive: true });
  writeFileSync(join(repo, "source-material/digest/digest-brief.md"), "# Brief: Digest\n");
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }), setAside: { schemaVersion: 1, repositories: {} } });
  const digest = line(scan, "Digest");
  expect(digest.why).toEqual({ because: "Kiln can't tell the shared branch.", facts: ["It's in source-material/digest/.", "Kiln can't tell this repository's shared branch, so it can't tell whether this is committed there.", "Kiln found it on trunk."],
    move: "Kiln places it once it can tell the shared branch, after git remote set-head origin --auto." });
});
