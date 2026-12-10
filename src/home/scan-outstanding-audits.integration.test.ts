// Which audits still cover a line's work (Kiln Home Next Step AC-PATH-09, AC-READ-02): after the
// last phase of a plan come the delivery audit, then the test audit; a PRD built whole skips both and
// awaits the merge; only when no audit is left is a line Ready to merge. A run Kiln delivered keeps its
// audits done after a later fix, while the same fix to work built by hand makes the delivery audit
// due again (READ-002). Real repositories, real records, read by the real scan.

import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newPrdRecord } from "../state/new-record.js";
import type { PrdRecord } from "../state/records.js";
import { commitFiles, commitWholePrdAudits, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { METHOD_SKIPS, TURNED_OFF } from "./audits.js";
import { AuditStore } from "../audit/storage.js";
import { statuses } from "../test-support/home-track.js";
import { scanRepository, type HomeItem } from "./scan.js";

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
  // A fix in the labels repository after the audit: it no longer covers the work.
  at("2026-11-04T10:00:00Z");
  commitFile(labels, "src/print.ts", "export const print = 2;\n", "fix(spanning): print the right labels");
  expect(await line("spanning")).toMatchObject({ audits: { delivery: toCome, test: toCome }, nextStep: { title: "Delivery audit" } });
  // A repository Kiln can't find beside this one can't show its baseline: the audit stays outstanding.
  git(sandbox, labels, "reset", "-q", "--hard", "HEAD~1");
  expect(await line("spanning")).toMatchObject({ audits: { delivery: done } });
  renameSync(labels, `${labels}-moved`);
  expect(await line("spanning")).toMatchObject({ audits: { delivery: toCome, test: toCome } });
});
