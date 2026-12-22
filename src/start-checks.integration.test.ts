import { chmodSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findExecutable } from "./platform/helper-process.js";
import { resolvePrdPath, type PrdLocation } from "./prd-location.js";
import { DOCUMENTS_COMMITTED, documentsFound, startCheckDocuments } from "./engine/snapshot.js";
import { displayPath } from "./engine/worktree-setup.js";
import { runStartChecks, startChecksPassed, type Tools } from "./start-checks.js";
import { FOLDER, PHASES, prdDirectoryFiles } from "./test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, git, writeStandIn, type Sandbox } from "./test-support/git-repositories.js";

let sandbox: Sandbox;
let repository: string;
let tools: Tools;
const prdDirectory = `docs/prds/${FOLDER}`;
const GH_AUTH_ARGS = "auth status --hostname github.com";

async function locate(): Promise<PrdLocation> {
  const resolution = await resolvePrdPath(prdDirectory, repository, tools.git, sandbox.env);
  if ("problem" in resolution) throw new Error(resolution.problem);
  return resolution.location;
}
const check = async (overrides: Partial<Tools> = {}) => runStartChecks(await locate(), { ...tools, ...overrides }, sandbox.env);

beforeEach(() => {
  sandbox = createSandbox();
  repository = createRepository(sandbox, "acme-shop", "git@github.com:acme/acme-shop.git");
  commitFiles(sandbox, repository, prdDirectory, prdDirectoryFiles());
  const standIns = join(sandbox.root, "bin");
  tools = { git: findExecutable("git", sandbox.env)!, gh: writeStandIn(standIns, "gh", 0, "", GH_AUTH_ARGS), claude: writeStandIn(standIns, "claude", 0) };
});
afterEach(() => sandbox.cleanup());

describe("runStartChecks", () => {
  it("passes a complete, clean PRD directory and reports what it found", async () => {
    const report = await check();
    expect(report.missingDocuments).toEqual([]);
    expect(report.problems).toEqual([]);
    expect(startChecksPassed(report)).toBe(true);
    expect(report.repositories).toEqual([]);
    expect(report.found).toEqual({ designFile: "technical-design.md", assumptionsFile: "assumptions.md", phaseDocCount: 5 });
    expect(report.plan?.phases.map((phase) => phase.id)).toEqual(["1", "2", "2a", "2b", "3"]);
  });

  it("leaves a cancelled phase document out of the count of phase docs (Kiln Home Next Step AC-READ-01)", async () => {
    const files = prdDirectoryFiles();
    commitFiles(sandbox, repository, prdDirectory, { "phase-2b-store-credit.md": files["phase-2b-store-credit.md"]!.replace(/^(# Phase .*\n)/, "$1**Cancelled:** 2026-12-01\n") });
    const report = await check();
    expect(report.problems).toEqual([]);
    expect(report.found.phaseDocCount).toBe(4);
    expect(report.plan?.phases.map(phase => phase.id)).toEqual(["1", "2", "2a", "3"]);
    // The pre-start Documents found preview counts and lists the same phases.
    const location = await locate();
    const documents = documentsFound(location.prdDirectory, location.folderName, report.plan!, { ...report.found, repositories: report.repositories }, location.repositoryName);
    expect(documents.plan).toMatchObject({ phaseDocCount: 4, leafCount: 3 });
    expect(documents.plan!.phases.map(phase => phase.id)).toEqual(["1", "2", "2a", "3"]);
  });

  it("lists links it won't follow without failing, and passes them to Documents found (Kiln Linked Documents AC-LINK-04)", async () => {
    const files = prdDirectoryFiles(); files["technical-design.md"] += "\n[Event history](../../../billing-service/docs/event-history.md)\n[Retention](../../../billing-service/docs/event-history.md#retention)\n";
    commitFiles(sandbox, repository, prdDirectory, files);
    const report = await check();
    expect(report.problems).toEqual([]);
    expect(startChecksPassed(report)).toBe(true);
    const link = { from: `${prdDirectory}/technical-design.md`, href: "../../../billing-service/docs/event-history.md", target: "billing-service/docs/event-history.md", reason: "not in this repository" };
    expect(report.found.unfollowedLinks).toEqual([link, { ...link, href: `${link.href}#retention` }]);
    const location = await locate();
    const documents = documentsFound(location.prdDirectory, location.folderName, report.plan!, { ...report.found, repositories: report.repositories }, location.repositoryName);
    // Two section links to one missing file are one row on the screen.
    expect(documents.unfollowedLinks).toEqual([{ target: link.target, from: link.from, reason: link.reason }]);
    expect(documents.checks.map(check => check.name)).not.toContain("Linked documents");
  });

  it("still stops on a missing replacement target in the PRD's own documents (AC-LINK-02)", async () => {
    const files = prdDirectoryFiles(); files["technical-design.md"] += "\nReplaces: AC-OLD-01 in `docs/changes/gone/gone-prd.md`\n";
    commitFiles(sandbox, repository, prdDirectory, files);
    const report = await check();
    expect(report.problems).toEqual([`Linked document is missing: docs/changes/gone/gone-prd.md (named on a "Replaces:" or "Superseded by:" line in ${prdDirectory}/technical-design.md). If it is in another repository, name that repository on the line: in the \`<repository>\` repository's \`docs/changes/gone/gone-prd.md\`.`]);
    expect(startChecksPassed(report)).toBe(false);
  });

  it("starts when a replacement target is in another repository the line names, and lists it once for each repository (AC-LINK-02, AC-LINK-04)", async () => {
    const files = prdDirectoryFiles(); files["technical-design.md"] += "\nReplaces in part: AC-OLD-05 in the `billing-service` repository's `docs/event-history.md`\n\nReplaces in part: `ledger` repository, `docs/event-history.md`, §Retries\n";
    commitFiles(sandbox, repository, prdDirectory, files);
    const report = await check();
    expect(report.problems).toEqual([]);
    expect(startChecksPassed(report)).toBe(true);
    const location = await locate();
    const documents = documentsFound(location.prdDirectory, location.folderName, report.plan!, { ...report.found, repositories: report.repositories }, location.repositoryName);
    const row = { target: "docs/event-history.md", from: `${prdDirectory}/technical-design.md` };
    const rows = [{ ...row, reason: "in the billing-service repository" }, { ...row, reason: "in the ledger repository" }];
    expect(documents.unfollowedLinks).toEqual(rows);
    expect(startCheckDocuments(location.prdDirectory, location.folderName, report, location.repositoryName, prdDirectory, false).unfollowedLinks).toEqual(rows);
  });

  it("names each missing document; assumptions are optional", async () => {
    commitFiles(sandbox, repository, prdDirectory, { "notes.md": "keeps the directory\n" });
    for (const name of ["technical-design.md", "assumptions.md", `${FOLDER}-prd.md`, ...Object.keys(PHASES)]) git(sandbox, repository, "rm", "-q", `${prdDirectory}/${name}`);
    git(sandbox, repository, "commit", "-q", "-m", "remove documents");
    const report = await check();
    // With no phase documents the requirements are unfinished, so only the PRD is required (Kiln Requirements Stages AC-BEGIN-04).
    expect(report.missingDocuments).toEqual([{ name: "customer-returns-prd.md", description: "the PRD" }]);
    expect(report.problems).toEqual([]);
    expect(report.found.assumptionsFile).toBeUndefined();
  });

  it("takes the technical design and assumptions under the folder name too", async () => {
    git(sandbox, repository, "mv", `${prdDirectory}/technical-design.md`, `${prdDirectory}/${FOLDER}-technical-design.md`);
    git(sandbox, repository, "mv", `${prdDirectory}/assumptions.md`, `${prdDirectory}/${FOLDER}-assumptions.md`);
    git(sandbox, repository, "commit", "-q", "-m", "name the documents after the folder");
    const report = await check();
    expect(startChecksPassed(report)).toBe(true);
    expect(report.repositories).toEqual([]);
    expect(report.found).toEqual({ designFile: `${FOLDER}-technical-design.md`, assumptionsFile: `${FOLDER}-assumptions.md`, phaseDocCount: 5 });
    const documents = documentsFound(join(repository, prdDirectory), FOLDER, report.plan!, { ...report.found, repositories: report.repositories }, "acme-shop");
    expect(documents.design!.file).toBe(`${FOLDER}-technical-design.md`);
    expect(documents.design!.criteriaCited).toBeGreaterThan(0);
    expect(documents.assumptions?.file).toBe(`${FOLDER}-assumptions.md`);
  });

  it("stops when a document is there under both names, rather than guess which is meant", async () => {
    commitFiles(sandbox, repository, prdDirectory, { [`${FOLDER}-technical-design.md`]: "# An older draft\n" });
    const report = await check();
    expect(report.missingDocuments).toEqual([]);
    expect(report.problems).toEqual([`There are two technical designs, technical-design.md and ${FOLDER}-technical-design.md. Keep one.`]);
    expect(report.found.designFile).toBeUndefined();
  });

  it("reads only <folder name>-prd.md as the PRD, so another *-prd.md doesn't stand in for it", async () => {
    git(sandbox, repository, "mv", `${prdDirectory}/${FOLDER}-prd.md`, `${prdDirectory}/old-name-prd.md`);
    git(sandbox, repository, "commit", "-q", "-m", "rename the PRD");
    expect((await check()).missingDocuments).toEqual([{ name: "customer-returns-prd.md", description: "the PRD" }]);
  });

  it("says nothing about uncommitted changes outside the PRD's folder (AC-DIRTY-02, AC-DIRTY-03)", async () => {
    commitFiles(sandbox, repository, "docs/prds/gift-cards", { "gift-cards-prd.md": "# PRD: Gift cards\n" });
    writeFileSync(join(repository, "README.md"), "changed\n");
    writeFileSync(join(repository, "docs/prds/gift-cards/gift-cards-prd.md"), "# PRD: Gift cards, part-way through an edit\n");
    mkdirSync(join(repository, "src"));
    writeFileSync(join(repository, "src/cart.ts"), "staged\n");
    git(sandbox, repository, "add", "src/cart.ts");
    writeFileSync(join(repository, `${prdDirectory}-notes.md`), "beside the folder, not in it\n");
    const report = await check();
    expect(report.problems).toEqual([]);
    expect(report.uncommitted).toBeUndefined();
    expect(report.committed).toBe("prd-folder");
    const location = await locate();
    const documents = startCheckDocuments(location.prdDirectory, location.folderName, report, "acme-shop", prdDirectory, false);
    expect(documents.checks.map(check => check.name)).toEqual(["Every phase cites its criteria", "Dependencies point backward", DOCUMENTS_COMMITTED]);
    expect(JSON.stringify(documents)).not.toMatch(/README|cart\.ts|gift-cards|notes\.md/);
  });

  it("stops for any uncommitted change in the PRD's folder, naming the folder and its files (AC-DIRTY-01)", async () => {
    const line = (count: string, files: string) => [`${prdDirectory}/ has uncommitted changes in ${count}: ${files}. Commit or discard them.`];
    writeFileSync(join(repository, "README.md"), "changed elsewhere\n");
    writeFileSync(join(repository, prdDirectory, `${FOLDER}-prd.md`), "# PRD: Customer returns, edited\n");
    let report = await check();
    expect(report.problems).toEqual(line("1 file", `${FOLDER}-prd.md`));
    expect(report.uncommitted).toBe(report.problems[0]);
    expect(report.committed).toBeUndefined();
    // Staged, deleted and untracked at any depth, named in order of their path within the folder.
    writeFileSync(join(repository, prdDirectory, "assumptions.md"), "staged\n");
    git(sandbox, repository, "add", `${prdDirectory}/assumptions.md`);
    unlinkSync(join(repository, prdDirectory, "phase-3-returns-dashboard.md"));
    mkdirSync(join(repository, prdDirectory, "mockups"));
    writeFileSync(join(repository, prdDirectory, "mockups", "returns.html"), "new\n");
    report = await check();
    expect(report.problems.at(-1)).toBe(line("4 files", `assumptions.md, ${FOLDER}-prd.md, mockups/returns.html and 1 more`)[0]);
    // Named exactly as they are, spaces and accents included.
    git(sandbox, repository, "reset", "-q", "--hard");
    rmSync(join(repository, prdDirectory, "mockups"), { recursive: true });
    writeFileSync(join(repository, prdDirectory, "résumé notes.md"), "new\n");
    expect((await check()).problems.at(-1)).toBe(line("1 file", "résumé notes.md")[0]);
  });

  it("names a file renamed into, out of or within the PRD's folder by the path inside it (AC-DIRTY-01)", async () => {
    git(sandbox, repository, "mv", "README.md", `${prdDirectory}/readme.md`);
    expect((await check()).problems).toEqual([`${prdDirectory}/ has uncommitted changes in 1 file: readme.md. Commit or discard them.`]);
    git(sandbox, repository, "commit", "-q", "-m", "move the readme in");
    git(sandbox, repository, "mv", `${prdDirectory}/readme.md`, "README.md");
    expect((await check()).problems).toEqual([`${prdDirectory}/ has uncommitted changes in 1 file: readme.md. Commit or discard them.`]);
    git(sandbox, repository, "mv", "README.md", `${prdDirectory}/readme.md`);
    git(sandbox, repository, "mv", `${prdDirectory}/readme.md`, `${prdDirectory}/notes.md`);
    expect((await check()).problems).toEqual([`${prdDirectory}/ has uncommitted changes in 1 file: notes.md. Commit or discard them.`]);
  });

  it("checks the whole worktree at the final review of a requirements run, with today's line and row (AC-DIRTY-04)", async () => {
    const checkout = displayPath((await locate()).checkoutRoot);
    const finalReview = async () => runStartChecks(await locate(), tools, sandbox.env, undefined, { uncommittedScope: "worktree" });
    const clean = await finalReview();
    expect(clean.committed).toBe("worktree");
    const location = await locate();
    expect(startCheckDocuments(location.prdDirectory, location.folderName, clean, "acme-shop", prdDirectory, false).checks.map(check => check.name)).toContain("Working tree is clean");
    writeFileSync(join(repository, "README.md"), "changed\n");
    writeFileSync(join(repository, "new-file.txt"), "new\n");
    expect((await finalReview()).problems).toEqual([`The checkout ${checkout} has uncommitted changes in 2 files: README.md and new-file.txt.`]);
    for (const name of ["a.txt", "b.txt"]) writeFileSync(join(repository, name), "new\n");
    const dirty = await finalReview();
    expect(dirty.problems).toEqual([`The checkout ${checkout} has uncommitted changes in 4 files: README.md, a.txt, b.txt and 1 more.`]);
    expect(dirty.committed).toBeUndefined();
  });

  it("leaves source material and a PRD whose requirements are unfinished to their own folder line, printed once (AC-DIRTY-04)", async () => {
    git(sandbox, repository, "remote", "set-url", "origin", createGithubOrigin(sandbox, "acme", "acme-shop").url);
    for (const name of Object.keys(PHASES)) git(sandbox, repository, "rm", "-q", `${prdDirectory}/${name}`);
    git(sandbox, repository, "commit", "-q", "-m", "requirements not finished");
    const source = "source-material/loyalty";
    commitFiles(sandbox, repository, source, { "loyalty-brief.md": "# Loyalty points: Business Intent\n" });
    git(sandbox, repository, "push", "-qu", "origin", "develop");
    const checkAt = async (path: string) => {
      const resolution = await resolvePrdPath(path, repository, tools.git, sandbox.env);
      if ("problem" in resolution) throw new Error(resolution.problem);
      return runStartChecks(resolution.location, tools, sandbox.env);
    };
    writeFileSync(join(repository, "README.md"), "changed elsewhere\n");
    for (const path of [prdDirectory, source]) {
      const elsewhere = await checkAt(path);
      expect(elsewhere.problems).toEqual([]);
      expect(elsewhere.committed).toBe("prd-folder");
    }
    writeFileSync(join(repository, prdDirectory, "technical-design.md"), "# Technical Design: a draft\n");
    writeFileSync(join(repository, source, "loyalty-brief.md"), "# Loyalty points: an edit\n");
    for (const path of [prdDirectory, source]) {
      const report = await checkAt(path);
      expect(report.problems).toHaveLength(1);
      expect(report.problems[0]).toMatch(new RegExp(`^Commit the changes under ${path} on develop:`));
      expect(report.problems[0]).not.toContain("README");
      expect(report.committed).toBeUndefined();
    }
  });

  it("fails a leaf with no criteria and a dependency on a later phase", async () => {
    commitFiles(sandbox, repository, prdDirectory, {
      "phase-1-return-intake.md": "# Phase 1: Return intake\n\n## Acceptance criteria covered\nTBD\n\n## Phase dependencies\n3 (the dashboard)\n",
    });
    expect((await check()).problems).toEqual([
      "docs/prds/customer-returns/phase-1-return-intake.md cites no acceptance criteria.",
      "phase-1-return-intake.md depends on phase 3, which comes later in the plan.",
    ]);
  });

  it("fails a plan that doesn't read", async () => {
    git(sandbox, repository, "rm", "-q", `${prdDirectory}/phase-2b-store-credit.md`);
    git(sandbox, repository, "commit", "-q", "-m", "remove 2b");
    expect((await check()).problems).toEqual(["phase-2-refunds.md lists 2b, which has no file."]);
  });

  it("fails when a tool is missing or gh isn't signed in", async () => {
    expect((await check({ gh: undefined, claude: undefined })).problems).toEqual(["gh isn't on the PATH."]);
    const signedOut = writeStandIn(join(sandbox.root, "signed-out"), "gh", 1, "You are not logged into any GitHub hosts.", GH_AUTH_ARGS);
    expect((await check({ gh: signedOut })).problems).toEqual(["gh isn't signed in to github.com. Run gh auth login."]);
  });

  // AC-AGENT-05: Node.js and Git below their minimums are start problems; any later version, or
  // one Kiln can't read, is not (AC-AGENT-01).
  it.skipIf(process.platform === "win32")("reports Node.js or Git below its minimum, naming the minimum, and accepts later or unreadable versions", async () => {
    const realGit = tools.git;
    const gitReporting = (output: string) => {
      const path = join(sandbox.root, "bin", `git-${output.replace(/\W/g, "-")}`);
      writeFileSync(path, `#!/bin/sh\nif [ "$1" = "--version" ]; then echo '${output}'; exit 0; fi\nexec '${realGit}' "$@"\n`); chmodSync(path, 0o755);
      return path;
    };
    const old = await runStartChecks(await locate(), { ...tools, git: gitReporting("git version 2.25.1") }, sandbox.env, "22.14.0");
    expect(old.problems).toEqual([
      "Node.js 22.14.0 is older than Kiln supports. Install Node.js 22.15 or later.",
      "Git 2.25.1 is older than Kiln supports. Install Git 2.29 or later.",
    ]);
    for (const [node, output] of [["22.15.0", "git version 2.29.0"], ["26.9.0", "git version 2.50.1 (Apple Git-155)"], ["24.0.0", "git version 2.47.1.windows.2"], ["22.15.0", "git version unknown"]]) {
      expect((await runStartChecks(await locate(), { ...tools, git: gitReporting(output!) }, sandbox.env, node)).problems).toEqual([]);
    }
  });

  it("names a phase document it can't read instead of failing", async () => {
    mkdirSync(join(repository, prdDirectory, "phase-4-folder.md"));
    writeFileSync(join(repository, prdDirectory, "phase-4-folder.md", "x.txt"), "x");
    const problems = (await check()).problems;
    expect(problems[0]).toMatch(/^Couldn't read docs\/prds\/customer-returns\/phase-4-folder\.md: /);
  });

  it("requires origin on GitHub", async () => {
    git(sandbox, repository, "remote", "set-url", "origin", "git@github-work:acme/acme-shop.git");
    expect((await check()).problems).toEqual(["origin isn't on GitHub: git@github-work:acme/acme-shop.git"]);
    git(sandbox, repository, "remote", "remove", "origin");
    expect((await check()).problems).toEqual(["The checkout has no origin remote."]);
  });

  it("reports every failure together", async () => {
    rmSync(join(repository, prdDirectory, "technical-design.md"));
    git(sandbox, repository, "remote", "remove", "origin");
    const report = await check({ claude: undefined });
    expect(report.missingDocuments.map((document) => document.name)).toEqual(["technical-design.md"]);
    expect(report.problems).toEqual([
      `${prdDirectory}/ has uncommitted changes in 1 file: technical-design.md. Commit or discard them.`,
      "The checkout has no origin remote.",
    ]);
  });
});
