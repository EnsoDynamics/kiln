// The three PRDs the owner found wrong are listed as finished (Kiln Home Next Step AC-READ-03): this repository's own
// documents for Kiln Phase Progress Steps, Kiln Start Uncommitted Files and Kiln Continue Added Phases, copied as they
// stand into a real repository and read by the real scan, so losing a restored Closed line or the cancelled phase is
// noticed without a full-depth checkout of Kiln's own history.

import { copyFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { createGithubOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { prdClosed, prdClosedReference } from "./prd-facts.js";
import { scanRepository } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const changes = fileURLToPath(new URL("../../docs/changes/", import.meta.url));
const PRDS = ["kiln-phase-progress-steps", "kiln-start-uncommitted-files", "kiln-continue-added-phases"];
const prdOf = (name: string) => readFileSync(join(changes, name, `${name}-prd.md`), "utf8");

// Catches either restored Closed line dropped or moved below the Summary, its link to the commit the build landed with
// lost, and Kiln Continue Added Phases listed anywhere but Finished or counted without its one cancelled phase.
it("lists this repository's three repaired PRDs under Finished: two built whole, one with a phase cancelled (AC-READ-03)", async () => {
  expect(prdClosed(prdOf("kiln-phase-progress-steps"))).toBe(true);
  expect(prdClosedReference(prdOf("kiln-phase-progress-steps"))).toBe("82fa8c4d");
  expect(prdClosed(prdOf("kiln-start-uncommitted-files"))).toBe(true);
  expect(prdClosedReference(prdOf("kiln-start-uncommitted-files"))).toBe("361d5412");

  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "kiln");
  const repo = createRepository(sandbox, "kiln", origin.url);
  for (const name of PRDS) {
    const target = join(repo, "docs/changes", name);
    mkdirSync(target, { recursive: true });
    for (const file of readdirSync(join(changes, name)).filter(file => file.endsWith(".md"))) copyFileSync(join(changes, name, file), join(target, file));
  }
  git(sandbox, repo, "add", "-A");
  git(sandbox, repo, "commit", "-q", "-m", "docs: the three PRDs as they stand");
  git(sandbox, repo, "push", "-qu", "origin", "develop");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "kiln", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const line = (name: string) => { const found = scan.items.find(item => item.where === `docs/changes/${name}/`); expect(found, name).toBeDefined(); return found!; };

  expect(line("kiln-phase-progress-steps")).toMatchObject({ group: "finished", finished: { build: "whole", phases: 0 } });
  expect(line("kiln-start-uncommitted-files")).toMatchObject({ group: "finished", finished: { build: "whole", phases: 0 } });
  // Its eleven phases built, the split records not counted, and the twelfth cancelled.
  expect(line("kiln-continue-added-phases")).toMatchObject({ group: "finished", finished: { build: "phased", phases: 11, cancelled: 1 } });
});
