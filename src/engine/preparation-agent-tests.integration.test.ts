import { afterEach, expect, it } from "vitest";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findExecutable } from "../platform/helper-process.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { cleanUpPreparation, fixture, h } from "../test-support/preparation-execution-fixture.js";
import { waitForActivation } from "../test-support/continuation-execution-fixture.js";
import { waitFor } from "../test-support/engine-harness.js";
import { writeSettings } from "../test-support/model-choices.js";
import { git } from "../test-support/git-repositories.js";

afterEach(cleanUpPreparation);

it.skipIf(process.platform !== "darwin").each(["claude_code", "codex", "cursor"] as const)(
  "%s runs and fixes its own tests before implementation without a Kiln test process",
  async agent => {
    const f = await fixture('echo check >> "$KILN_TEST_CALLS"\ntest -f "$KILN_TEST_REPAIR"');
    const root = h.sandbox.root;
    h.env.KILN_TEST_CALLS = join(root, "test-calls");
    h.env.KILN_TEST_REPAIR = join(root, "repaired-fixture");
    h.engine.close();
    const codex = agent === "codex" ? codexWorkFixture() : undefined;
    try {
      if (codex) {
        codex.configureEnvironment(h.env);
        Object.assign(h.tools, { codex: codex.options.executable });
        codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, preparationRelease: f.release });
        writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "codex", family: "sol", effort: "high" } });
      } else if (agent === "cursor") {
        expect(findExecutable("tmux", h.env)).toBeTruthy();
        Object.assign(h.env, { HOME: root, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal" });
        symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
        mkdirSync(join(root, "bin"), { recursive: true });
        Object.assign(h.tools, { cursor: installCursorPicker(join(root, "bin")), claude: join(root, "missing-claude") });
        h.env.KILN_CURSOR_FIXTURE_COMPOSER = "1"; writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } });
        writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", preparationRelease: f.release }));
      } else {
        const scenario = JSON.parse(readFileSync(h.scenarioPath, "utf8"));
        const actions = scenario.sessions[0].actions;
        actions.splice(actions.findIndex((a: { bash?: string }) => a.bash), 0, { bash: "git diff --quiet HEAD && git rev-parse HEAD && ./validate" }, { bash: 'touch "$KILN_TEST_REPAIR"' });
        writeFileSync(h.scenarioPath, JSON.stringify(scenario));
      }
      h.engine = f.make();
      await h.engine.refreshAgents();
      const result = await h.engine.checkCompletedPlan();
      const proposal = result.result!.proposal!;
      expect(proposal.readiness, JSON.stringify(proposal.problems)).toBe("ready");
      expect(await h.engine.continuationCommand("accept", { proposalId: proposal.id, executionId: h.engine.record.executionId!, commandId: "accepted-agent-tests", statusToken: h.engine.controlView().token })).toMatchObject({ ok: true });
      await waitForActivation(h.engine);
      await waitFor(() => !!h.engine.latestSession("9")?.runs.at(-1)?.pid);
      const session = h.engine.latestSession("9")!;
      expect(session.agentId ?? "claude_code").toBe(agent);
      git(h.sandbox, h.engine.worktreePath, "merge", "--no-edit", f.sha);
      const binding = h.engine.record.preparation!.bindings[0]!;
      expect(await h.engine.submitPreparation({ executionId: h.engine.record.executionId!, phaseId: "9", bindingId: binding.id, references: [{ kind: "git_revision", repository: binding.repository, commit: f.sha }] })).toMatchObject({ ok: true });
      writeFileSync(f.release, "ready");
      await h.engine.settled();
      const state = h.engine.record.preparation!;
      expect(state.stage, state.reason).toBe("implementation");
      expect(state.attempts).toEqual([]);
      const finished = h.engine.latestSession("9")!;
      expect(finished.sessionId).toBe(session.sessionId);
      expect(finished.runs).toHaveLength(2);
      expect(readFileSync(h.env.KILN_TEST_CALLS!, "utf8")).toBe("check\ncheck\n");
    } finally {
      writeFileSync(f.release, "settle");
      await h.engine.stop("sigint");
      await codex?.sandbox.cleanup();
    }
  }, 120_000);

// Kiln Cursor CLI and Ordered Fallbacks AC-RUN-01: a preparation phase whose text names another agent and
// model still runs on the saved Cursor choice, and its readiness is unchanged.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("runs a preparation phase that names Claude Code on Opus on the saved Grok Build model", async () => {
  const f = await fixture('echo check >> "$KILN_TEST_CALLS"\ntest -f "$KILN_TEST_REPAIR"');
  const root = h.sandbox.root;
  h.env.KILN_TEST_CALLS = join(root, "test-calls");
  h.env.KILN_TEST_REPAIR = join(root, "repaired-fixture");
  h.engine.close();
  const phase = join(h.repository, "docs/prds/library-catalog/phase-9-catalog.md");
  writeFileSync(phase, readFileSync(phase, "utf8").replace("## Phase dependencies", "## Agent\nBuild this phase with Claude Code on Opus 5.5 at high effort.\n\n## Phase dependencies"));
  git(h.sandbox, h.repository, "commit", "-qam", "docs(comet): name an agent in phase 9"); git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  try {
    Object.assign(h.env, { HOME: root, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal" });
    symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
    mkdirSync(join(root, "bin"), { recursive: true });
    Object.assign(h.tools, { cursor: installCursorPicker(join(root, "bin")), claude: join(root, "missing-claude") });
    h.env.KILN_CURSOR_FIXTURE_COMPOSER = "1"; writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } });
    writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", preparationRelease: f.release }));
    h.engine = f.make();
    await h.engine.refreshAgents();
    const proposal = (await h.engine.checkCompletedPlan()).result!.proposal!;
    expect(proposal.readiness, JSON.stringify(proposal.problems)).toBe("ready");
    expect(await h.engine.continuationCommand("accept", { proposalId: proposal.id, executionId: h.engine.record.executionId!, commandId: "accepted-named-agent", statusToken: h.engine.controlView().token })).toMatchObject({ ok: true });
    await waitForActivation(h.engine);
    await waitFor(() => !!h.engine.latestSession("9")?.runs.at(-1)?.pid);
    expect(h.engine.latestSession("9")!.agentId).toBe("cursor");
    writeFileSync(f.release, "ready");
    // Creating the file precedes appending the turn. Read only complete JSONL rows.
    const log = join(root, "cursor-turns.jsonl");
    let turn: { model: string; prompt: string } | undefined;
    await waitFor(() => {
      const text = existsSync(log) ? readFileSync(log, "utf8") : "";
      turn = text.split("\n").slice(0, -1).map(line => JSON.parse(line)).find(row => row.prompt.includes("phase-9-catalog.md"));
      return !!turn || h.engine.stoppedPhaseKey() !== undefined;
    }, 30_000);
    expect(turn?.model, JSON.stringify(h.engine.record.phases["9"]?.stop)).toBe("composer-2.5[fast=false]");
    expect(h.claudeCalls()).toEqual([]);
  } finally {
    writeFileSync(f.release, "settle");
    await h.engine.stop("sigint");
  }
}, 120_000);
