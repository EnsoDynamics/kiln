// Real Git/workspace/state boundaries; remote failures supplement the separately recorded live GitHub/provider proofs.
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHarness, landingSession, type Harness } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { createGithubOrigin, createRepository, git } from "../test-support/git-repositories.js";
import { readPrdRecord, migrateRecord } from "../state/records.js";
import { assertDevelopmentState, type DeliveryCheckpoint } from "../state/development-delivery.js";
import { documentsDigest, ownerDocuments, phaseDocumentDigest, evaluateRepositories, phaseDeliveryCheck, validateStartTargets, recordAssessment, validateSplits, checkpointSatisfied, prepareOperation, leavesClosedAtRunBase, type DeliveryContext } from "./development-delivery.js";
import { buildSnapshot } from "./snapshot.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { codexSessionPrompt, phaseSessionPrompt, freshSessionPrompt, resumePrompt, pullRequestSessionPrompt } from "../session/prompts.js";
let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });
const target = { repository: "github.com/acme/acme-shop", baseBranch: "develop", environment: "test-development" };
async function setup() {
  h = await createHarness({ sessions: [landingSession()] });
  await h.engine.changeSettings({ developmentDeployments: { enabled: true, targets: [{ target, confirmedTarget: target, confirmedNonProduction: true }] } });
  return h;
}
function context(h: Harness, phaseId = "1"): DeliveryContext { return { record: h.engine.record, stateDirectory: h.stateDirectory, prdWorktree: h.engine.worktreePath, prdDirectory: h.engine.paths.prdDirectoryFromRoot, git: { git: h.tools.git, env: h.env }, gh: h.tools.gh, env: h.env, phaseId, now: () => new Date().toISOString(), commands: () => Promise.resolve([]) }; }

describe("execution development authorization", () => {
  it("authorizes workflow-discovered environments by branch while preserving other branches and legacy scope", async () => {
    const h = await setup();
    const branch = { repository: target.repository, baseBranch: target.baseBranch };
    await h.engine.changeSettings({ developmentDeployments: { enabled: true, targets: [{ target: branch }] } });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true }); await h.engine.settled();
    expect(readPrdRecord(h.stateDirectory)!.developmentAuthorization?.grants[0]?.target).toEqual(branch);
    writeFileSync(join(h.engine.worktreePath, "README.md"), "# Workflow\n.github/workflows/deploy.yml deploy verify\n");
    git(h.sandbox, h.engine.worktreePath, "add", "README.md"); git(h.sandbox, h.engine.worktreePath, "commit", "-m", "Document workflow evidence");
    const c = checkpoint(h); c.target = { ...c.target, environment: "workflow-selected-environment" };
    const status = h.engine.deliveryStatus();
    const payload = { executionId: status.executionId, revision: status.revision, phaseId: "1", documentsDigest: status.documentsDigest, required: true, criteria: c.criteria, reason: "Criterion requires deployed verification.", checkpoints: [c] };
    const assessment = await h.engine.deliveryCommand("assessment", payload);
    expect(assessment, JSON.stringify(assessment)).toMatchObject({ ok: true });
    const again = h.reopenFromDisk(); await again.refreshAgents();
    expect(again.record.developmentDelivery!.checkpoints[0]!.target.environment).toBe("workflow-selected-environment");
    const bad = { ...c, id: "wrong-branch", target: { ...c.target, baseBranch: "main" } };
    expect(await again.deliveryCommand("assessment", { ...payload, revision: again.deliveryStatus().revision, checkpoints: [bad] })).toMatchObject({ ok: false });
    again.record.developmentAuthorization!.grants = [{ target, confirmedAt: new Date().toISOString(), source: "start" }];
    expect(await again.deliveryCommand("prepare", { executionId: status.executionId, revision: again.deliveryStatus().revision, checkpointId: c.id, operation: { kind: "merge" } })).toMatchObject({ ok: false, reason: expect.stringContaining("Authorize early merges") });
  });
  it("keeps an old execution restricted, and rejects changed, empty and unconfirmed targets", async () => {
    const h = await setup(); const r = structuredClone(h.engine.record); r.schemaVersion = 4;
    r.startedAt = "2026-10-01T00:00:00Z"; migrateRecord(r);
    expect(r.developmentAuthorization).toEqual({ revision: 0, enabled: false, grants: [] });
    const repos = [{ github: "acme/acme-shop", baseBranch: "develop" }];
    for (const value of [
      { enabled: true, targets: [] },
      { enabled: true, targets: [{ target, confirmedNonProduction: false }] },
      { enabled: true, targets: [{ target: { ...target, environment: "different" }, confirmedTarget: target, confirmedNonProduction: true }] },
      { enabled: true, targets: [{ target: { ...target, baseBranch: "main" }, confirmedTarget: { ...target, baseBranch: "main" }, confirmedNonProduction: true }] },
    ]) { r.settings.developmentDeployments = value; expect(() => validateStartTargets(r, repos)).toThrow(); }
  });
  it("keeps a repository added after authorized Start restricted across restart and names its exact missing target", async () => {
    const h = await setup();
    const origin = createGithubOrigin(h.sandbox, "acme", "returns-api");
    const checkout = createRepository(h.sandbox, "returns-api", origin.url);
    git(h.sandbox, checkout, "push", "origin", "develop");
    h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    const authority = structuredClone(h.engine.record.developmentAuthorization);
    expect(await h.engine.addRepository("returns-api")).toMatchObject({ ok: true, added: true, baseBranch: "develop" });
    expect(h.engine.record.developmentAuthorization).toEqual(authority);
    expect(readPrdRecord(h.stateDirectory)!.developmentAuthorization).toEqual(authority);
    const again = h.reopenFromDisk(); await again.refreshAgents();
    expect(again.record.developmentAuthorization).toEqual(authority);
    expect(JSON.parse(again.deliveryAuthority()!).grants).toEqual([target]);
    const added = again.record.repositories.find(repo => repo.name === "returns-api")!;
    expect(added.setupCompletedAt).toBeDefined();
    expect(git(h.sandbox, added.worktreePath, "branch", "--show-current").trim()).toBe(again.record.settings.featureBranch);
    const lateTarget = { repository: "github.com/acme/returns-api", baseBranch: "develop", environment: "returns-api-dev" };
    const late = { ...checkpoint(h), id: "added-repository-checkpoint", target: lateTarget, headSha: git(h.sandbox, added.worktreePath, "rev-parse", "HEAD").trim(), baseSha: added.baseCommit! };
    again.record.developmentDelivery!.checkpoints.push(late);
    const status = again.deliveryStatus();
    expect(await again.deliveryCommand("prepare", { executionId: status.executionId, revision: status.revision, checkpointId: late.id, operation: { kind: "merge" } })).toEqual({ ok: false, status: 409, reason: "Authorize early merges into github.com/acme/returns-api / develop." });
    expect(late.operations).toEqual([]);
    expect(again.record.developmentAuthorization).toEqual(authority);
  });
  it("atomically retains exact Start authority across restart, refuses setting changes and does not let Closed bypass assessment", async () => {
    const h = await setup(); expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true }); await h.engine.settled();
    expect(h.engine.record.phases["1"]?.stop?.checks).toContainEqual(expect.objectContaining({ name: "Required development delivery verified", passed: false }));
    const saved = readPrdRecord(h.stateDirectory)!;
    expect(saved.executionId).toBeTruthy(); expect(saved.developmentAuthorization?.grants[0]?.target).toEqual(target);
    const again = h.reopenFromDisk(); await again.refreshAgents();
    expect(again.record.executionId).toBe(saved.executionId);
    expect(await again.changeSettings({ developmentDeployments: { enabled: false, targets: [] } })).toMatchObject({ ok: false, status: 409 });
    expect(await again.deliveryCommand("assessment", { executionId: "wrong", revision: 0 })).toMatchObject({ ok: false, status: 409 });
    const status = again.deliveryStatus(); expect(status.documentsDigest).toMatch(/^[a-f0-9]{64}$/);
    const payload = { executionId: saved.executionId, revision: status.revision, phaseId: "1", documentsDigest: status.documentsDigest, required: false, criteria: [], reason: "This phase needs no development deployment.", checkpoints: [] };
    expect(await again.deliveryCommand("assessment", payload)).toMatchObject({ ok: true });
    expect(await again.deliveryCommand("assessment", payload)).toMatchObject({ ok: false, status: 409 });
    expect(phaseDeliveryCheck(context(h), "1").passed).toBe(true);
    expect(buildSnapshot(again).developmentDelivery?.authorization.grants[0]?.target).toEqual(target);
  });
});

describe("retained-state and operation evidence contracts", () => {
  it("rejects damaged checkpoint identities, empty requirements and fabricated merge records on read", async () => {
    const h = await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    h.engine.record.developmentDelivery!.checkpoints.push(checkpoint(h));
    expect(() => assertDevelopmentState(h.engine.record)).not.toThrow();
    for (const change of [ { requirements: [] }, { headSha: "" }, { merge: {} }, { createdAt: "not-a-timestamp" }, { requireReview: undefined }, { workflowSource: {} } ]) {
      const corrupt = structuredClone(h.engine.record); Object.assign(corrupt.developmentDelivery!.checkpoints[0]!, change);
      expect(() => assertDevelopmentState(corrupt)).toThrow("Invalid schema-5");
    }
    const corruptGrant = structuredClone(h.engine.record); corruptGrant.developmentAuthorization!.grants[0]!.confirmedAt = "yesterday"; expect(() => assertDevelopmentState(corruptGrant)).toThrow("target grant");
    // The settings' switch after Start (Kiln Development Deployments AC-PERMIT-04): its grants and an enabled authority with none
    // read back; a damaged waiting request or exemption list does not.
    const switched = structuredClone(h.engine.record); const authority = switched.developmentAuthorization!;
    authority.grants = [{ ...authority.grants[0]!, source: "settings" }]; expect(() => assertDevelopmentState(switched)).not.toThrow();
    authority.grants = []; authority.finishedWhileOff = ["phase:1"]; expect(() => assertDevelopmentState(switched)).not.toThrow();
    const branch = { repository: "github.com/acme/acme-shop", baseBranch: "develop" };
    for (const damage of [
      { requested: { enabled: true, targets: [], at: new Date().toISOString() } },
      { requested: { enabled: true, targets: [branch], at: "yesterday" } },
      { requested: { enabled: "yes", targets: [], at: new Date().toISOString() } },
      { finishedWhileOff: [1] },
    ]) {
      const corrupt = structuredClone(switched); Object.assign(corrupt.developmentAuthorization!, damage);
      expect(() => assertDevelopmentState(corrupt), JSON.stringify(damage)).toThrow();
    }
    const anonymous = structuredClone(switched); delete anonymous.executionId; expect(() => assertDevelopmentState(anonymous)).toThrow("enabled execution identity");
  });
  it("rejects print/extraction wrappers and heredoc claims before they can become checkpoint evidence", async () => {
    const h = await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); const c = context(h);
    for (const invocation of ["echo claimed", "/bin/echo claimed", "env printf claimed", "sh -c 'printf claimed'", "node -e'console.log(1)'", "python3.13 -c 'print(1)'", "gh api repos/test/test --jq '{claimed:true}'", "tee <<'PROOF'\n{\"environment\":\"test-development\"}\nPROOF"]) {
      const candidate = checkpoint(h); candidate.requirements[1] = { id: "verify", purpose: "verification", source: candidate.workflowSource, match: { kind: "command", invocation, cwd: c.prdWorktree, fields: { "/environment": target.environment, "/revision": "$mergeRevision" } } };
      await expect(recordAssessment(c, { phaseId: "1", documentsDigest: documentsDigest(c,"1"), required: true, criteria: ["AC-RET-01"], reason: "Required development proof", checkpoints: [candidate] })).rejects.toThrow();
    }
    expect(h.engine.record.developmentDelivery!.checkpoints).toEqual([]);
  });
  it("accepts a documented command whose exact arguments bind target/revision without demanding JSON test output", async () => {
    const h = await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); const c = context(h);
    const invocation = "node verify.mjs {{mergeRevision}} test-development";
    writeFileSync(join(c.prdWorktree, "README.md"), `# Workflow\n${invocation}\n`); git(h.sandbox,c.prdWorktree,"add","README.md"); git(h.sandbox,c.prdWorktree,"commit","-m","Document the real verification invocation");
    const candidate = checkpoint(h); candidate.workflowSource.revision = candidate.headSha;
    candidate.requirements[1] = { id:"verify",purpose:"verification",source:candidate.workflowSource,match:{kind:"command",invocation,cwd:c.prdWorktree,fields:{}} };
    await expect(recordAssessment(c,{phaseId:"1",documentsDigest:documentsDigest(c,"1"),required:true,criteria:["AC-RET-01"],reason:"Verify the target-bound deployed artifact",checkpoints:[candidate]})).resolves.toBeUndefined();
  });
});

describe("one saved authority across provider entry points", () => {
  it.each(["claude_code", "codex"] as const)("preserves every excluded permission in %s launch, fresh, finalization and resume prompts", agentId => {
    const values = { phaseDoc: "docs/prds/feature/phase-1-build.md", featureName: "Feature", prdFile: "docs/prds/feature/feature-prd.md", worktreePath: "/assigned/feature", branch: "feature/test", baseBranch: "develop", parentFolder: "/assigned", deliveryAuthority: JSON.stringify({ executionId: "this-execution", grants: [target] }) };
    const prompts = [phaseSessionPrompt(values), freshSessionPrompt(values, true), pullRequestSessionPrompt({ ...values, repositories: [], deliveryBlock: "## Closing audits\n\nDelivery audit: 1 loop (max 4). Test audit: 1 loop (max 4)." }), ...[{}, { cause: "sleep" as const }, { cause: "sigint" as const }, { usageLimit: "usage limit" }, { endedOnItsOwn: true }].map(cause => resumePrompt({ ...cause, agentId, time: "2026-10-24T12:00:00Z", phaseDoc: values.phaseDoc, deliveryAuthority: values.deliveryAuthority, note: "Keep my reply first." }))];
    for (const basePrompt of prompts) {
      const prompt = agentId === "codex" ? codexSessionPrompt(basePrompt, [{ name: "enso-method:implement-from-requirements", path: "/skills/implement-from-requirements/SKILL.md" }]) : basePrompt;
      expect(prompt).toContain(JSON.stringify(target));
      expect(prompt).toContain('"executionId":"this-execution"');
      expect(prompt).toContain("ONLY for its exact approved targets");
      expect(prompt).toContain("It grants no authority for other targets or future executions");
      expect(prompt).toContain("Stay in the assigned feature branches and worktrees");
      expect(prompt).toContain("Never grant yourself permission through Kiln's browser or API");
      expect(prompt).toContain("Never bypass protections, use administrator overrides or force-push");
      expect(prompt).toContain("Separate release workflows, other branches, destructive actions, unrelated infrastructure/data access and other people's checkouts remain unauthorized");
      expect(prompt).toContain("An approval rejection is still a rejection");
      expect(prompt).not.toContain("You are not authorized to open a pull request, merge, deploy");
    }
    expect(resumePrompt({ agentId, time: "2026-10-24T12:00:00Z", deliveryAuthority: values.deliveryAuthority, note: "Keep my reply first." }).indexOf("Keep my reply first.")).toBeLessThan(resumePrompt({ agentId, time: "2026-10-24T12:00:00Z", deliveryAuthority: values.deliveryAuthority, note: "Keep my reply first." }).indexOf("saved early-merge authority"));
    expect(phaseSessionPrompt({ ...values, deliveryAuthority: undefined })).toContain("You are not authorized to open a pull request, merge, deploy");
  });
});

describe("retained delivery obligations", () => {
  it("binds assessment to meaningful documents while excluding only completion metadata", async () => {
    const h = await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); const c = context(h);
    const before = documentsDigest(c, "1"); const dir = join(c.prdWorktree, c.prdDirectory); const prd = join(dir, "customer-returns-prd.md");
    const original = readFileSync(prd, "utf8"); writeFileSync(prd, original.replace("- [ ]", "- [x]")); expect(documentsDigest(c, "1")).toBe(before);
    writeFileSync(prd, original + "\nA new acceptance requirement.\n"); expect(documentsDigest(c, "1")).not.toBe(before);
    await expect(recordAssessment(c, { phaseId: "1", documentsDigest: before, required: false, criteria: [], reason: "No deployment", checkpoints: [] })).rejects.toThrow("changed");
    await expect(recordAssessment(c, { phaseId: "2b", documentsDigest: before, required: false, criteria: [], reason: "No deployment", checkpoints: [] })).rejects.toThrow("current judged leaf");
  });
  it("keeps a split, and a finished leaf's binding, through shared-document edits but not through a change to the phase's own document or a reopening", async () => {
    const h = await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); const c = context(h); const state = h.engine.record.developmentDelivery!;
    const cp = checkpoint(h); state.checkpoints.push(cp);
    const dir = join(c.prdWorktree, c.prdDirectory); const parent = join(dir, "phase-1-return-intake.md"); const design = join(dir, "technical-design.md"); const leaf = join(dir, "phase-1a-first.md");
    writeFileSync(parent, "# Phase 1: Return intake\n\n## Split into\n| Phase | What | Depends on |\n|---|---|---|\n| [1a First](phase-1a-first.md) | First | None |\n| [1b Delivery](phase-1b-delivery.md) | Delivery | 1a |\n");
    writeFileSync(leaf, "# Phase 1a: First\n\n**Closed:** 2026-10-24\n"); writeFileSync(join(dir, "phase-1b-delivery.md"), "# Phase 1b: Delivery\n");
    state.splits.push({ phaseId: "1", documentsDigest: documentsDigest(c, "1"), phaseDocumentDigest: phaseDocumentDigest(c, "1"), revision: 1, assignments: ["requiredMerge", ...cp.requirements.map(one => one.id)].map(requirementId => ({ checkpointId: cp.id, requirementId, originPhaseId: "1", criteria: cp.criteria, leafIds: ["1b"] })) });
    const finished = "c".repeat(64); state.accepted = [{ phaseId: "1a", documentsDigest: finished, phaseDocumentDigest: phaseDocumentDigest(c, "1a") }];
    // A later phase corrects the shared design: the split and the finished leaf both stand.
    writeFileSync(design, `${readFileSync(design, "utf8")}\nA later correction.\n`);
    expect(state.splits[0]!.documentsDigest).not.toBe(documentsDigest(c, "1"));
    expect(() => validateSplits(c)).not.toThrow();
    expect(ownerDocuments(c, { kind: "phase", phaseId: "1a" }).documentsDigest).toBe(finished);
    // A split recorded before Kiln kept the phase document's digest still answers to the whole set.
    const own = state.splits[0]!.phaseDocumentDigest!; delete state.splits[0]!.phaseDocumentDigest;
    expect(() => validateSplits(c)).toThrow("Assign the retained obligations"); state.splits[0]!.phaseDocumentDigest = own;
    // The split phase's own document changing asks for the split again.
    writeFileSync(parent, `${readFileSync(parent, "utf8")}\nA changed split.\n`);
    expect(() => validateSplits(c)).toThrow("Assign the retained obligations");
    // Reopening the finished leaf leaves its text digest as it was, and still ends its binding.
    writeFileSync(leaf, "# Phase 1a: First\n\n");
    expect(phaseDocumentDigest(c, "1a")).toBe(state.accepted[0]!.phaseDocumentDigest);
    expect(ownerDocuments(c, { kind: "phase", phaseId: "1a" }).documentsDigest).toBe(documentsDigest(c, "1a"));
    // The leaf's own document changing ends it too, Closed or not.
    writeFileSync(leaf, "# Phase 1a: First\n\nA changed scope.\n\n**Closed:** 2026-10-24\n");
    expect(ownerDocuments(c, { kind: "phase", phaseId: "1a" }).documentsDigest).toBe(documentsDigest(c, "1a"));
  });
  it("does not erase a required checkpoint through an empty reassessment and names missing split assignments", async () => {
    const h = await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); const c = context(h); const state = h.engine.record.developmentDelivery!;
    const cp = checkpoint(h); state.checkpoints.push(cp); state.assessments.push({ phaseId: "1", documentsDigest: documentsDigest(c, "1"), required: true, criteria: cp.criteria, reason: "Acceptance depends on development", checkpointIds: [cp.id] });
    await recordAssessment(c, { phaseId: "1", documentsDigest: documentsDigest(c, "1"), required: false, criteria: [], reason: "No new checkpoint", checkpoints: [] });
    expect(state.assessments[0]?.checkpointIds).toEqual([cp.id]); expect(state.assessments[0]?.required).toBe(true); expect(phaseDeliveryCheck(c, "1").passed).toBe(false);
    const dir = join(c.prdWorktree, c.prdDirectory);
    writeFileSync(join(dir, "phase-1-return-intake.md"), "# Phase 1: Return intake\n\n## Split into\n| Phase | What | Depends on |\n|---|---|---|\n| [1a First](phase-1a-first.md) | First | None |\n| [1b Delivery](phase-1b-delivery.md) | Delivery | 1a |\n");
    writeFileSync(join(dir, "phase-1a-first.md"), "# Phase 1a: First\n\n**Closed:** 2026-10-24\n"); writeFileSync(join(dir, "phase-1b-delivery.md"), "# Phase 1b: Delivery\n");
    expect(() => validateSplits(c)).toThrow("Assign the retained obligations");
    state.splits.push({ phaseId: "1", documentsDigest: documentsDigest(c, "1"), revision: 1, assignments: ["requiredMerge", ...cp.requirements.map(one => one.id)].map(requirementId => ({ checkpointId: cp.id, requirementId, originPhaseId: "1", criteria: cp.criteria, leafIds: ["1b"] })) });
    expect(() => validateSplits(c)).not.toThrow();
    const dependent = structuredClone(cp); dependent.id = "dependent-checkpoint"; dependent.dependsOn = [cp.id]; state.checkpoints.push(dependent);
    state.splits[0]!.assignments.push(...["requiredMerge", ...dependent.requirements.map(one => one.id)].map(requirementId => ({ checkpointId: dependent.id, requirementId, originPhaseId: "1", criteria: dependent.criteria, leafIds: ["1a"] })));
    expect(() => validateSplits(c)).toThrow("before prerequisite");
    state.checkpoints.pop(); state.splits[0]!.assignments = state.splits[0]!.assignments.filter(one => one.checkpointId !== dependent.id);
    state.assessments.push({ phaseId: "1a", documentsDigest: documentsDigest(c, "1a"), required: false, criteria: [], reason: "Delivery belongs to 1b", checkpointIds: [] });
    expect(phaseDeliveryCheck(c, "1a").passed).toBe(true);
    expect(checkpointSatisfied(state, cp)).toBe(false);
    // Re-splitting the later owner cannot lose the retained obligations or contradict its parent.
    writeFileSync(join(dir,"phase-1b-delivery.md"),"# Phase 1b: Delivery\n\n## Split into\n| Phase | What | Depends on |\n|---|---|---|\n| [1b1 Prepare](phase-1b1-prepare.md) | Prepare | None |\n| [1b2 Deliver](phase-1b2-deliver.md) | Deliver | 1b1 |\n");
    writeFileSync(join(dir,"phase-1b1-prepare.md"),"# Phase 1b1: Prepare\n\n**Closed:** 2026-10-24\n");writeFileSync(join(dir,"phase-1b2-deliver.md"),"# Phase 1b2: Deliver\n");
    for(const assignment of state.splits[0]!.assignments)assignment.leafIds=["1b2"];
    expect(()=>validateSplits(c)).toThrow("current split 1b");
    state.splits.push({phaseId:"1b",documentsDigest:documentsDigest(c,"1b"),revision:1,assignments:structuredClone(state.splits[0]!.assignments)});expect(()=>validateSplits(c)).not.toThrow();
    state.splits[1]!.assignments[0]!.leafIds=["1b1"];expect(()=>validateSplits(c)).toThrow(/contradicts|before its required merge/);state.splits[1]!.assignments[0]!.leafIds=["1b2"];
    const status=h.engine.deliveryStatus();expect(await h.engine.deliveryCommand("assessment",{executionId:status.executionId,revision:status.revision,phaseId:"1a",documentsDigest:documentsDigest(c,"1a"),required:false,criteria:[],reason:"Later descendants own the retained delivery",checkpoints:[]})).toMatchObject({ok:true});
    const reopened=h.reopenFromDisk();await reopened.refreshAgents();expect(reopened.record.developmentDelivery!.splits.map(one=>one.phaseId)).toEqual(["1","1b"]);expect(phaseDeliveryCheck(context(h,"1a"),"1a").passed).toBe(true);
  });
  it("retains failed obligations in a corrected checkpoint and never grants a late target implicitly",async()=>{
    const h=await setup();await h.engine.start({refinementConfirmed:true});await h.engine.settled();const c=context(h);const state=h.engine.record.developmentDelivery!;
    writeFileSync(join(c.prdWorktree,"README.md"),"# Delivery workflow\n.github/workflows/deploy.yml verify deploy\n");git(h.sandbox,c.prdWorktree,"add","README.md");git(h.sandbox,c.prdWorktree,"commit","-m","Document required delivery evidence");
    const original=checkpoint(h);original.requiredChecks=["required-tests"];original.requireReview=true;
    const assessment={phaseId:"1",documentsDigest:documentsDigest(c,"1"),required:true,criteria:original.criteria,reason:"Acceptance requires a verified development artifact",checkpoints:[original]};await recordAssessment(c,assessment);
    const saved=state.checkpoints[0]!;saved.operations.push({id:"failed-deployment",kind:"deploy",state:"failed",preparedAt:new Date().toISOString(),references:[],reason:"Actual deployment failed"});
    writeFileSync(join(c.prdWorktree,"correction.txt"),"Correct the failed deployment source\n");git(h.sandbox,c.prdWorktree,"add","correction.txt");git(h.sandbox,c.prdWorktree,"commit","-m","Correct the deployment source");
    const replacement={...checkpoint(h),id:"corrected-delivery",replaces:saved.id,requiredChecks:saved.requiredChecks,requireReview:true};
    await expect(recordAssessment(c,{...assessment,checkpoints:[{...replacement,requiredChecks:[]}]})).rejects.toThrow("Replacement must retain");expect(saved.supersededBy).toBeUndefined();
    await expect(recordAssessment(c,{...assessment,checkpoints:[{...replacement,requireReview:false}]})).rejects.toThrow("Replacement must retain");
    await recordAssessment(c,{...assessment,checkpoints:[replacement]});expect(saved.supersededBy).toBe(replacement.id);expect(saved.operations[0]?.reason).toBe("Actual deployment failed");expect(checkpointSatisfied(state,saved)).toBe(false);
    const late={...checkpoint(h),id:"late-repository",target:{...target,repository:"github.com/acme/later-api"}};state.checkpoints.push(late);
    await expect(prepareOperation(c,{checkpointId:late.id,operation:{kind:"merge"}})).rejects.toThrow(/approval|approved|authoriz/i);expect(late.operations).toEqual([]);
  });
  it("refuses at assessment a dependency its verification could never prove, naming the missing probe or binding", async () => {
    const h = await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); const c = context(h); const saved = () => h.engine.record.developmentDelivery!.checkpoints.map(one => one.id);
    const verifyCommand = "node verify.mjs {{mergeRevision}} {{environment}}";
    writeFileSync(join(c.prdWorktree, "README.md"), `# Delivery workflow\n.github/workflows/deploy.yml verify deploy\n${verifyCommand}\n`); git(h.sandbox, c.prdWorktree, "add", "README.md"); git(h.sandbox, c.prdWorktree, "commit", "-m", "Document dependent delivery evidence");
    const status = h.engine.deliveryStatus(); const base = checkpoint(h);
    const assess = (checkpoints: DeliveryCheckpoint[]) => h.engine.deliveryCommand("assessment", { executionId: status.executionId, revision: h.engine.deliveryStatus().revision, phaseId: "1", documentsDigest: status.documentsDigest, required: true, criteria: base.criteria, reason: "Acceptance requires ordered development delivery.", checkpoints });
    const unprobed = { ...checkpoint(h), id: "unprobed-prerequisite" };
    const probed = { ...checkpoint(h), id: "probed-prerequisite", requirements: [...base.requirements, { id: "current", purpose: "current_artifact" as const, source: base.workflowSource, match: { kind: "github_deployment" as const } }] };
    expect(await assess([unprobed, probed])).toMatchObject({ ok: true });
    const elsewhere = { ...target, environment: "other-development" };
    const bound = (id: string) => ({ id: "verify", purpose: "verification" as const, source: base.workflowSource, match: { kind: "command" as const, invocation: verifyCommand, cwd: c.prdWorktree, fields: { "/revision": "$mergeRevision", "/prerequisite": `$dependency:${id}` } } });
    // Another target: the prerequisite must stay deployed beside the dependent, so both its probe and a typed binding are required.
    expect(await assess([{ ...checkpoint(h), id: "needs-probe", target: elsewhere, dependsOn: [unprobed.id], requirements: [base.requirements[0]!, bound(unprobed.id)] }])).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining("needs unprobed-prerequisite to declare a current_artifact probe") });
    expect(await assess([{ ...checkpoint(h), id: "needs-binding", target: elsewhere, dependsOn: [probed.id] }])).toMatchObject({ ok: false, status: 422, reason: expect.stringContaining('Verification needs-binding/verify must be a command evidence requirement with a "$dependency:probed-prerequisite" field') });
    expect(saved()).toEqual([unprobed.id, probed.id]);
    expect(await assess([{ ...checkpoint(h), id: "bound-dependent", target: elsewhere, dependsOn: [probed.id], requirements: [base.requirements[0]!, bound(probed.id)] }])).toMatchObject({ ok: true });
    // The same target: the dependent's own deployment carries the prerequisite, so neither a probe nor a binding is needed.
    expect(await assess([{ ...checkpoint(h), id: "same-target-dependent", dependsOn: [unprobed.id] }])).toMatchObject({ ok: true });
    expect(saved()).toEqual([unprobed.id, probed.id, "bound-dependent", "same-target-dependent"]);
  });
  it.each(["merge", "squash", "rebase"] as const)("retains source work after a real %s merge and advances the same feature branch", async method => {
    const h = await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); const worktree = h.engine.worktreePath;
    const feature = h.engine.record.settings.featureBranch; const source = git(h.sandbox, worktree, "rev-parse", "HEAD").trim();
    if (method === "merge") git(h.sandbox, h.repository, "merge", "--no-ff", "-m", "Merge delivery", feature);
    if (method === "squash") { git(h.sandbox, h.repository, "merge", "--squash", feature); git(h.sandbox, h.repository, "commit", "-m", "Squash delivery"); }
    if (method === "rebase") { const base = h.engine.record.repositories[0]!.baseCommit!; for (const commit of git(h.sandbox, worktree, "rev-list", "--reverse", `${base}..${source}`).trim().split("\n")) git(h.sandbox, h.repository, "cherry-pick", commit); }
    git(h.sandbox, h.repository, "push", "origin", "develop");
    git(h.sandbox, worktree, "fetch", "origin", "develop"); git(h.sandbox, worktree, "merge", "--no-edit", "origin/develop");
    expect(git(h.sandbox, worktree, "merge-base", "--is-ancestor", source, "HEAD")).toBe("");
    git(h.sandbox, worktree, "push", "origin", "--delete", feature); git(h.sandbox, worktree, "push", "origin", feature);
    mkdirSync(join(worktree, "src"), { recursive: true }); writeFileSync(join(worktree, "src", "later.txt"), "later work\n"); git(h.sandbox, worktree, "add", "src/later.txt"); git(h.sandbox, worktree, "commit", "-m", "Later work");
    expect(git(h.sandbox, worktree, "diff", "--name-only", "origin/develop...HEAD").trim()).toBe("src/later.txt");
  });
});
function checkpoint(h: Harness): DeliveryCheckpoint {
  const repo = h.engine.record.repositories[0]!; const source = git(h.sandbox, repo.worktreePath, "rev-parse", "HEAD").trim();
  return { id: "acceptance-development", executionId: h.engine.record.executionId!, phaseId: "1", target, featureBranch: h.engine.record.settings.featureBranch, headSha: source, baseSha: repo.baseCommit!, criteria: ["AC-RET-01"], dependsOn: [], workflowSource: { path: "README.md", revision: source }, requirements: [{ id: "deploy", purpose: "deployment", source: { path: "README.md", revision: source }, match: { kind: "github_deployment" } }, { id: "verify", purpose: "verification", source: { path: "README.md", revision: source }, match: { kind: "github_workflow", path: ".github/workflows/deploy.yml", jobs: ["verify"], deploymentJob: "deploy", attempt: 1 } }], requiredChecks: [], requireReview: false, createdAt: new Date().toISOString(), operations: [], evidence: [] };
}

describe("phases closed before the run started (AC-DEV-03)", () => {
  /** The fixture plan with phase 1 closed too: 1 and 2a are Closed before Start, with no assessments; 2b is the first unclosed phase. */
  async function preclosedRun() {
    const files = prdDirectoryFiles();
    files["phase-1-return-intake.md"] = files["phase-1-return-intake.md"]!.replace(/^(#.*)\n/, "$1\n**Closed:** 2026-10-05\n");
    h = await createHarness({ sessions: [landingSession()], files });
    await h.engine.changeSettings({ developmentDeployments: { enabled: true, targets: [{ target: { repository: target.repository, baseBranch: target.baseBranch } }] } });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    // What was built before this run is kept with its first plan (Kiln Follow Your Run UI AC-PLAN-01).
    expect(h.engine.record.closedBefore).toEqual(["1", "2a"]);
    return h;
  }
  it("launches the first session on the first unclosed phase, with no stop on the phases closed before Start", async () => {
    const h = await preclosedRun();
    expect(h.engine.record.developmentAuthorization?.enabled).toBe(true);
    expect(h.engine.record.developmentDelivery!.assessments).toEqual([]);
    expect(h.claudeCalls()).toHaveLength(1);
    expect(h.engine.record.phases["2b"]?.sessionIds).toHaveLength(1);
    for (const id of ["1", "2a"]) {
      expect(h.engine.record.phases[id]?.stop).toBeUndefined();
      expect(h.engine.record.phases[id]?.sessionIds ?? []).toEqual([]);
    }
  });
  it("still stops a phase this run closed without development evidence", async () => {
    const h = await preclosedRun();
    const stop = h.engine.record.phases["2b"]?.stop;
    expect(stop?.checks).toContainEqual(expect.objectContaining({ name: "Required development delivery verified", passed: false, facts: expect.arrayContaining(["Phase 2b needs a current development-delivery assessment."]) }));
    expect(buildSnapshot(h.engine).needsYou?.phaseId).toBe("2b");
  });
  it("clears, at Check again, a stop an earlier Kiln saved on a phase closed before Start", async () => {
    const h = await preclosedRun();
    delete h.engine.record.phases["2b"]!.stop;
    (h.engine as unknown as { recordStop(key: string, kind: string, checks: unknown[]): void }).recordStop("1", "done_check", [phaseDeliveryCheck(context(h, "1"), "1")]);
    expect(buildSnapshot(h.engine).needsYou?.phaseId).toBe("1");
    await h.engine.checkAgain(); await h.engine.settled();
    expect(h.engine.record.phases["1"]?.stop).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(1);
  });
  it("at finalization, asks evidence of a phase closed during the run but not of the phases closed before Start", async () => {
    const h = await preclosedRun();
    const phase3 = join(h.engine.worktreePath, h.engine.paths.prdDirectoryFromRoot, "phase-3-returns-dashboard.md");
    writeFileSync(phase3, readFileSync(phase3, "utf8").replace(/^(#.*)\n/, "$1\n**Closed:** 2026-11-07\n"));
    const facts = (await evaluateRepositories(context(h))).checks.flatMap(check => check.facts).join("\n");
    expect(facts).toContain("Phase 3 needs a current development-delivery assessment.");
    expect(facts).toContain("Phase 2b needs a current development-delivery assessment.");
    expect(facts).not.toContain("Phase 1 needs");
    expect(facts).not.toContain("Phase 2a needs");
  });
  it("treats no phase as closed before Start when the run's base commit predates the plan", async () => {
    const h = await preclosedRun();
    // A branch Kiln cut before the PRD was written and split: its base holds no phase documents.
    const emptyTree = git(h.sandbox, h.engine.worktreePath, "hash-object", "-t", "tree", "/dev/null").trim();
    const beforePlan = git(h.sandbox, h.engine.worktreePath, "commit-tree", emptyTree, "-m", "Before the plan").trim();
    const entry = h.engine.record.repositories.find(one => one.name === h.engine.record.repository.name)!;
    delete entry.runStartCommit; entry.baseCommit = beforePlan;
    expect(await leavesClosedAtRunBase(context(h))).toEqual(new Set());
    const facts = (await evaluateRepositories(context(h))).checks.flatMap(check => check.facts).join("\n");
    expect(facts).toContain("Phase 1 needs a current development-delivery assessment.");
    expect(facts).toContain("Phase 2a needs a current development-delivery assessment.");
    // Only a base without phase documents reads as no plan; a base Kiln cannot read still fails.
    entry.baseCommit = "f".repeat(40);
    await expect(leavesClosedAtRunBase(context(h))).rejects.toThrow(/not a tree object/);
  });
});

describe("a waived development-delivery assessment on a phase this run delivered (AC-WAIVE-09)", () => {
  let commandCount = 0;
  async function markComplete(h: Harness) {
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true });
    await h.engine.settled();
    const offer = h.engine.markCompleteOffer();
    if (!offer.offered) throw new Error(`Mark complete not offered: ${offer.reason}`);
    const id = `assessment-waiver-${++commandCount}`;
    h.engine.commands.submit({ command_id: id, execution_id: h.engine.record.executionId, status_token: h.engine.controlView().token, action: "waive-and-advance", inputs: { check_run_id: offer.checkRunId, via: "browser" } }, "caller", true);
    await h.engine.commands.settled(); await h.engine.settled();
  }
  /** Phase 1 delivered and stopped on its missing assessment, waived; phase 2b then lands a pushed commit and stops on its own. Waiving 2b rechecks 1 before phase 3 launches. */
  async function waivedThenLaterPush() {
    h = await createHarness({ sessions: [landingSession(), landingSession("src/credit.txt"), landingSession("src/dashboard.txt")] });
    await h.engine.changeSettings({ developmentDeployments: { enabled: true, targets: [{ target: { repository: target.repository, baseBranch: target.baseBranch } }] } });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true }); await h.engine.settled();
    expect(h.engine.record.phases["1"]?.stop?.checks).toContainEqual(expect.objectContaining({ name: "Required development delivery verified", facts: ["Phase 1 needs a current development-delivery assessment."] }));
    const repo = h.engine.record.repositories[0]!; const headAtWaiver = git(h.sandbox, repo.worktreePath, "rev-parse", "HEAD").trim();
    await markComplete(h);
    expect(h.engine.record.waivers?.[0]?.items).toEqual([expect.objectContaining({ subject: "Phase 1 needs a current development-delivery assessment.", against: expect.stringMatching(/^documents:/) })]);
    expect(h.claudeCalls()).toHaveLength(2);
    expect(git(h.sandbox, repo.worktreePath, "rev-parse", "HEAD").trim()).not.toBe(headAtWaiver);
    expect(h.engine.record.phases["2b"]?.stop?.checks).toContainEqual(expect.objectContaining({ facts: expect.arrayContaining(["Phase 2b needs a current development-delivery assessment."]) }));
    return h;
  }
  it("keeps the waived phase met after a later phase pushes a commit, and launches the next phase", async () => {
    const h = await waivedThenLaterPush();
    await markComplete(h);
    expect(h.engine.record.phases["1"]?.stop).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(3);
    expect(h.engine.record.phases["3"]?.sessionIds).toHaveLength(1);
    const facts = (await evaluateRepositories(context(h))).checks.flatMap(check => check.facts).join("\n");
    expect(facts).toContain("Phase 3 needs a current development-delivery assessment.");
    expect(facts).not.toContain("Phase 1 needs");
    expect(facts).not.toContain("Phase 2b needs");
  });
  it("keeps a finished phase met when a later phase edits the shared PRD or technical design", async () => {
    const h = await waivedThenLaterPush();
    const accepted = h.engine.record.developmentDelivery?.accepted?.find(one => one.phaseId === "1");
    expect(accepted).toBeDefined();
    // What a later phase's session routinely does: correct the shared design, and the PRD, while it builds.
    for (const file of ["technical-design.md", "customer-returns-prd.md"]) {
      const relative = join(h.engine.paths.prdDirectoryFromRoot, file); const path = join(h.engine.worktreePath, relative);
      writeFileSync(path, `${readFileSync(path, "utf8")}\nA correction made while building a later phase.\n`);
      git(h.sandbox, h.engine.worktreePath, "add", relative);
    }
    git(h.sandbox, h.engine.worktreePath, "commit", "-m", "Correct the shared documents"); git(h.sandbox, h.engine.worktreePath, "push");
    await markComplete(h);
    expect(h.engine.record.phases["1"]?.stop).toBeUndefined();
    expect(h.engine.record.phases["3"]?.sessionIds).toHaveLength(1);
    // Phase 1 is still bound to the documents it was finished under; the unfinished phase answers to the current ones.
    expect(h.engine.record.developmentDelivery?.accepted?.find(one => one.phaseId === "1")).toEqual(accepted);
    expect(accepted!.documentsDigest).not.toBe(documentsDigest(context(h), "1"));
    const facts = (await evaluateRepositories(context(h))).checks.flatMap(check => check.facts).join("\n");
    expect(facts).not.toContain("Phase 1 needs");
    expect(facts).not.toContain("Phase 2b needs");
  });
  it("stops on the waived phase again once its own documents change", async () => {
    const h = await waivedThenLaterPush();
    const relative = join(h.engine.paths.prdDirectoryFromRoot, "phase-1-return-intake.md"); const phase1 = join(h.engine.worktreePath, relative);
    writeFileSync(phase1, `${readFileSync(phase1, "utf8")}\nA later scope note.\n`);
    git(h.sandbox, h.engine.worktreePath, "add", relative); git(h.sandbox, h.engine.worktreePath, "commit", "-m", "Change phase 1 scope"); git(h.sandbox, h.engine.worktreePath, "push");
    await markComplete(h);
    expect(h.engine.record.phases["1"]?.stop?.checks).toContainEqual(expect.objectContaining({ name: "Required development delivery verified", passed: false, facts: ["Phase 1 needs a current development-delivery assessment."] }));
    expect(h.claudeCalls()).toHaveLength(2);
    expect(buildSnapshot(h.engine).needsYou?.phaseId).toBe("1");
  });
});
