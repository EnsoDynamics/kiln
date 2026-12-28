import { recoveryRequest } from "../test-support/phase-recovery-request.js";
/** Real Git/atomic state plus the live loopback API; provider activation is also proved by the kept live runner. */
import { afterEach, describe, expect, it } from "vitest";
import { holding } from "../test-support/holds.js";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHarness, landingSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { SCHEMA_VERSION, readPrdRecord, writePrdRecord } from "../state/records.js";
import { createGithubOrigin, createRepository, git } from "../test-support/git-repositories.js";
import { documentsDigest, finishedWhileOff, owesDevelopmentEvidence } from "./development-delivery.js";
import { buildSnapshot } from "./snapshot.js";
import { workInstructions } from "./terminal-view.js";
let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });
const target = { repository: "github.com/acme/acme-shop", baseBranch: "develop", environment: "test-development" };
const candidates = [{ target, confirmedTarget: target, confirmedNonProduction: true }];
async function stopped() {
  h = await createHarness({ sessions: [{ actions: [] }] }); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); return h;
}
const grant = (h: Harness, override: Record<string, unknown> = {}) => h.engine.authorizeDevelopmentTarget({ executionId: h.engine.record.executionId, authorizationRevision: h.engine.record.developmentAuthorization!.revision, target, confirmedNonProduction: true, ...override });
describe("PRD-scoped early-merge choices", () => {
  it("starts with one option and no target selections, keeps new PRDs restricted and writes no preferences", async () => {
    h = await createHarness({ sessions: [{ actions: [] }], extraFolders: ["another-project"] });
    const branch = { repository: target.repository, baseBranch: target.baseBranch };
    const choices = { enabled: true, targets: [] };
    const accepted = { enabled: true, targets: [{ target: branch }] };
    const path = join(dirname(h.stateDirectory), "development-deployment-preferences.json");
    expect(await h.engine.changeSettings({ developmentDeployments: choices })).toEqual({ ok: true });
    expect(readPrdRecord(h.stateDirectory)!.settings.developmentDeployments).toEqual(choices);
    expect(existsSync(path)).toBe(false);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true }); await h.engine.settled();
    expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: true, grants: [{ target: branch }] });
    const authority = structuredClone(h.engine.record.developmentAuthorization);
    const other = await h.engineFor("another-project");
    expect(other.record.settings.developmentDeployments).toEqual({ enabled: false, targets: [] });
    expect(other.record.developmentAuthorization).toMatchObject({ enabled: false, grants: [] });
    expect(buildSnapshot(other)).not.toHaveProperty("savedDevelopmentTargets");
    expect(await other.changeSettings({ developmentDeployments: { enabled: false, targets: [] } })).toEqual({ ok: true });
    const reopened = h.reopenFromDisk(); await reopened.refreshAgents();
    expect(reopened.record.developmentAuthorization).toEqual(authority);
    expect(reopened.record.settings.developmentDeployments).toEqual(accepted);
    expect(existsSync(path)).toBe(false);
  });
  it("ends both permissions on a saved base change even when combined with a grant, without reviving either on a change back", async () => {
    h = await createHarness({ sessions: [] });
    const { engine } = h;
    git(h.sandbox, h.repository, "push", "-q", "origin", "develop:release");
    expect(await engine.changeSettings({ autoMerge: true, developmentDeployments: { enabled: true, targets: [] } })).toMatchObject({ ok: true });
    expect(await engine.changeSettings({ baseBranch: "develop" })).toEqual({ ok: true });
    expect(engine.mergeBranches()[0]!.covered).toBe(true);
    expect(await engine.changeSettings({ baseBranch: "release" })).toMatchObject({ ended: ["merge_automatically", "early_merges"] });
    // A Yes to the question from before the change allows neither, and one that comes with a change ends with it (Kiln Start the Build Repositories AC-MERGE-02).
    const [asked, now] = ["develop", "release"].map(baseBranch => [{ repository: target.repository, baseBranch }]);
    expect(await engine.changeSettings({ autoMerge: true, autoMergeTargets: asked! })).toMatchObject({ ok: false, status: 409 });
    expect(await engine.changeSettings({ earlyMerges: true, earlyMergeTargets: asked! })).toMatchObject({ ok: false, status: 409 });
    expect(await engine.changeSettings({ autoMerge: true, autoMergeTargets: now!, baseBranch: "develop" })).toMatchObject({ ok: true, ended: ["merge_automatically"] });
    expect(await engine.changeSettings({ baseBranch: "release" })).toEqual({ ok: true });
    expect(engine.record.settings).toMatchObject({ autoMerge: false, developmentDeployments: { enabled: false } });
    const notices = () => buildSnapshot(engine).settingsRows.rows.filter(row => row.endedBy).map(row => [row.key, row.endedBy]);
    expect(notices()).toEqual([["pull_request", { branch: "release" }], ["early_merges", { branch: "release" }]]);
    expect(await engine.changeSettings({ baseBranch: "develop" })).toEqual({ ok: true });
    expect(engine.mergeBranches()[0]!.covered).toBe(false);
    expect(notices()).toEqual([["pull_request", { branch: "develop" }], ["early_merges", { branch: "develop" }]]);
    // The line goes once the person chooses either value.
    expect(await engine.changeSettings({ autoMerge: false })).toEqual({ ok: true });
    expect(notices()).toEqual([["early_merges", { branch: "develop" }]]);
    expect(engine.record.settings.autoMerge).toBe(false);
    expect(await engine.changeSettings({ baseBranch: "release", autoMerge: true, earlyMerges: true })).toMatchObject({ ended: ["merge_automatically", "early_merges"] });
    expect(await engine.changeSettings({ earlyMerges: true, autoMerge: true })).toMatchObject({ ok: true });
    expect(notices()).toEqual([]);
    expect(engine.mergeBranches()).toMatchObject([{ target: { baseBranch: "release" }, covered: true }]);
    const legacy = { enabled: true, targets: [] };
    expect(await engine.changeSettings({ baseBranch: "develop", autoMerge: true, developmentDeployments: legacy })).toMatchObject({ ended: ["merge_automatically", "early_merges"] });
    expect(engine.mergeBranches()).toMatchObject([{ target: { baseBranch: "develop" }, covered: false }]);
  });

  it("preserves a legacy repository subset and every environment on its branch", async () => {
    const named: { name: string; mainCheckoutPath: string; github: string }[] = [];
    h = await createHarness({ sessions: [{ actions: [] }], engineOptions: { namedRepositories: named } });
    const origin = createGithubOrigin(h.sandbox, "acme", "returns-extra");
    const checkout = createRepository(h.sandbox, "returns-extra", origin.url);
    git(h.sandbox, checkout, "push", "origin", "develop");
    h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
    named.push({ name: "returns-extra", mainCheckoutPath: checkout, github: "acme/returns-extra" });
    h.engine = h.reopen(); await h.engine.refreshAgents();
    // A first choice where Kiln filled nothing in ends no permission (Kiln Start the Build Repositories AC-MERGE-02).
    expect(h.engine.record.settings.bases["returns-extra"]).toBeUndefined();
    expect(await h.engine.changeSettings({ autoMerge: true })).toEqual({ ok: true });
    expect(await h.engine.changeSettings({ bases: { "returns-extra": "develop" } })).toEqual({ ok: true });
    expect(h.engine.record.settings.autoMerge).toBe(true);
    expect(await h.engine.changeSettings({ autoMerge: false })).toEqual({ ok: true });
    // Agreed for a repository the plan then stops naming: the next check of the page drops it, so the start isn't refused over it (Kiln Follow Your Run UI AC-START-07).
    expect(await h.engine.changeSettings({ earlyMerges: true, earlyMergeTargets: h.engine.mergeBranches().map(one => one.target!) })).toEqual({ ok: true });
    const extra = named.pop()!;
    expect(await h.engine.checkStartAgain()).toEqual({ ok: true });
    expect(h.engine.record.settings.developmentDeployments).toEqual({ enabled: true, targets: [{ target: { repository: target.repository, baseBranch: "develop" } }] });
    named.push(extra);
    const environments = [target, { ...target, environment: "second-development" }];
    const choices = { enabled: true, targets: environments.map(target => ({ target, confirmedTarget: target, confirmedNonProduction: true })) };
    expect(await h.engine.changeSettings({ developmentDeployments: choices })).toEqual({ ok: true });
    // The question that lets Kiln merge names every repository and its branch, with what this older choice covers (Kiln Follow Your Run UI AC-SETTINGS-04).
    const merges = (setUp: boolean) => [{ label: "acme-shop", target: { repository: target.repository, baseBranch: "develop" }, covered: true, setUp }, { label: "returns-extra", target: { repository: "github.com/acme/returns-extra", baseBranch: "develop" }, covered: false, setUp }];
    expect(h.engine.mergeBranches()).toEqual(merges(false));
    // While Kiln sets the run up the same branches are named as agreed, for the start card's line and the Settings tab (Kiln Follow Your Run UI AC-START-04).
    const during: string[][] = [];
    const off = h.engine.onChange(() => {
      const { startedAt, setupCompletedAt } = h!.engine.record;
      if (startedAt !== undefined && setupCompletedAt === undefined) during.push(buildSnapshot(h!.engine).settingsRows.mergeBranches.map(one => `${one.label} ${one.covered}`));
    });
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    off();
    expect(during.length).toBeGreaterThan(0);
    expect(during).toEqual(during.map(() => ["acme-shop true", "returns-extra false"]));
    await h.engine.settled();
    expect(h.engine.mergeBranches()).toEqual(merges(true));
    expect(h.engine.record.repositories.find(repo => repo.name === "returns-extra")?.setupCompletedAt).toBeDefined();
    expect(h.engine.record.settings.developmentDeployments).toEqual(choices);
    expect(h.engine.record.developmentAuthorization?.grants.map(grant => grant.target)).toEqual(environments);
    const reopened = h.reopenFromDisk(); await reopened.refreshAgents();
    expect(reopened.record.developmentAuthorization?.grants.map(grant => grant.target)).toEqual(environments);
  });
  it("ignores obsolete preference files, including corrupt contents, for every new PRD", async () => {
    h = await createHarness({ sessions: [], extraFolders: ["other", "third"] });
    const path = join(dirname(h.stateDirectory), "development-deployment-preferences.json");
    const group = { repository: "github.com/acme/acme-shop", mainCheckoutPath: h.repository };
    const prior = JSON.stringify({ schemaVersion: 2, groups: { [JSON.stringify([group.repository, group.mainCheckoutPath])]: { group, revision: 1, enabled: true, targets: [target] } } });
    for (const [folder, contents] of [["other", prior], ["third", "invalid obsolete preferences"]]) {
      writeFileSync(path, contents!);
      const other = await h.engineFor(folder!);
      expect(other.record.settings.developmentDeployments).toEqual({ enabled: false, targets: [] });
      expect(buildSnapshot(other)).not.toHaveProperty("savedDevelopmentTargets");
      expect(await other.changeSettings({ developmentDeployments: { enabled: false, targets: [] } })).toEqual({ ok: true });
      expect(readFileSync(path, "utf8")).toBe(contents);
    }
  });
  it.each([false, true])("discards retired metadata without changing effective scope after Start=%s", async started => {
    h = await createHarness({ sessions: [{ actions: [] }] });
    expect(await h.engine.changeSettings({ developmentDeployments: { enabled: true, targets: candidates } })).toEqual({ ok: true });
    if (started) {
      expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
      await h.engine.settled();
      expect(h.engine.record.startedAt).toBeDefined();
      expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: true, grants: [{ target, source: "start" }] });
    }
    const before = structuredClone(h.engine.record);
    const legacy = structuredClone(before);
    Object.assign(legacy.settings.developmentDeployments!, { rememberForPrdRepository: true, useSavedTargetsForThisPrd: true, preferenceRevision: 7 });
    writeFileSync(join(h.stateDirectory, "prd.json"), JSON.stringify(legacy));
    const reopened = h.reopenFromDisk(); await reopened.refreshAgents();
    expect(reopened.record.settings.developmentDeployments).toEqual(before.settings.developmentDeployments);
    expect(reopened.record.developmentAuthorization).toEqual(before.developmentAuthorization);
    expect(reopened.record.developmentDelivery).toEqual(before.developmentDelivery);
    expect(reopened.record.phases).toEqual(before.phases);
    expect(buildSnapshot(reopened)).not.toHaveProperty("savedDevelopmentTargets");
    writePrdRecord(h.stateDirectory, reopened.record);
    const saved = JSON.parse(readFileSync(join(h.stateDirectory, "prd.json"), "utf8"));
    expect(saved.settings.developmentDeployments).toEqual(before.settings.developmentDeployments);
  });
});
describe("Needs you execution grants", () => {
  it("requires an explicit branch grant, persists before acknowledgement, and is idempotent across restart", async () => {
    const h = await stopped(); const before = structuredClone(h.engine.record.developmentAuthorization);
    expect(grant(h, { target: { repository: target.repository } })).toMatchObject({ ok: false, status: 400 });
    expect(grant(h, { executionId: "other" })).toMatchObject({ ok: false, status: 409 });
    expect(grant(h, { authorizationRevision: 22 })).toMatchObject({ ok: false, status: 409 });
    expect(grant(h, { target: { ...target, baseBranch: "main" } })).toMatchObject({ ok: false, status: 422 });
    expect(grant(h, { target: { ...target, repository: "github.com/acme/unassigned" } })).toMatchObject({ ok: false, status: 422 });
    expect(h.engine.record.developmentAuthorization).toEqual(before);
    const callCount = h.claudeCalls().length;
    // What an earlier change of base branch ended is no longer what the setting says (Kiln Start the Build Repositories AC-MERGE-03).
    h.engine.record.earlyMergesEndedBy = { address: "acme/acme-shop", branch: "main", at: "2026-12-27T12:00:00.000Z" };
    expect(grant(h)).toEqual({ ok: true });
    expect(readPrdRecord(h.stateDirectory)).not.toHaveProperty("earlyMergesEndedBy");
    expect(h.claudeCalls()).toHaveLength(callCount); expect(h.engine.record.phases["1"]?.stop).toBeDefined();
    const saved = readPrdRecord(h.stateDirectory)!;
    expect(saved.developmentAuthorization).toMatchObject({ revision: 2, enabled: true, grants: [{ target, source: "needs_you" }], activationRecovery: { phaseIds: ["1"], stoppedPhaseId: "1" } });
    const reopened = h.reopenFromDisk(); await reopened.refreshAgents();
    expect(reopened.authorizeDevelopmentTarget({ executionId: saved.executionId, authorizationRevision: 1, target, confirmedNonProduction: true })).toEqual({ ok: true });
    expect(reopened.record.developmentAuthorization).toEqual(saved.developmentAuthorization);
    expect(await reopened.changeSettings({ developmentDeployments: { enabled: true, targets: candidates } })).toMatchObject({ ok: false, status: 409 });
  });
  it("rolls back a grant if the atomic record write fails", async () => {
    const h = await stopped(); h.engine.record.earlyMergesEndedBy = { address: "acme/acme-shop", branch: "main", at: "2026-12-27T12:00:00.000Z" };
    const before = structuredClone(h.engine.record); const path = join(h.stateDirectory, "prd.json");
    renameSync(path, `${path}.saved`); mkdirSync(path);
    try { expect(grant(h)).toMatchObject({ ok: false, reason: expect.stringContaining("could not be saved") }); expect(h.engine.record).toEqual(before); }
    finally { rmSync(path, { recursive: true }); renameSync(`${path}.saved`, path); }
  });
  it("requires earlier and stopped assessments in plan order, blocks future leaves, and preserves historical facts", async () => {
    h = await createHarness({ sessions: [landingSession(), { actions: [] }] });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const history = structuredClone(h.engine.record.phases["1"]!); expect(history.doneAt).toBeDefined(); expect(h.engine.record.phases["2b"]?.stop).toBeDefined();
    expect(grant(h)).toEqual({ ok: true });
    const status = h.engine.deliveryStatus(); expect(status.activationRecovery?.map(one => one.phaseId)).toEqual(["1", "2a", "2b"]);
    const assess = (phaseId: string) => { const current = h!.engine.deliveryStatus(); return h!.engine.deliveryCommand("assessment", { executionId: current.executionId, revision: current.revision, phaseId, documentsDigest: documentsDigest({ prdWorktree: h!.engine.worktreePath, prdDirectory: h!.engine.paths.prdDirectoryFromRoot }, phaseId), required: false, criteria: [], reason: "No criterion requires development delivery.", checkpoints: [] }); };
    expect(await assess("2b")).toMatchObject({ ok: false, reason: expect.stringContaining("leaf 1") });
    expect(await assess("3")).toMatchObject({ ok: false });
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled(); expect(h.engine.record.phases["2b"]?.stop).toBeDefined();
    expect(await assess("1")).toMatchObject({ ok: true }); expect(await assess("2a")).toMatchObject({ ok: true }); expect(await assess("2b")).toMatchObject({ ok: true });
    expect(await assess("3")).toMatchObject({ ok: false });
    expect(h.engine.record.phases["1"]).toEqual(history);
    // A previously accepted leaf can be stopped again for historical delivery evidence.
    // Manual acceptance clears that recovery stop without rewriting its original Done facts.
    h.engine.record.phases["1"]!.stop = structuredClone(h.engine.record.phases["2b"]!.stop!);
    const doneEvents = h.events.filter(event => event.kind === "phase" && event.event === "done").length;
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true, outcome: "advanced" });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]).toEqual(history);
    expect(h.events.filter(event => event.kind === "phase" && event.event === "done")).toHaveLength(doneEvents);
    const reopened = h.reopenFromDisk(); await reopened.refreshAgents(); await reopened.decide();
    expect(reopened.record.phases["1"]).toEqual(history); expect(reopened.record.phases["2b"]?.stop).toBeDefined();
  });
  it("launches the unstarted stopped leaf after a readiness blocker clears so its session can recover earlier assessments", async () => {
    h = await createHarness({ sessions: [landingSession(), { actions: [] }, { actions: [] }] });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const facts = h.engine.record.phases["2b"]!; facts.sessionIds = [];
    facts.stop = { kind: "selection", at: new Date().toISOString(), checkedAt: new Date().toISOString(), checks: [{ name: "Agent selection and readiness", passed: false, facts: ["Controlled pre-session readiness stop"] }] };
    expect(grant(h)).toEqual({ ok: true });
    const calls = h.claudeCalls().length;
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(calls + 1);
    expect(h.claudeCalls().at(-1)?.prompt).toContain("activationRecovery");
    expect(h.engine.latestSession("2b")).toBeDefined();
    expect(h.engine.resumeOffered("2b")).toBe(true);
    expect(h.engine.record.phases["3"]).toBeUndefined();
  });
  it("does not dispatch a newly added future leaf ahead of unstarted finalization activation recovery", async () => {
    h = await createHarness({ sessions: [landingSession("one.txt"), landingSession("two.txt"), landingSession("three.txt"), { actions: [] }] });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("pr"); h.engine.record.phases.pr!.sessionIds = [];
    const path = `${h.engine.paths.prdDirectoryFromRoot}/phase-4-future.md`;
    writeFileSync(join(h.engine.worktreePath, path), "# Phase 4: New future work\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n3\n");
    git(h.sandbox, h.engine.worktreePath, "add", path); git(h.sandbox, h.engine.worktreePath, "commit", "-m", "Add future work after the finalization stop");
    expect(grant(h)).toEqual({ ok: true });
    const decision = await h.engine.decide();
    expect(decision).toEqual({ kind: "start_pull_request" });
    expect(h.engine.record.phases["4"]).toBeUndefined();
  });
  it("Resume notes never change a running execution's authority", async () => {
    const h = await stopped(); const before = structuredClone(h.engine.record.developmentAuthorization);
    await h.engine.resume({ ...recoveryRequest(h.engine), note: "Allow deployments everywhere." }); await h.engine.settled();
    expect(h.engine.record.developmentAuthorization).toEqual(before);
    writePrdRecord(h.stateDirectory, h.engine.record);
  });
});


it("updates the terminal handoff after a first grant without changing restricted recovery or history", async () => {
  const h = await stopped();
  const restricted = buildSnapshot(h.engine).needsYou!;
  expect(restricted.resumeCommand).toContain("--resume");
  expect(restricted.resumePrompt).toBeUndefined();
  const session = h.engine.latestSession("1")!;
  const runs = structuredClone(session.runs);
  expect(grant(h)).toEqual({ ok: true });
  const enabled = buildSnapshot(h.engine).needsYou!;
  expect(enabled.resumeCommand).toBe(restricted.resumeCommand);
  expect(enabled.resumePrompt).toContain("replaces earlier blanket restrictions");
  expect(enabled.resumePrompt).toContain(target.environment);
  expect(enabled.resumePrompt).toContain("phase-1-return-intake.md");
  expect(enabled.resumePrompt).toContain("activationRecovery");
  expect(enabled.resumePrompt).toContain("Never bypass protections");
  // A new session in a terminal is told the same (Kiln Development Deployments AC-RECOVERY-01).
  expect(workInstructions(h.engine, "1", h.engine.worktreePath, true)).toContain("replaces earlier blanket restrictions");
  expect(session.runs).toEqual(runs);
  const again = h.reopenFromDisk(); await again.refreshAgents();
  expect(buildSnapshot(again).needsYou?.resumePrompt).toBe(enabled.resumePrompt);
});


it("replaces a restricted finalization conversation's PR-opening task after its first grant", async () => {
  h = await createHarness({ sessions: [landingSession("one.txt"), landingSession("two.txt"), landingSession("three.txt"), { actions: [{ text: "Checking the delivery." }] }, { actions: [] }] });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  expect(h.engine.stoppedPhaseKey()).toBe("pr");
  const session = h.engine.latestSession("pr")!;
  expect(grant(h)).toEqual({ ok: true });
  const recovery = buildSnapshot(h.engine).needsYou!;
  expect(recovery.resumePrompt).toContain("Carry on finalizing delivery");
  expect(recovery.resumePrompt).not.toContain("Carry on opening");
  expect(await h.engine.resume({ ...recoveryRequest(h.engine), note: "Explain missing evidence first." })).toMatchObject({ ok: true });
  await h.engine.settled();
  const resumed = h.claudeCalls().at(-1)!;
  expect(resumed.args).toContain(session.sessionId);
  expect(resumed.prompt).toContain("Carry on finalizing delivery");
  expect(resumed.prompt).toContain("description links");
  expect(resumed.prompt).toContain("does not authorize merging remaining review work");
  expect(resumed.prompt).not.toContain("Carry on opening");
  expect(resumed.prompt.indexOf("Explain missing evidence first.")).toBeLessThan(resumed.prompt.indexOf("saved early-merge authority"));
  expect(h.engine.record.completedAt).toBeUndefined();
});


it("grants a branch without environment or attestation, survives restart, and retains narrower legacy grants on upgrade", async () => {
  const h = await stopped();
  const branch = { repository: target.repository, baseBranch: target.baseBranch };
  const original = { ...structuredClone(h.engine.record), schemaVersion: 8 };
  original.developmentAuthorization = { revision: 1, enabled: true, grants: [{ target, confirmedAt: new Date().toISOString(), source: "needs_you" }] };
  writeFileSync(join(h.stateDirectory, "prd.json"), JSON.stringify(original));
  const corrupt = structuredClone(original); delete corrupt.developmentAuthorization!.grants[0]!.target.environment;
  writeFileSync(join(h.stateDirectory, "prd.json"), JSON.stringify(corrupt));
  expect(() => readPrdRecord(h.stateDirectory)).toThrow("development environment");
  writeFileSync(join(h.stateDirectory, "prd.json"), JSON.stringify(original));
  const upgraded = readPrdRecord(h.stateDirectory)!;
  expect(upgraded.schemaVersion).toBe(SCHEMA_VERSION);
  expect(upgraded.developmentAuthorization).toEqual(original.developmentAuthorization);
  expect(upgraded.developmentDelivery).toEqual(original.developmentDelivery);
  expect(upgraded.phases).toEqual(original.phases);
  const again = h.reopenFromDisk(); await again.refreshAgents();
  const request = { executionId: again.record.executionId, authorizationRevision: 1, target: branch };
  expect(again.authorizeDevelopmentTarget(request)).toEqual({ ok: true });
  expect(again.authorizeDevelopmentTarget(request)).toEqual({ ok: true });
  expect(readPrdRecord(h.stateDirectory)!.developmentAuthorization?.grants.map(one => one.target)).toEqual([target, branch]);
  expect(again.record.phases).toEqual(original.phases);
  const restarted = h.reopenFromDisk(); await restarted.refreshAgents();
  expect(restarted.record.developmentAuthorization).toEqual(again.record.developmentAuthorization);
  expect(JSON.parse(restarted.deliveryAuthority()!).grants).toEqual([target, branch]);
});


describe("Allow early merges in the run's settings (Kiln Development Deployments AC-PERMIT-04)", () => {
  const branch = { repository: target.repository, baseBranch: target.baseBranch };
  it("is chosen for the branches it names before Start, and refuses once every phase is done", async () => {
    h = await createHarness({ sessions: [{ actions: [] }] });
    // Before Start the choice names the branches the question showed; Start turns them into the run's permissions (Kiln Follow Your Run UI AC-SETTINGS-04).
    expect(await h.engine.changeSettings({ earlyMerges: true, earlyMergeTargets: [{ ...branch, baseBranch: "elsewhere" }] })).toMatchObject({ ok: false, status: 409 });
    expect(await h.engine.changeSettings({ earlyMerges: true, earlyMergeTargets: [branch] })).toEqual({ ok: true });
    expect(buildSnapshot(h.engine).settingsRows.mergeBranches).toMatchObject([{ target: branch, covered: true, setUp: false }]);
    expect(await h.engine.changeSettings({ earlyMerges: false })).toEqual({ ok: true });
    expect(buildSnapshot(h.engine).settingsRows.mergeBranches).toMatchObject([{ covered: false }]);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    // Auto merge when done changes after Start until the pull request opens (Kiln After Delivery AC-MERGE-10, MERGE-004).
    expect(await h.engine.changeSettings({ autoMerge: true })).toEqual({ ok: true });
    h.engine.record.completedAt = new Date().toISOString();
    expect(await h.engine.changeSettings({ earlyMerges: true })).toMatchObject({ ok: false, status: 409, code: "setting_fixed", reason: "Allow early merges can’t be changed now: Done." });
    expect(await h.engine.changeSettings({ autoMerge: false })).toMatchObject({ ok: false, code: "setting_fixed", reason: expect.stringContaining("Final pull request can’t be changed now") });
    expect(h.engine.record.settings.autoMerge).toBe(true);
  });
  it("applies at once when no session works, covers every repository at its base, and switches back to restricted while nothing is recorded", async () => {
    const h = await stopped(); const revision = h.engine.record.developmentAuthorization!.revision;
    expect(await h.engine.changeSettings({ earlyMerges: true })).toEqual({ ok: true });
    const saved = readPrdRecord(h.stateDirectory)!.developmentAuthorization!;
    expect(saved).toMatchObject({ revision: revision + 1, enabled: true, grants: [{ target: branch, source: "settings" }] });
    expect(saved.requested).toBeUndefined();
    // Only the leaf already closed in the plan had finished, and it owes nothing (forward-only).
    expect(saved.finishedWhileOff).toEqual(["phase:2a"]);
    expect(saved.activationRecovery).toBeUndefined();
    expect(buildSnapshot(h.engine).settings.earlyMerges).toEqual({ on: true, pending: false });
    expect(buildSnapshot(h.engine).settingsRows.mergeBranches).toMatchObject([{ target: { repository: target.repository, baseBranch: target.baseBranch }, covered: true, setUp: true }]);
    expect(await h.engine.changeSettings({ earlyMerges: false })).toEqual({ ok: true });
    expect(readPrdRecord(h.stateDirectory)!.developmentAuthorization).toEqual({ revision: revision + 2, enabled: false, grants: [] });
    expect(h.engine.deliveryAuthority()).toBeUndefined();
    // Off again changes nothing, so a Needs you grant read at this revision stays current.
    expect(await h.engine.changeSettings({ earlyMerges: false })).toEqual({ ok: true });
    expect(h.engine.record.developmentAuthorization!.revision).toBe(revision + 2);
    // A session a person has taken over counts as working: the change waits until it is handed back.
    const at = new Date().toISOString();
    h.engine.record.liveControl = holding({ target: { executionId: h.engine.record.executionId!, activityId: "1", activityKey: "1", sessionId: "s", providerSessionId: "s", attemptId: "attempt-1" }, operationId: "hold", instructionId: "hold", requestedAt: at, state: "pending", observedAt: at, reason: "Taken over." });
    expect(await h.engine.changeSettings({ earlyMerges: true })).toEqual({ ok: true });
    expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: false, grants: [], requested: { enabled: true } });
    delete h.engine.record.liveControl;
    expect(await h.engine.changeSettings({ earlyMerges: false })).toEqual({ ok: true });
    expect(h.engine.record.developmentAuthorization!.requested).toBeUndefined();
    expect(h.engine.record.developmentAuthorization!.revision).toBe(revision + 2);
    expect(grant(h, { target: branch, authorizationRevision: revision + 2 })).toEqual({ ok: true });
  });
  it("exempts what finished while it was off, and turning it off keeps the record once there is one", async () => {
    h = await createHarness({ sessions: [landingSession(), { actions: [] }] });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.phases["2b"]?.stop).toBeDefined();
    expect(await h.engine.changeSettings({ earlyMerges: true })).toEqual({ ok: true });
    const authority = h.engine.record.developmentAuthorization!;
    expect(authority.finishedWhileOff).toEqual(expect.arrayContaining(["phase:1", "phase:2a"]));
    expect(authority.finishedWhileOff).not.toContain("phase:2b");
    expect(authority.activationRecovery).toBeUndefined();
    const current = h.engine.deliveryStatus();
    expect(await h.engine.deliveryCommand("assessment", { executionId: current.executionId, revision: current.revision, phaseId: "2b", documentsDigest: documentsDigest({ prdWorktree: h.engine.worktreePath, prdDirectory: h.engine.paths.prdDirectoryFromRoot }, "2b"), required: false, criteria: [], reason: "No criterion requires development delivery.", checkpoints: [] })).toMatchObject({ ok: true });
    // With an assessment recorded, Off withdraws every grant but keeps the accounting.
    expect(await h.engine.changeSettings({ earlyMerges: false })).toEqual({ ok: true });
    expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: true, grants: [] });
    expect(buildSnapshot(h.engine).settings.earlyMerges).toEqual({ on: false, pending: false });
    expect(buildSnapshot(h.engine).settingsRows.mergeBranches).toMatchObject([{ covered: false }]);
  });
  it("Off during a first grant's recovery leaves no earlier owner owing evidence it can no longer record", async () => {
    h = await createHarness({ sessions: [landingSession(), { actions: [] }] });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(grant(h)).toEqual({ ok: true });
    expect(h.engine.record.developmentAuthorization!.activationRecovery?.phaseIds).toEqual(["1", "2a", "2b"]);
    const current = h.engine.deliveryStatus();
    expect(await h.engine.deliveryCommand("assessment", { executionId: current.executionId, revision: current.revision, phaseId: "1", documentsDigest: documentsDigest({ prdWorktree: h.engine.worktreePath, prdDirectory: h.engine.paths.prdDirectoryFromRoot }, "1"), required: false, criteria: [], reason: "No criterion requires development delivery.", checkpoints: [] })).toMatchObject({ ok: true });
    expect(await h.engine.changeSettings({ earlyMerges: false })).toEqual({ ok: true });
    const authority = h.engine.record.developmentAuthorization!;
    expect(authority).toMatchObject({ enabled: true, grants: [] });
    expect(authority.activationRecovery).toBeUndefined();
    // 2a can no longer be assessed and is exempt; 1 keeps its assessment; 2b, stopped, still records its own.
    // Recovery's earlier owners join it, the stopped one aside; 1's own assessment keeps it accounted.
    expect(authority.finishedWhileOff).toEqual(["phase:1", "phase:2a"]);
    expect(finishedWhileOff(h.engine.record, { kind: "phase", phaseId: "1" })).toBe(false);
    expect(finishedWhileOff(h.engine.record, { kind: "phase", phaseId: "2a" })).toBe(true);
  });
  it("waits for a working session either way, applies before the next session's prompt or once the run stops, and survives a restart", async () => {
    h = await createHarness({ sessions: [] });
    const started = join(h.sandbox.root, "working"); const release = join(h.sandbox.root, "release");
    const startedTwo = join(h.sandbox.root, "working-two"); const releaseTwo = join(h.sandbox.root, "release-two");
    const first = landingSession("one.txt"); first.actions.unshift({ touch: started }, { waitForFile: release });
    // Phase 2b works until released, then ends without finishing, so the run stops at Needs you.
    const second = { actions: [{ touch: startedTwo }, { waitForFile: releaseTwo }, { result: "Stopped." }] };
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [first, second, { actions: [] }] }));
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => existsSync(started));
    expect(await h.engine.changeSettings({ earlyMerges: true })).toEqual({ ok: true });
    expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: false, grants: [], requested: { enabled: true, targets: [branch] } });
    expect(buildSnapshot(h.engine).settings.earlyMerges).toEqual({ on: true, pending: true });
    // A waiting request is saved, so a restart keeps it.
    expect(readPrdRecord(h.stateDirectory)!.developmentAuthorization?.requested).toMatchObject({ enabled: true, targets: [branch] });
    // Switched back before the session ends, nothing is pending and nothing changes.
    expect(await h.engine.changeSettings({ earlyMerges: false })).toEqual({ ok: true });
    expect(buildSnapshot(h.engine).settings.earlyMerges).toMatchObject({ on: false, pending: false });
    expect(await h.engine.changeSettings({ earlyMerges: true })).toEqual({ ok: true });
    writeFileSync(release, "");
    await waitFor(() => existsSync(startedTwo));
    const [one, two] = h.claudeCalls();
    expect(one!.prompt).not.toContain(target.repository);
    expect(two!.prompt).toContain(`"repository": "${target.repository}"`);
    expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: true, grants: [{ target: branch, source: "settings" }], finishedWhileOff: ["phase:1", "phase:2a"] });
    expect(h.engine.record.developmentAuthorization!.requested).toBeUndefined();
    // Phase 1 finished before it was on, so it was asked for nothing: the drive reached 2b without stopping there.
    expect(h.engine.record.phases["1"]?.stop).toBeUndefined();
    expect(owesDevelopmentEvidence(h.engine.record, "1", false)).toBe(false);
    expect(owesDevelopmentEvidence(h.engine.record, "2b", false)).toBe(true);
    // Off while 2b works waits too; 2b keeps the grant its prompt carried.
    expect(await h.engine.changeSettings({ earlyMerges: false })).toEqual({ ok: true });
    expect(h.engine.record.developmentAuthorization).toMatchObject({ grants: [{ target: branch }], requested: { enabled: false } });
    expect(buildSnapshot(h.engine).settings.earlyMerges).toMatchObject({ on: false, pending: true });
    // 2b stops, so the drive ends without another loop top and the change applies as the run settles.
    writeFileSync(releaseTwo, "");
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("2b");
    // Nothing was recorded under it, so it returns to restricted.
    expect(h.engine.record.developmentAuthorization).toEqual({ revision: 3, enabled: false, grants: [] });
    const reopened = h.reopenFromDisk(); await reopened.refreshAgents();
    expect(reopened.record.developmentAuthorization).toEqual(h.engine.record.developmentAuthorization);
  });
});
