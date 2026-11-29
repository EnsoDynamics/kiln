import { afterEach, expect, it } from "vitest";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findExecutable } from "../platform/helper-process.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { cleanUpPreparation, fixture, h } from "../test-support/preparation-execution-fixture.js";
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
        writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", fast: false, thinking: true, effort: "high" } } });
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
