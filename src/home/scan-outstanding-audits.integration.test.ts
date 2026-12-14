// Which audits still cover a line's work (Kiln Home Next Step AC-PATH-09, AC-READ-02): after the
// last phase of a plan come the delivery audit, then the test audit; a PRD built whole skips both and
// awaits the merge; only when no audit is left is a line Ready to merge. A run Kiln delivered keeps its
// audits done after a later fix, while the same fix to work built by hand makes the delivery audit
// due again (READ-002). Real repositories, real records, read by the real scan.

import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newPrdRecord } from "../state/new-record.js";
import type { PrdRecord } from "../state/records.js";
import { commitFiles, commitWholePrdAudits, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { METHOD_SKIPS, TURNED_OFF } from "./audits.js";
import { AuditStore, hashBytes } from "../audit/storage.js";
import { captureSnapshot } from "../audit/snapshots.js";
import { auditKey, waiveAudit } from "../audit/workflow.js";
import type { AuditActivity, AuditKind } from "../audit/contracts.js";
import { statuses } from "../test-support/home-track.js";
import { scanRepository, type HomeItem } from "./scan.js";
import { handRunStanding } from "./hand-run-standing.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const prd = (title: string) => `# PRD: ${title}\n\n## Summary\n\n${title} work.\n`;
const closed = (id: string) => `# Phase ${id}: Part ${id}\n\n**Closed:** 2026-11-01\n\n## Acceptance criteria covered\nAC-X-0${id}\n`;
const open = (id: string) => `# Phase ${id}: Part ${id}\n\n## Acceptance criteria covered\nAC-X-0${id}\n`;
const toCome = { status: "to_come" };
const done = { status: "done" };

function record(repo: string, path: string, change: (one: PrdRecord) => void): SavedWork {
  const folder = path.split("/").at(-1)!;
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: folder, settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: folder, prdDirectoryFromRoot: path }, undefined) });
  change(one);
  const directory = join(sandbox!.root, "state", folder);
  mkdirSync(directory, { recursive: true });
  return { root: join(sandbox!.root, "state"), directory, record: one, canonical: path, observedAt: new Date().toISOString() };
}

/** A phase's build as the method commits it by hand: its code with its closure line, under the PRD's scope. */
function buildPhase(repo: string, folder: string, id: string, extra: Record<string, string> = {}): void {
  const directory = join(repo, "docs/changes", folder);
  mkdirSync(directory, { recursive: true });
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(directory, `phase-${id}-part.md`), closed(id));
  writeFileSync(join(repo, "src", `${folder}-${id}.ts`), `export const part${id} = ${id};\n`);
  for (const [file, content] of Object.entries(extra)) writeFileSync(join(repo, file), content);
  git(sandbox!, repo, "add", "-A");
  git(sandbox!, repo, "commit", "-q", "-m", `feat(${folder}): build part ${id} (Phase ${id} of ${folder})`);
}

/** A PRD on its own branch, with its plan written on develop first. */
function planned(repo: string, folder: string, ids: string[]): void {
  git(sandbox!, repo, "switch", "-q", "develop");
  commitFiles(sandbox!, repo, `docs/changes/${folder}`, { [`${folder}-prd.md`]: prd(folder), ...Object.fromEntries(ids.map(id => [`phase-${id}-part.md`, open(id)])) });
  git(sandbox!, repo, "commit", "-q", "--allow-empty", "-m", `docs(${folder}): phase plan`);
  git(sandbox!, repo, "switch", "-q", "-c", `feature/${folder}`);
}

function commitFile(repo: string, file: string, content: string, subject: string): void {
  mkdirSync(join(repo, file, ".."), { recursive: true });
  writeFileSync(join(repo, file), content);
  git(sandbox!, repo, "add", "-A");
  git(sandbox!, repo, "commit", "-q", "-m", subject);
}

it("shows the audits that still cover phased work built by hand, and offers the merge only when none is left (AC-PATH-09, AC-READ-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");

  // Every phase built, no audit run: the delivery audit is next.
  planned(repo, "unaudited", ["1", "2"]);
  buildPhase(repo, "unaudited", "1"); buildPhase(repo, "unaudited", "2");
  // A plan of one phase still follows the phased rules.
  planned(repo, "single", ["1"]);
  buildPhase(repo, "single", "1");
  // A clean delivery audit, no test audit yet: the test audit is next.
  planned(repo, "delivered", ["1"]);
  buildPhase(repo, "delivered", "1");
  git(sandbox, repo, "commit", "-q", "--allow-empty", "-m", "docs(delivered): delivery audit complete (whole PRD), every criterion implemented");
  // Both audits done: only the merge is left; a test-only edit afterwards leaves them done.
  planned(repo, "audited", ["1", "2"]);
  buildPhase(repo, "audited", "1"); buildPhase(repo, "audited", "2");
  commitWholePrdAudits(sandbox, repo, "docs/changes/audited");
  commitFile(repo, "src/audited-1.test.ts", "it('works', () => {});\n", "test(audited): cover part 1");
  // Both audits done, then a fix to code the build owns: the delivery audit no longer covers the work.
  planned(repo, "fixed", ["1"]);
  buildPhase(repo, "fixed", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/fixed");
  commitFile(repo, "src/fixed-1.ts", "export const part1 = 2;\n", "fix(fixed): correct part 1");
  // A delivery audit that found a gap and added a completion phase, built since: it no longer covers the work.
  planned(repo, "repaired", ["1"]);
  buildPhase(repo, "repaired", "1");
  commitFile(repo, "docs/changes/repaired/phase-2-part.md", `${open("2")}\n**Added by delivery audit:** 2026-11-02\n`, "docs(repaired): delivery audit complete (whole PRD), 1 criterion incomplete, Phase 2 of repaired added");
  buildPhase(repo, "repaired", "2");
  // Every phase built, then a verdict that found a gap and nothing after it: the delivery audit is still to come.
  planned(repo, "gapped", ["1"]);
  buildPhase(repo, "gapped", "1");
  git(sandbox, repo, "commit", "-q", "--allow-empty", "-m", "docs(gapped): delivery audit complete (whole PRD), 1 criterion incomplete");
  // Both audits done, then develop merged in, bringing a change to a file the build also changed: still only the merge is left.
  const shared = (first: number, last: number) => `export const first = ${first};\n${"\n".repeat(8)}export const last = ${last};\n`;
  git(sandbox, repo, "switch", "-q", "develop");
  commitFile(repo, "src/shared.ts", shared(1, 1), "chore(other): shared file");
  planned(repo, "synced", ["1"]);
  buildPhase(repo, "synced", "1", { "src/shared.ts": shared(2, 1) });
  commitWholePrdAudits(sandbox, repo, "docs/changes/synced");
  git(sandbox, repo, "switch", "-q", "develop");
  commitFile(repo, "src/shared.ts", shared(1, 2), "fix(other): shared change on develop");
  git(sandbox, repo, "switch", "-q", "feature/synced");
  git(sandbox, repo, "merge", "-q", "--no-edit", "develop");
  // Both audits done, then a code fix whose subject mentions the test audit: a fix like any other.
  planned(repo, "refixed", ["1"]);
  buildPhase(repo, "refixed", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/refixed");
  commitFile(repo, "src/refixed-1.ts", "export const part1 = 3;\n", "fix(refixed): correct part 1 found in test audit");
  // A PRD built whole in one session: neither audit runs, and the merge is next.
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "feature/whole");
  commitFiles(sandbox, repo, "docs/changes/whole", { "whole-prd.md": prd("whole").replace("\n\n## Summary", "\n\n**Closed:** 2026-11-01\n\n## Summary") });
  git(sandbox, repo, "switch", "-q", "develop");
  // Built and merged with no audit: Finished, never audited after the fact.
  commitFiles(sandbox, repo, "docs/changes/merged", { "merged-prd.md": prd("merged"), "phase-1-part.md": closed("1") });

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const line = (title: string): HomeItem => { const found = scan.items.find(item => item.title === title); expect(found, title).toBeDefined(); return found!; };

  expect(line("unaudited")).toMatchObject({ group: "idle", audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit", skill: "delivery-audit" } });
  expect(line("single")).toMatchObject({ group: "idle", audits: { delivery: toCome, test: toCome } });
  expect(line("delivered")).toMatchObject({ group: "idle", audits: { delivery: done, test: toCome }, nextStep: { title: "Test audit", skill: "test-audit" } });
  expect(line("audited")).toMatchObject({ group: "needsYou", state: { kind: "ready_to_merge" }, audits: { delivery: done, test: done }, nextStep: { title: "Merge feature/audited into develop", detail: "All 2 phases are built and both audits are done." } });
  expect(line("fixed")).toMatchObject({ group: "idle", audits: { delivery: toCome, test: toCome } });
  expect(line("synced")).toMatchObject({ group: "needsYou", state: { kind: "ready_to_merge" }, audits: { delivery: done, test: done } });
  expect(line("refixed")).toMatchObject({ group: "idle", audits: { delivery: toCome, test: toCome } });
  expect(line("repaired")).toMatchObject({ group: "idle", audits: { delivery: toCome, test: toCome } });
  expect(line("gapped")).toMatchObject({ group: "idle", audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit", skill: "delivery-audit" } });
  expect(line("whole")).toMatchObject({ group: "needsYou", state: { kind: "ready_to_merge" }, audits: { delivery: { status: "skipped", reason: METHOD_SKIPS }, test: { status: "skipped", reason: METHOD_SKIPS } } });
  expect(line("merged").group).toBe("finished");
  expect(line("merged").audits).toBeUndefined();
});

it("keeps a delivered run's audits done after a later fix, where the same fix to work built by hand makes the delivery audit due again (READ-002)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  for (const folder of ["kilnrun", "byhand"]) {
    planned(repo, folder, ["1"]);
    buildPhase(repo, folder, "1");
    if (folder === "byhand") commitWholePrdAudits(sandbox, repo, `docs/changes/${folder}`);
    // A fix pushed after delivery, such as one made while reviewing the pull request.
    commitFile(repo, `src/${folder}-1.ts`, "export const part1 = 2;\n", `fix(${folder}): correct part 1`);
  }
  git(sandbox, repo, "switch", "-q", "develop");
  const delivered = record(repo, "docs/changes/kilnrun", one => { one.startedAt = "2026-11-01T00:00:00Z"; one.completedAt = "2026-11-02T00:00:00Z"; one.settings.featureBranch = "feature/kilnrun"; });

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [delivered], probe: async () => ({ state: "not_running" }) });
  const line = (title: string) => scan.items.find(item => item.where === `docs/changes/${title}/`)!;

  expect(line("kilnrun")).toMatchObject({ group: "needsYou", state: { kind: "ready_to_merge" }, audits: { delivery: done, test: done } });
  expect(line("byhand")).toMatchObject({ group: "idle", audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit", skill: "delivery-audit" } });
});

it("reads a started run's audits from its record: settled in order, turned off in its settings, and reopened by a phase added after delivery (AC-PATH-09)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  for (const folder of ["underway", "testoff", "grown"]) { planned(repo, folder, ["1"]); buildPhase(repo, folder, "1"); }
  // A phase added after the run delivered, built by hand on its branch.
  buildPhase(repo, "grown", "2");
  git(sandbox, repo, "switch", "-q", "develop");
  const audit = (id: string, kind: "delivery_audit" | "test_audit", sequence: number) => ({ activityId: id, sequence, kind, round: 1, continuationIndex: 1, createdAt: "2026-11-02T00:00:00Z", sessionIds: [], reportPath: "", snapshots: [], attempts: [] });
  const base = (folder: string) => (one: PrdRecord) => {
    one.startedAt = "2026-11-01T00:00:00Z"; one.settings.featureBranch = `feature/${folder}`;
    one.plan = [{ id: "1", title: "Part 1", file: "phase-1-part.md", closed: true, repositories: [] }] as unknown as NonNullable<PrdRecord["plan"]>;
    one.phases = { "1": { sessionIds: [], doneAt: "2026-11-01T01:00:00Z" } } as unknown as PrdRecord["phases"];
  };
  // Under way: its delivery audit settled after the last phase, its test audit not run yet.
  const underway = record(repo, "docs/changes/underway", one => {
    base("underway")(one);
    one.completionAudits = { revision: 1, policy: "required", activities: [audit("d1", "delivery_audit", 1)], evidence: [] } as unknown as NonNullable<PrdRecord["completionAudits"]>;
    (one.phases as Record<string, unknown>)["audit-d1"] = { sessionIds: [], doneAt: "2026-11-02T01:00:00Z" };
  });
  // Delivered with its test audit turned off in its settings.
  const testOff = record(repo, "docs/changes/testoff", one => { base("testoff")(one); one.completedAt = "2026-11-03T00:00:00Z"; one.settings.auditLoops = { deliveryLimit: 4, testLimit: 0 }; });
  // Delivered, then a phase the run never planned is added and built.
  const grown = record(repo, "docs/changes/grown", one => { base("grown")(one); one.completedAt = "2026-11-03T00:00:00Z"; });

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [underway, testOff, grown], probe: async () => ({ state: "not_running" }) });
  const line = (title: string) => scan.items.find(item => item.where === `docs/changes/${title}/`)!;

  expect(line("underway")).toMatchObject({ audits: { delivery: done, test: toCome } });
  expect(line("underway").state?.kind).not.toBe("ready_to_merge");
  expect(line("testoff")).toMatchObject({ group: "needsYou", state: { kind: "ready_to_merge" }, audits: { delivery: done, test: { status: "skipped", reason: TURNED_OFF } } });
  expect(line("grown")).toMatchObject({ audits: { delivery: toCome, test: toCome } });
  expect(line("grown").state?.kind).not.toBe("ready_to_merge");
});

// Catches a finished run's record deciding the audits of phases built by hand on another branch after its own merged or was deleted, so a clean
// hand-run delivery verdict is ignored and the delivery audit is named again (AC-PATH-09).
it("reads the audits of phases built by hand after a delivered run's branch merged or was deleted from the repository, not the run's record (AC-PATH-09)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const works: SavedWork[] = [];
  for (const folder of ["resumed", "unchecked", "pruned", "revised", "tested"]) {
    planned(repo, folder, ["1"]);
    buildPhase(repo, folder, "1");
    git(sandbox, repo, "switch", "-q", "develop");
    git(sandbox, repo, "merge", "-q", "--no-ff", "--no-edit", `feature/${folder}`);
    // After the run delivered and merged, a phase is added and built by hand on a branch of its own; or, for revised, the
    // run's phase is changed by hand with no audit, where the record alone would call both audits done.
    git(sandbox, repo, "switch", "-q", "-c", `wt/${folder}`);
    if (folder === "revised") commitFiles(sandbox, repo, `docs/changes/${folder}`, { "phase-1-part.md": `${closed("1")}\nRevised by hand after delivery.\n` });
    else buildPhase(repo, folder, "2");
    if (folder === "tested") commitWholePrdAudits(sandbox, repo, `docs/changes/${folder}`);
    else if (folder !== "unchecked" && folder !== "revised") git(sandbox, repo, "commit", "-q", "--allow-empty", "-m", `docs(${folder}): delivery audit complete (whole PRD), every criterion implemented`);
    git(sandbox, repo, "switch", "-q", "develop");
    // The run's branch deleted after its merge, as a merge's cleanup does.
    if (folder === "pruned") git(sandbox, repo, "branch", "-q", "-D", `feature/${folder}`);
    works.push(record(repo, `docs/changes/${folder}`, one => {
      one.startedAt = "2026-11-01T00:00:00Z"; one.completedAt = "2026-11-02T00:00:00Z"; one.settings.featureBranch = `feature/${folder}`;
      one.plan = [{ id: "1", title: "Part 1", file: "phase-1-part.md", closed: true, repositories: [] }] as unknown as NonNullable<PrdRecord["plan"]>;
      one.phases = { "1": { sessionIds: [], doneAt: "2026-11-01T01:00:00Z" } } as unknown as PrdRecord["phases"];
    }));
  }

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works, probe: async () => ({ state: "not_running" }) });
  const line = (title: string) => scan.items.find(item => item.where === `docs/changes/${title}/`)!;

  expect(line("resumed")).toMatchObject({ group: "idle", branch: { name: "wt/resumed" }, audits: { delivery: done, test: toCome }, nextStep: { title: "Test audit", skill: "test-audit" } });
  expect(line("pruned")).toMatchObject({ group: "idle", branch: { name: "wt/pruned" }, audits: { delivery: done, test: toCome }, nextStep: { title: "Test audit", skill: "test-audit" } });
  expect(line("unchecked")).toMatchObject({ group: "idle", branch: { name: "wt/unchecked" }, audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit", skill: "delivery-audit" } });
  expect(line("revised")).toMatchObject({ group: "idle", branch: { name: "wt/revised" }, audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit", skill: "delivery-audit" } });
  expect(line("tested")).toMatchObject({ group: "needsYou", state: { kind: "ready_to_merge" }, branch: { name: "wt/tested" }, audits: { delivery: done, test: done }, nextStep: { title: "Merge wt/tested into develop" } });
});

// Catches an audit shown done while its last allowed loop is still under way, or after a test audit that changed the
// implementation sent the run back to the delivery audit, and a source-material run whose turned-off audit is drawn to come (AC-PATH-09, AC-PATH-05).
it("shows a run's audit done only once the run will not run it again, and an audit turned off as Skipped on a run from source material (AC-PATH-09)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  for (const folder of ["lastloop", "changed"]) { planned(repo, folder, ["1"]); buildPhase(repo, folder, "1"); }
  git(sandbox, repo, "switch", "-q", "develop");
  const audit = (id: string, kind: "delivery_audit" | "test_audit", sequence: number, acceptedResult?: string) => ({ activityId: id, sequence, kind, round: 1, continuationIndex: 1, createdAt: "2026-11-02T00:00:00Z", sessionIds: [], reportPath: "", snapshots: [], attempts: [], ...(acceptedResult ? { acceptedResult } : {}) });
  const base = (folder: string) => (one: PrdRecord) => {
    one.startedAt = "2026-11-01T00:00:00Z"; one.settings.featureBranch = `feature/${folder}`;
    one.plan = [{ id: "1", title: "Part 1", file: "phase-1-part.md", closed: true, repositories: [] }] as unknown as NonNullable<PrdRecord["plan"]>;
    one.phases = { "1": { sessionIds: [], doneAt: "2026-11-01T01:00:00Z" } } as unknown as PrdRecord["phases"];
  };
  // Its one allowed delivery loop is allocated and still under way: the loop may yet send the run on.
  const lastLoop = record(repo, "docs/changes/lastloop", one => {
    base("lastloop")(one);
    one.settings.auditLoops = { deliveryLimit: 1, testLimit: 4 };
    one.auditLoops = { epochs: [], loops: [{ kind: "delivery", number: 1, startedAt: "2026-11-02T00:00:00Z", activityKey: "audit-d1" }] };
    one.completionAudits = { revision: 1, policy: "required", activities: [audit("d1", "delivery_audit", 1)], evidence: [] } as unknown as NonNullable<PrdRecord["completionAudits"]>;
  });
  // The delivery audit settled, then a test audit settled whose accepted report says it changed the implementation.
  const changed = record(repo, "docs/changes/changed", one => base("changed")(one));
  const report = { schemaVersion: 2, executionId: "e", activityId: "t1", kind: "test_audit", outcome: "passed", summary: "", completionPhases: [], needsYou: [], changedImplementation: true };
  const accepted = new AuditStore(changed.directory).put({ id: "r", activityId: "t1", reportDigest: "", reportBytes: JSON.stringify(report), at: "2026-11-02T03:00:00Z", revision: 1, disposition: "recorded", checks: [], nextAction: "delivery_audit" });
  changed.record.completionAudits = { revision: 1, policy: "required", activities: [audit("d1", "delivery_audit", 1), audit("t1", "test_audit", 2, accepted)], evidence: [] } as unknown as NonNullable<PrdRecord["completionAudits"]>;
  Object.assign(changed.record.phases, { "audit-d1": { sessionIds: [], doneAt: "2026-11-02T01:00:00Z" }, "audit-t1": { sessionIds: [], doneAt: "2026-11-02T03:00:00Z" } });
  // A run started from source material, its PRD not written yet, with its test audit turned off.
  commitFiles(sandbox, repo, "source-material/fresh", { "fresh-brief.md": "# Brief: Fresh\n" });
  const fresh = record(repo, "docs/changes/fresh", one => {
    one.startedAt = "2026-11-01T00:00:00Z"; one.settings.featureBranch = "feature/fresh"; one.settings.auditLoops = { deliveryLimit: 4, testLimit: 0 };
    delete (one as { prdDirectory?: string }).prdDirectory;
    one.origin = { kind: "brief", path: "source-material/fresh", title: "Fresh", files: ["fresh-brief.md"], commit: "", committedAt: "2026-11-01T00:00:00Z" };
  });

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [lastLoop, changed, fresh], probe: async () => ({ state: "not_running" }) });
  const line = (title: string) => scan.items.find(item => item.where === `docs/changes/${title}/`)!;
  expect(line("lastloop")).toMatchObject({ audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit" } });
  // Settled, the last loop is the delivery audit the run won't run again.
  lastLoop.record.phases["audit-d1"] = { sessionIds: [], doneAt: "2026-11-02T01:00:00Z" } as unknown as PrdRecord["phases"][string];
  expect(line("changed")).toMatchObject({ audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit" } });
  const settled = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [lastLoop], probe: async () => ({ state: "not_running" }) });
  expect(settled.items.find(item => item.where === "docs/changes/lastloop/")).toMatchObject({ audits: { delivery: done, test: toCome }, nextStep: { title: "Test audit" } });
  const source = scan.items.find(item => item.where === "source-material/fresh/")!;
  expect(statuses(source)).toMatchObject({ delivery_audit: "to_come", test_audit: "skipped" });
  expect(source.track!.find(stage => stage.key === "audits")!.steps[1]).toMatchObject({ status: "skipped", reason: TURNED_OFF });
});

// Catches a hand-run delivery audit kept current after a later commit adds a file the build's own commits never touched, or after
// a change in another repository the plan's phases name.
it("keeps a hand-run delivery audit current only while nothing it covered changed, its own Markdown included, in any repository the plan names (Phases 8 and 12 of Kiln Home Next Step, AC-PATH-09)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const labels = createRepository(sandbox, "labels", createBareOrigin(sandbox, "labels"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, labels, "push", "-qu", "origin", "develop");
  const at = (when: string) => { sandbox!.env.GIT_COMMITTER_DATE = when; sandbox!.env.GIT_AUTHOR_DATE = when; };
  at("2026-11-01T10:00:00Z");
  // The changelog a note is added to is already on the shared branch: a Markdown file new since the audit is new work.
  commitFile(repo, "CHANGELOG.md", "# Changelog\n", "docs: start the changelog");
  // Audited, then a new source file a refactor added: the audit no longer covers the work.
  planned(repo, "added", ["1"]);
  buildPhase(repo, "added", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/added");
  commitFile(repo, "src/helpers/format.ts", "export const format = String;\n", "refactor(added): pull out a formatter");
  // Audited, then a changelog note before the merge: nothing the build implements changed.
  planned(repo, "noted", ["1"]);
  buildPhase(repo, "noted", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/noted");
  commitFile(repo, "CHANGELOG.md", "# Changelog\n\n- Noted.\n", "docs(noted): changelog entry");
  // Audited, then an edit to a guide its build wrote: Markdown the build changed is part of it (Phase 12 of Kiln Home Next Step).
  planned(repo, "guided", ["1"]);
  buildPhase(repo, "guided", "1", { "README.md": "# Shop\n\nGuided work.\n" });
  commitWholePrdAudits(sandbox, repo, "docs/changes/guided");
  commitFile(repo, "README.md", "# Shop\n\nGuided work, described again.\n", "docs(guided): describe the guided work");
  // Audited, then a new skill reference in Markdown: new work the audit never saw.
  planned(repo, "skilled", ["1"]);
  buildPhase(repo, "skilled", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/skilled");
  commitFile(repo, "skills/labels/references/printing.md", "# Printing\n", "feat(skilled): add the printing reference");
  // A plan whose phase also changes the labels repository, audited after its work there.
  git(sandbox, repo, "switch", "-q", "develop");
  commitFiles(sandbox, repo, "docs/changes/spanning", { "spanning-prd.md": prd("spanning"), "phase-1-part.md": `# Phase 1: Part 1\n\n**Repositories:** acme/labels\n\n## Acceptance criteria covered\nAC-X-01\n` });
  git(sandbox, repo, "commit", "-q", "--allow-empty", "-m", "docs(spanning): phase plan");
  git(sandbox, repo, "switch", "-q", "-c", "feature/spanning");
  git(sandbox, labels, "switch", "-q", "-c", "feature/spanning");
  commitFile(labels, "src/print.ts", "export const print = 1;\n", "feat(spanning): print labels");
  at("2026-11-02T10:00:00Z");
  commitFile(repo, "docs/changes/spanning/phase-1-part.md", `# Phase 1: Part 1\n\n**Closed:** 2026-11-02\n\n**Repositories:** acme/labels\n\n## Acceptance criteria covered\nAC-X-01\n`, "feat(spanning): build part 1 (Phase 1 of spanning)");
  at("2026-11-03T10:00:00Z");
  commitWholePrdAudits(sandbox, repo, "docs/changes/spanning");
  git(sandbox, repo, "switch", "-q", "develop");
  const scanned = async () => (await scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) })).items;
  const line = async (title: string): Promise<HomeItem> => { const found = (await scanned()).find(item => item.title === title); expect(found, title).toBeDefined(); return found!; };

  expect(await line("added")).toMatchObject({ audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit" } });
  expect(await line("noted")).toMatchObject({ group: "needsYou", audits: { delivery: done, test: done } });
  expect(await line("guided")).toMatchObject({ audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit" } });
  expect(await line("skilled")).toMatchObject({ audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit" } });
  expect(await line("spanning")).toMatchObject({ group: "needsYou", audits: { delivery: done, test: done } });
  // Start and Continue pass the commits they read in the other repository; one they couldn't read covers nothing (Kiln Pick Up Work Built by Hand AC-HAND-01).
  const tipOf = (checkout: string, ref: string) => git(sandbox!, checkout, "rev-parse", ref).trim();
  const counted = async (labelsTip?: string) => {
    const read = await handRunStanding({ git: { git: "git", env: sandbox!.env }, cwd: repo, tip: tipOf(repo, "feature/spanning"), directory: "docs/changes/spanning", sharedTips: [tipOf(repo, "develop")], alsoRepositories: ["labels"], branch: "feature/spanning",
      alsoTips: labelsTip ? [{ checkout: labels, tip: labelsTip, baseTips: [tipOf(labels, "develop")] }] : [] });
    return [read.delivery.status, read.test.status];
  };
  const audited = tipOf(labels, "feature/spanning");
  expect(await counted(audited)).toEqual(["done", "done"]);
  expect(await counted()).toEqual(["to_come", "to_come"]);
  // A fix in the labels repository after the audit: it no longer covers the work.
  at("2026-11-04T10:00:00Z");
  commitFile(labels, "src/print.ts", "export const print = 2;\n", "fix(spanning): print the right labels");
  expect(await line("spanning")).toMatchObject({ audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit" } });
  expect(await counted(tipOf(labels, "feature/spanning"))).toEqual(["to_come", "to_come"]);
  // A repository Kiln can't find beside this one can't show its baseline: the audit stays outstanding.
  git(sandbox, labels, "reset", "-q", "--hard", "HEAD~1");
  expect(await line("spanning")).toMatchObject({ audits: { delivery: done } });
  renameSync(labels, `${labels}-moved`);
  expect(await line("spanning")).toMatchObject({ audits: { delivery: toCome, test: toCome } });
});

// Catches a hand-run audit kept done after the PRD or a phase document changed, after a phase was added and built, or with a
// test audit that isn't Done or predates the newest verdict; and a run's audits marked complete with no report shown to come.
it("keeps a hand-run audit done only while its verdict and a later Done test audit cover the plan and documents as they stand (AC-PATH-09)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const verdict = (folder: string) => git(sandbox!, repo, "commit", "-q", "--allow-empty", "-m", `docs(${folder}): delivery audit complete (whole PRD), every criterion implemented`);
  // Audited, then the PRD's criteria edited: the audits no longer cover the requirements.
  planned(repo, "reworded", ["1"]);
  buildPhase(repo, "reworded", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/reworded");
  commitFile(repo, "docs/changes/reworded/reworded-prd.md", `${prd("reworded")}\nA criterion said again.\n`, "docs(reworded): restate a criterion");
  // Audited, then a phase document edited.
  planned(repo, "rephased", ["1"]);
  buildPhase(repo, "rephased", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/rephased");
  commitFile(repo, "docs/changes/rephased/phase-1-part.md", `${closed("1")}\nOne more note.\n`, "docs(rephased): note on part 1");
  // Audited, then a phase added and built.
  planned(repo, "extended", ["1"]);
  buildPhase(repo, "extended", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/extended");
  buildPhase(repo, "extended", "2");
  // A clean verdict, then a test audit whose Status is not Done: the test audit is still to come.
  planned(repo, "testing", ["1"]);
  buildPhase(repo, "testing", "1");
  verdict("testing");
  commitFile(repo, "docs/changes/testing/test-audit.md", "# Test audit\n\n**Status:** 2 to fix (AC-X-01, AC-X-02)\n", "docs(testing): test audit complete (whole PRD), 2 criteria below Adequate");
  // Both audits done, then a newer clean verdict: the Done test audit predates it.
  planned(repo, "reverdict", ["1"]);
  buildPhase(repo, "reverdict", "1");
  commitWholePrdAudits(sandbox, repo, "docs/changes/reverdict");
  verdict("reverdict");
  git(sandbox, repo, "switch", "-q", "develop");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [], probe: async () => ({ state: "not_running" }) });
  const line = (title: string): HomeItem => { const found = scan.items.find(item => item.title === title); expect(found, title).toBeDefined(); return found!; };
  for (const title of ["reworded", "rephased", "extended"]) expect(line(title), title).toMatchObject({ group: "idle", audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit", skill: "delivery-audit" } });
  for (const title of ["testing", "reverdict"]) expect(line(title), title).toMatchObject({ group: "idle", audits: { delivery: done, test: toCome }, nextStep: { title: "Test audit", skill: "test-audit" } });
});

it("shows a run's delivery and test audits done once each is marked complete, with no report (AC-PATH-09, AC-WAIVE-12)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  planned(repo, "waived", ["1"]);
  commitFile(repo, "docs/changes/waived/waived-prd.md", `${prd("waived")}\n## Acceptance Criteria\n- [ ] **AC-X-01 — Part 1.** Part 1 is built.\n`, "docs(waived): criteria");
  buildPhase(repo, "waived", "1");
  const directory = "docs/changes/waived";
  const saved = record(repo, directory, one => {
    one.startedAt = new Date(Date.now() - 60_000).toISOString(); one.setupCompletedAt = one.startedAt;
    one.settings.featureBranch = "feature/waived"; one.settings.worktreePath = repo;
    one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, github: "acme/shop", baseBranch: "develop", worktreePath: repo, setupCompletedAt: one.startedAt }] as PrdRecord["repositories"];
    one.plan = [{ id: "1", title: "Part 1", file: "phase-1-part.md", closed: true, repositories: [] }] as unknown as NonNullable<PrdRecord["plan"]>;
    one.phases = { "1": { sessionIds: [], doneAt: new Date(Date.now() - 30_000).toISOString() } } as unknown as PrdRecord["phases"];
  });
  const context = { record: saved.record, stateDirectory: saved.directory, git: { git: "git", env: sandbox.env }, signal: AbortSignal.timeout(60_000) };
  const store = new AuditStore(saved.directory);
  const markedComplete = async (kind: AuditKind): Promise<void> => {
    const activities = saved.record.completionAudits!.activities;
    const activity: AuditActivity = { activityId: randomUUID(), sequence: activities.length + 1, kind, round: 1, continuationIndex: 1, createdAt: new Date().toISOString(), sessionIds: [], reportPath: "", skill: { name: kind, path: "/fixture/SKILL.md", digest: hashBytes("fixture") }, snapshots: [], attempts: [] };
    activity.reportPath = `${directory}/kiln-audit-${activity.activityId}.json`;
    activities.push(activity);
    saved.record.phases[auditKey(activity)] = { sessionIds: [], finishedByPerson: false, repositories: {} } as unknown as PrdRecord["phases"][string];
    activity.snapshots.push(store.put(await captureSnapshot({ ...context, activity, now: new Date().toISOString() })));
    // Mark complete with no report submitted: it counts as passed, the test audit as having changed only tests.
    expect(waiveAudit(saved.directory, activity, { waiverId: randomUUID(), snapshot: await captureSnapshot({ ...context, activity, now: new Date().toISOString() }) })).toMatchObject({ report: "none", countedOutcome: "passed" });
    saved.record.phases[auditKey(activity)]!.doneAt = new Date().toISOString();
  };
  await markedComplete("delivery_audit");
  await markedComplete("test_audit");

  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [saved], probe: async () => ({ state: "not_running" }) });
  expect(scan.items.find(item => item.where === `${directory}/`)).toMatchObject({ audits: { delivery: done, test: done } });
});

// Catches a delivery audit whose loops ran out shown to come because its last loop did not pass (AC-PATH-09, AC-LAST-03).
it("shows a run's delivery audit done once its loops ran out, its last loop settled without passing, and to come while a loop is left", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  for (const folder of ["ranout", "again"]) { planned(repo, folder, ["1"]); buildPhase(repo, folder, "1"); }
  git(sandbox, repo, "switch", "-q", "develop");
  const run = (folder: string, deliveryLimit: number) => {
    const saved = record(repo, `docs/changes/${folder}`, one => {
      one.startedAt = "2026-11-01T00:00:00Z"; one.settings.featureBranch = `feature/${folder}`;
      one.settings.auditLoops = { deliveryLimit, testLimit: 4 };
      one.plan = [{ id: "1", title: "Part 1", file: "phase-1-part.md", closed: true, repositories: [] }] as unknown as NonNullable<PrdRecord["plan"]>;
      one.phases = { "1": { sessionIds: [], doneAt: "2026-11-01T01:00:00Z" }, "audit-d1": { sessionIds: [], doneAt: "2026-11-02T01:00:00Z" } } as unknown as PrdRecord["phases"];
      one.auditLoops = { epochs: [], loops: [{ kind: "delivery", number: 1, startedAt: "2026-11-02T00:00:00Z", activityKey: "audit-d1" }] };
    });
    // The one loop's accepted report needs a person: it did not pass.
    const report = { schemaVersion: 2, executionId: "e", activityId: "d1", kind: "delivery_audit", outcome: "needs_you", summary: "", completionPhases: [], needsYou: [] };
    const accepted = new AuditStore(saved.directory).put({ id: "r", activityId: "d1", reportDigest: "", reportBytes: JSON.stringify(report), at: "2026-11-02T01:00:00Z", revision: 1, disposition: "recorded", checks: [], nextAction: "stop" });
    saved.record.completionAudits = { revision: 1, policy: "required", activities: [{ activityId: "d1", sequence: 1, kind: "delivery_audit", round: 1, continuationIndex: 1, createdAt: "2026-11-02T00:00:00Z", sessionIds: [], reportPath: "", snapshots: [], attempts: [], acceptedResult: accepted }], evidence: [] } as unknown as NonNullable<PrdRecord["completionAudits"]>;
    return saved;
  };
  const scan = await scanRepository({ git: { git: "git", env: sandbox.env }, repository: { name: "shop", path: repo }, works: [run("ranout", 1), run("again", 4)], probe: async () => ({ state: "not_running" }) });
  const line = (title: string) => scan.items.find(item => item.where === `docs/changes/${title}/`)!;
  expect(line("ranout")).toMatchObject({ audits: { delivery: done, test: toCome }, nextStep: { title: "Test audit" } });
  expect(line("again")).toMatchObject({ audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit" } });
});

// Catches a test audit whose loops ran out shown to come because its last loop did not pass (AC-PATH-09, AC-LAST-03).
it("shows a run's test audit done once its loops ran out, its last loop settled without passing, and to come while a loop is left", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const run = async (folder: string, testLimit: number): Promise<SavedWork> => {
    planned(repo, folder, ["1"]);
    commitFile(repo, `docs/changes/${folder}/${folder}-prd.md`, `${prd(folder)}\n## Acceptance Criteria\n- [ ] **AC-X-01 — Part 1.** Part 1 is built.\n`, `docs(${folder}): criteria`);
    buildPhase(repo, folder, "1");
    const directory = `docs/changes/${folder}`;
    const saved = record(repo, directory, one => {
      one.startedAt = new Date(Date.now() - 60_000).toISOString(); one.setupCompletedAt = one.startedAt;
      one.settings.featureBranch = `feature/${folder}`; one.settings.worktreePath = repo;
      one.settings.auditLoops = { deliveryLimit: 4, testLimit };
      one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, github: "acme/shop", baseBranch: "develop", worktreePath: repo, setupCompletedAt: one.startedAt }] as PrdRecord["repositories"];
      one.plan = [{ id: "1", title: "Part 1", file: "phase-1-part.md", closed: true, repositories: [] }] as unknown as NonNullable<PrdRecord["plan"]>;
      one.phases = { "1": { sessionIds: [], doneAt: new Date(Date.now() - 30_000).toISOString() } } as unknown as PrdRecord["phases"];
    });
    const context = { record: saved.record, stateDirectory: saved.directory, git: { git: "git", env: sandbox!.env }, signal: AbortSignal.timeout(60_000) };
    const store = new AuditStore(saved.directory);
    const activities = saved.record.completionAudits!.activities;
    const settle = async (kind: AuditKind, outcome: string): Promise<void> => {
      const activity: AuditActivity = { activityId: randomUUID(), sequence: activities.length + 1, kind, round: 1, continuationIndex: 1, createdAt: new Date().toISOString(), sessionIds: [], reportPath: "", skill: { name: kind, path: "/fixture/SKILL.md", digest: hashBytes("fixture") }, snapshots: [], attempts: [] };
      activity.reportPath = `${directory}/kiln-audit-${activity.activityId}.json`;
      activities.push(activity);
      saved.record.phases[auditKey(activity)] = { sessionIds: [], finishedByPerson: false, repositories: {} } as unknown as PrdRecord["phases"][string];
      activity.snapshots.push(store.put(await captureSnapshot({ ...context, activity, now: new Date().toISOString() })));
      // The report committed on the build's branch, as the audit session leaves it, then accepted at the work as it stands.
      const bytes = JSON.stringify({ schemaVersion: 2, executionId: saved.record.executionId, activityId: activity.activityId, kind, outcome, summary: "", completionPhases: [], needsYou: [], ...(kind === "test_audit" ? { changedImplementation: false } : {}) });
      commitFile(repo, activity.reportPath, bytes, `docs(${folder}): ${kind === "delivery_audit" ? "delivery" : "test"} audit report`);
      const snapshot = await captureSnapshot({ ...context, activity, now: new Date().toISOString() });
      activity.snapshots.push(store.put(snapshot));
      activity.acceptedResult = store.put({ id: randomUUID(), activityId: activity.activityId, reportDigest: hashBytes(bytes), reportBytes: bytes, at: new Date().toISOString(), revision: 1, disposition: "recorded", checks: [], snapshotId: snapshot.id, nextAction: "stop" });
      saved.record.phases[auditKey(activity)]!.doneAt = new Date().toISOString();
      saved.record.auditLoops = { epochs: [], loops: [...(saved.record.auditLoops?.loops ?? []), { kind: kind === "delivery_audit" ? "delivery" : "test", number: 1, startedAt: activity.createdAt, activityKey: auditKey(activity) }] } as unknown as NonNullable<PrdRecord["auditLoops"]>;
    };
    await settle("delivery_audit", "passed");
    // The one test loop's accepted report needs a person: it did not pass.
    await settle("test_audit", "needs_you");
    return saved;
  };
  // Each run's worktree is the checkout, on its own branch, while it is scanned.
  const line = async (title: string, testLimit: number) => {
    const work = await run(title, testLimit);
    const scan = await scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: [work], probe: async () => ({ state: "not_running" }) });
    return scan.items.find(item => item.where === `docs/changes/${title}/`)!;
  };
  expect(await line("testsout", 1)).toMatchObject({ audits: { delivery: done, test: done } });
  expect(await line("testsagain", 4)).toMatchObject({ audits: { delivery: done, test: toCome }, nextStep: { title: "Test audit" } });
});
