// Preparation execution: Kiln settles a prepared phase, verifies its committed checkpoint with the
// project's own native check, and admits implementation once. The shared fixture is
// src/test-support/preparation-execution-fixture.ts.
import { afterEach, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COMET_DIRECTORY } from "../test-support/comet-continuation-fixture.js";
import { waitFor } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { holdInstruction } from "../test-support/held-instruction.js";
import { instruct } from "../test-support/launch-failures.js";
import { cleanUpPreparation, fixture, h, nativeIt } from "../test-support/preparation-execution-fixture.js";
afterEach(cleanUpPreparation);

nativeIt("settles preparation, verifies its committed checkpoint and implements in the same conversation once", async () => {
  const f = await fixture(); const oldId = h.engine.record.executionId; const body = await f.accept();
  const sessionId = h.engine.latestSession("9")!.sessionId;
  // Refused while an instruction is held, naming it, and taken once Kiln stops waiting for that one (Kiln Run It Again AC-HOLD-03).
  await waitFor(() => !h.engine.commands.busy);
  const held = await holdInstruction(h.engine, h.stateDirectory, { action: "settings", inputs: { keep_awake: h.engine.record.settings.keepAwake } });
  const binding = h.engine.record.preparation!.bindings[0]!;
  expect(await h.engine.submitPreparation({ executionId: h.engine.record.executionId, phaseId: "9", bindingId: binding.id, references: [{ kind: "git_revision", repository: "comet-library", commit: f.sha }] }))
    .toMatchObject({ ok: false, status: 409, code: "busy", reason: expect.stringMatching(/^Kiln can’t tell whether “.+” finished/), held_by: { receipt_id: held.id } });
  expect(await instruct(h.engine, "stop-waiting")).toMatchObject({ outcome: "stopped_waiting" });
  const resultBody = await f.submit();
  expect(await h.engine.submitPreparation(resultBody)).toMatchObject({ ok: true, disposition: "verified" });
  expect(h.engine.record.preparation, JSON.stringify(h.engine.record.preparation)).toMatchObject({ stage: "implementation", attempts: [] });
  expect(h.engine.latestSession("9")!.sessionId).toBe(sessionId);
  expect(h.engine.latestSession("9")!.runs).toHaveLength(2);
  expect(h.engine.record.phases["9"]?.doneAt).toBeDefined();
  expect(h.claudeCalls()[0]!.prompt).toContain("preparation only"); expect(h.claudeCalls()[1]!.prompt).toContain("Kiln verified Git integration");
  expect(h.engine.historicalExecution(oldId!)?.record.completedAt).toBe("2026-10-01T12:00:00Z");
  expect((await h.engine.continuationCommand("accept", body)).ok).toBe(true);
  expect(h.engine.latestSession("9")!.runs).toHaveLength(2);
  expect((await h.engine.preparationReadStatus(h.engine.record.executionId, "9"))?.availableCommandEvidence).toContainEqual(expect.objectContaining({ command: "git diff --quiet HEAD && git rev-parse HEAD && ./validate", outcome: "success" }));
}, 120_000);

nativeIt("holds dependent implementation when the agent test fails", async () => {
  const command = "exit 3";
  const f = await fixture(command, "this phase's branch", 1); await f.accept(); await f.submit();
  expect(h.engine.record.preparation!.reason).toContain("no passing result");
  expect(h.engine.record.preparation!.stage).toBe("verification"); expect(h.claudeCalls()).toHaveLength(1);
  expect(h.engine.latestSession("9")!.runs).toHaveLength(1); expect(h.engine.record.phases["9"]?.doneAt).toBeUndefined();
});

nativeIt("holds when the last passing test ran before the pinned source was integrated", async () => {
  const f = await fixture("exit 0");
  const scenario = JSON.parse(readFileSync(h.scenarioPath, "utf8"));
  const actions = scenario.sessions[0].actions;
  actions.splice(actions.findIndex((action: { result?: string }) => action.result), 0, { bash: `git merge --no-edit ${f.sha}` });
  writeFileSync(h.scenarioPath, JSON.stringify(scenario));
  await f.accept();
  const cwd = h.engine.worktreePath;
  git(h.sandbox, cwd, "checkout", f.sha, "--", "validate");
  git(h.sandbox, cwd, "commit", "-qm", "test: existing validation script");
  await f.submit(false);
  git(h.sandbox, cwd, "merge-base", "--is-ancestor", f.sha, "HEAD");
  const status = await h.engine.preparationReadStatus(h.engine.record.executionId, "9");
  expect(status?.availableCommandEvidence).toContainEqual(expect.objectContaining({ command: "git diff --quiet HEAD && git rev-parse HEAD && ./validate", outcome: "success" }));
  expect(h.engine.record.preparation!.reason).toContain("no passing result");
  expect(h.engine.latestSession("9")!.runs).toHaveLength(1);
});

nativeIt("refuses a forged check claim without independently integrated source", async () => {
  const f = await fixture(); await f.accept(); await f.submit(false);
  expect(h.engine.record.preparation!.reason).toContain("Integrate the pinned");
  expect(h.engine.record.preparation!.attempts).toHaveLength(0); expect(h.claudeCalls()).toHaveLength(1);
});

nativeIt("invalidates a zero-exit check that mutates source/configuration", async () => {
  const f = await fixture("printf 'changed\\n' >> catalog.txt"); await f.accept(); await f.submit();
  expect(h.engine.record.preparation!.attempts).toEqual([]);
  expect(h.engine.record.preparation!.reason).toMatch(/prepared source|changed/i); expect(h.claudeCalls()).toHaveLength(1);
  expect(readFileSync(join(h.engine.worktreePath, "catalog.txt"), "utf8")).toContain("changed");
});

nativeIt("names the repository by its label when a preparation source must be restored (find repositories anywhere AC-FOLDER-02)", async () => {
  await fixture();
  const file = join(h.repository, COMET_DIRECTORY, "phase-9-catalog.md");
  writeFileSync(file, readFileSync(file, "utf8").replace("`wt/catalog-accessibility`", "`unavailable-source`"));
  git(h.sandbox, h.repository, "add", COMET_DIRECTORY); git(h.sandbox, h.repository, "commit", "-qm", "test: unavailable preparation source"); git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  // A recorded repository sharing the PRD's short name, so the PRD's repository is labelled by its address path.
  h.engine.record.repositories.push({ name: "other+comet-library", shortName: "comet-library", kind: "added", mainCheckoutPath: join(h.sandbox.root, "other", "comet-library"), github: "other/comet-library", baseBranch: "develop", worktreePath: join(h.sandbox.root, "other-worktree") });
  const check = await h.engine.checkCompletedPlan();
  expect(check.result?.proposal?.problems.join(" ")).toMatch(/restore source unavailable-source at [0-9a-f]{40} in fictional\/comet-library; the branch/);
});

nativeIt("requires successful checks for both prepared repositories at one checkpoint", async () => {
  const f = await fixture("exit 0", "this phase's branch", 10, "exit 5"); await f.accept(); await f.submit();
  expect(h.engine.record.preparation!.bindings.map(row => row.repository)).toEqual(["comet-library", "lending-api"]);
  expect(h.engine.record.preparation!.attempts).toEqual([]);
  expect(h.engine.record.preparation!.reason).toContain("lending-api");
  expect(h.engine.record.preparation!.stage).toBe("verification"); expect(h.engine.latestSession("9")!.runs).toHaveLength(1);
});
