// `kiln run` with Antigravity CLI picked, as a person starts it (Kiln Antigravity CLI AC-RUN-04):
// the run finds `agy` on the person's PATH itself and reaches Antigravity only through it. Real
// git, the run's own command, the stand-in claude and gh, and the stand-in `agy` on the PATH.

import { renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as auditWorkflow from "./audit/workflow.js";
import type { Snapshot } from "./engine/snapshot.js";
import { runKilnCommand } from "./kiln-command.js";
import { installCodexMetadataFixture } from "./test-support/codex-metadata-fixture.js";
import { installAgy, methodSkillFiles, usageWith } from "./test-support/agy-stand-in.js";
import { waitFor } from "./test-support/engine-harness.js";
import { FOLDER, prdDirectoryFiles } from "./test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, fixtureAgentPath, git, installStandIns, type Sandbox } from "./test-support/git-repositories.js";
import { writeSettings } from "./test-support/model-choices.js";
import { reservePortRange } from "./test-support/os-ports.js";

beforeEach(() => { vi.spyOn(auditWorkflow, "auditNext").mockResolvedValue("final_delivery"); });
let sandbox: Sandbox | undefined;
afterEach(() => { vi.restoreAllMocks(); sandbox?.cleanup(); sandbox = undefined; });

const ROWS = ["demanding", "standard", "mechanical", "audits", "preflight", "pull_request"] as const;

it("finds agy on the person's PATH and reads Antigravity CLI's account only by running it (AC-RUN-04), and finds it and a Codex CLI put there since on Check again (Kiln Follow Your Run UI AC-START-07)", async () => {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "acme-shop");
  const repository = createRepository(sandbox, "acme-shop", origin.url);
  commitFiles(sandbox, repository, `docs/prds/${FOLDER}`, prdDirectoryFiles());
  git(sandbox, repository, "push", "-q", "origin", "develop");
  const bin = join(sandbox.root, "bin");
  installStandIns(bin);
  const agy = installAgy(sandbox.root);
  agy.setFacts({ skills: methodSkillFiles(sandbox.root), usage: usageWith({ "gemini-5h": 0.42 }) });
  writeFileSync(join(sandbox.root, "gh-state.json"), JSON.stringify({ pulls: [] }));
  writeFileSync(join(sandbox.root, "scenario.json"), JSON.stringify({ sessions: [] }));
  // Codex CLI does the pull request and isn't installed when Kiln opens: its folder is on the PATH, without it.
  const codex = installCodexMetadataFixture(sandbox);
  const away = `${codex.executable}.away`;
  renameSync(codex.executable, away);
  // Neither is Antigravity CLI, which does the rest.
  renameSync(agy.executable, `${agy.executable}.away`);
  const base = Object.fromEntries(Object.entries(sandbox.env).filter(([key]) => key.toUpperCase() !== "PATH"));
  // `agy` is found only through the PATH: no test hands Kiln its location.
  const env = { ...base, ...agy.env, KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA, PATH: fixtureAgentPath(sandbox.env, bin, agy.folder, dirname(codex.executable)), KILN_STANDIN_SCENARIO: join(sandbox.root, "scenario.json"), KILN_STANDIN_GH_STATE: join(sandbox.root, "gh-state.json"), KILN_PORT_RANGE: await reservePortRange() };
  const neon = { agentId: "antigravity", family: "gemini-neon", effort: "high" } as const;
  writeSettings(env, { mode: "recommended", rows: Object.fromEntries(ROWS.map(row => [row, { first: row === "pull_request" ? { agentId: "codex", family: "sol", effort: "high" } as const : neon, fallbacks: [] }])) });

  const signals = new EventEmitter();
  let resolveAddress!: (address: string) => void;
  const address = new Promise<string>(resolve => (resolveAddress = resolve));
  const done = runKilnCommand(["run", `docs/prds/${FOLDER}/`], { cwd: repository, env, stdout: { write: () => true }, stderr: { write: () => true }, signals, openBrowser: async () => ({ kind: "opened" }), onServing: resolveAddress });
  const at = await address;
  const token = /<meta name="kiln-token" content="([0-9a-f]+)">/.exec(await (await fetch(at)).text())![1]!;
  const snapshot = async () => (await (await fetch(`${new URL(at).origin}/api/snapshot`, { headers: { "X-Kiln-Token": token } })).json()) as Snapshot;
  // The card holds Start for both, then Check again, once they are installed, lets go of it with Kiln still open.
  const held = async () => (await snapshot()).start!.holds.map(hold => hold.text);
  await waitFor(async () => { const said = await held(); return ["Codex", "Antigravity"].every(agent => said.some(text => text.startsWith(agent) && /not on PATH|isn't ready|isn’t installed/.test(text))); });
  renameSync(away, codex.executable); renameSync(`${agy.executable}.away`, agy.executable);
  const pressed = await fetch(`${new URL(at).origin}/api/start/check`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: new URL(at).origin } });
  expect(await pressed.json()).toEqual({ ok: true });
  const { problem, spendingHold } = (await snapshot()).settings.models;
  expect({ problem, spendingHold }).toEqual({ problem: undefined, spendingHold: undefined });
  let entry: Snapshot["agents"][number] | undefined;
  await waitFor(async () => { entry = (await snapshot()).agents.find(one => one.agentId === "antigravity"); return !!entry && !entry.pending && !!entry.account; });

  // The account the entry shows is the one the PATH's `agy` reported: its plan and its Gemini 5-hour limit.
  expect(entry!.account!.error).toBeUndefined();
  expect(entry!.account!.plan).toBe("Google AI Ultra");
  expect(entry!.account!.limits?.find(limit => limit.id === "gemini-5h")?.percent).toBe(58);
  // Every Antigravity reading the run made went through that program.
  expect(agy.runs().length).toBeGreaterThan(0);

  signals.emit("SIGINT");
  expect(await done).toBe(130);
});
