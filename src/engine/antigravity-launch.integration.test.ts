// A run whose choice is Antigravity CLI, before Kiln can run work on it (Kiln Antigravity CLI,
// phase 1 "Phase-specific notes"): it stops with an error naming Antigravity CLI and never falls
// through to another agent's launch. Real engine, stand-in Claude Code and stand-in `agy`.
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, landingSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { runPrdOn } from "../test-support/model-choices.js";
import { ANTIGRAVITY_LAUNCH_UNAVAILABLE } from "../agents/antigravity-models.js";
import { METHOD_SKILLS } from "../agents/codex-metadata.js";
import { buildSnapshot } from "./snapshot.js";
import { Engine } from "./engine.js";
import { prdTreeAtHead } from "./worktree-setup.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

/** A signed-in `agy` 1.5.32 offering Gemini 4 Neon, with every method skill loaded; or one that only says to sign in. */
function standInAgy(root: string, signedOut = false): string {
  const executable = join(root, "agy");
  const skills = JSON.stringify({ num_turns: 0, command: { name: "skills", data: { skills: [...METHOD_SKILLS, "using-the-enso-method"].map(name => ({ name, path: `/skills/${name}/SKILL.md` })) } } });
  const config = JSON.stringify({ num_turns: 0, command: { name: "config", data: { config: { useG1Credits: false, toolPermission: "request-review" } } } });
  const usage = JSON.stringify({ command: { name: "usage" }, groups: [] });
  writeFileSync(executable, `#!/bin/sh
case "$1" in
  --version) echo 1.5.32 ;;
  models) ${signedOut ? `echo "Please sign in to use Antigravity CLI." >&2; exit 1` : `printf 'gemini-4-neon-medium\\tGemini 4 Neon (Medium)\\n'`} ;;
  usage) echo '${usage}' ;;
  -p) if [ "$2" = "/config" ]; then echo '${config}'; else echo '${skills}'; fi ;;
  *) exit 3 ;;
esac
`);
  chmodSync(executable, 0o755);
  return executable;
}

it("stops a launch on Antigravity CLI with an error naming it, and never starts another agent", async () => {
  h = await createHarness({ sessions: [] });
  const agy = standInAgy(h.sandbox.root);
  const record = h.engine.record; const paths = h.engine.paths; h.engine.close();
  h.engine = new Engine({ paths, record, tools: { ...h.tools, antigravity: agy }, env: h.env, stateDirectory: h.stateDirectory });
  await runPrdOn(h.engine, { agentId: "antigravity", model: "gemini-neon", effort: "medium" });
  const started = await h.engine.start({ refinementConfirmed: true });
  await h.engine.settled();
  // Start is refused, pointing at the Antigravity CLI account card, which says why.
  expect(started).toMatchObject({ ok: false, reason: expect.stringContaining("Antigravity CLI account card") });
  expect(JSON.stringify(buildSnapshot(h.engine))).toContain(ANTIGRAVITY_LAUNCH_UNAVAILABLE);
  expect(h.claudeCalls()).toEqual([]);
});

it("starts a run that names Antigravity CLI nowhere on Claude Code, while an installed Antigravity CLI isn't signed in (AC-CHOOSE-07)", async () => {
  h = await createHarness({ sessions: [landingSession()] });
  const agy = standInAgy(h.sandbox.root, true);
  const record = h.engine.record; const paths = h.engine.paths; h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths, record, tools: { ...h.tools, antigravity: agy }, env: h.env, stateDirectory: h.stateDirectory });
  await h.engine.refreshAgents();
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => h!.claudeCalls().length === 1);
});
