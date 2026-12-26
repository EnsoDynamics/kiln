// A Kiln started again on work it had left unfinished (Kiln Home Status and Navigation AC-GROUP-05):
// a Pause now not yet released is under Working now once that Kiln answers, through the real
// controller, the home's probe and its scan; a setup after Start is finished, through a real
// `kiln run`, before that Kiln answers.
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { probeRun, type RunProbe } from "../control/client.js";
import { runKilnCommand } from "../kiln-command.js";
import type { PrdRecord } from "../state/records.js";
import { prdStateDirectory } from "../state/state-files.js";
import { FOLDER, prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, fixtureAgentPath, git, installKiln, installStandIns } from "../test-support/git-repositories.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { readWork } from "../control/private-state.js";
import { processStartTime } from "../platform/process-start-time.js";
import { stateRoot } from "../state/state-files.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { readGate } from "../live/gate.js";
import { scanRepository } from "./scan.js";
import { soleHold } from "../test-support/holds.js";

const darwin = it.skipIf(process.platform !== "darwin");
let h: Harness | undefined; let hosted: Awaited<ReturnType<typeof startFixtureController>> | undefined;
afterEach(async () => { hosted?.release(); await hosted?.server.close(); hosted = undefined; await h?.cleanup(); h = undefined; });

// Catches a Kiln restarted on an unreleased Pause now whose process has ended still appearing as Working now or Needs you instead of Idle with "Pausing phase 1" (Kiln Run It Again AC-LIVE-01, Kiln Home Status and Navigation AC-GROUP-05).
darwin("places a Kiln restarted on a Pause now whose process has ended under Idle, keeping Pausing words without counting time, until the pause releases (AC-LIVE-01, AC-GROUP-05)", async () => {
  h = await createHarness({ sessions: [] });
  const harness = h;
  harness.env.KILN_STANDIN_VERSION = "2.1.311";
  mkdirSync(join(harness.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
  const release = join(harness.sandbox.root, "release");
  writeFileSync(harness.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ runUntil: { command: "npm test -- src/refunds", file: release } }, { bash: "echo after" }, { result: "" }] }] }));
  await harness.engine.start({ refinementConfirmed: true });
  hosted = await startFixtureController({ engine: harness.engine, folderName: "customer-returns", featureName: "Returns", token: harness.engine.record.token });
  const gateOf = () => readGate(harness.engine.latestSession("1")!.runs.at(-1)!.live!.gateDirectory);
  await waitFor(() => !!harness.engine.latestSession("1")?.runs.at(-1)?.live && Object.values(gateOf().operations).some(o => o.label?.input === "npm test -- src/refunds"));
  const target = harness.engine.liveTarget()!;
  const origin = `http://127.0.0.1:${hosted.port}`;
  const pressed = await fetch(`${origin}/api/live/take-over`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": harness.engine.record.token, "Content-Type": "application/json" }, body: JSON.stringify({ instructionId: "pause", target }) });
  expect(pressed.status).toBe(202);
  // Claude holds the conversation in a terminal, so the pause can't release.
  const registry = join(harness.env.CLAUDE_CONFIG_DIR!, "sessions", "open.json");
  writeFileSync(registry, JSON.stringify({ pid: process.pid, sessionId: target.providerSessionId, procStart: await processStartTime(process.pid) }));
  writeFileSync(release, "done");
  await harness.engine.settled();
  await waitFor(async () => { await harness.engine.reconcileTakeover(); return harness.engine.liveView()?.pauseNow?.obstacle?.code === "terminal_in_use"; });
  expect(soleHold(harness.engine.record)!.releasedAt).toBeUndefined();
  hosted.release(); await hosted.server.close(); hosted = undefined;

  // `kiln run` starts again: it carries the pause on, and answers while the pause waits for its release.
  const again = harness.reopenFromDisk();
  expect(await again.prepare()).toEqual({ ok: true });
  await again.decide({ review: true });
  hosted = await startFixtureController({ engine: again, folderName: "customer-returns", featureName: "Returns", token: again.record.token });
  const work = () => readWork(stateRoot(harness.env), harness.stateDirectory);
  const scan = async () => (await scanRepository({ git: { git: "git", env: harness.env }, repository: { name: "acme-shop", path: harness.repository }, works: [work()], probe: probeRun, setAside: { schemaVersion: 1, repositories: {} } })).items[0]!;
  expect(soleHold(again.record)!.releasedAt).toBeUndefined();
  const probed = await probeRun(work());
  expect(probed).toMatchObject({ feature: "needs_you", line: { working: false, held: false, paused: true, words: { kind: "pausing", label: "Pausing phase 1" } } });
  expect(probed.line).not.toHaveProperty("doing");
  expect(await scan()).toMatchObject({ group: "idle", state: { kind: "paused", words: "Pausing phase 1" } });

  // Once the terminal lets go, the pause releases: the run is paused, and no longer working.
  unlinkSync(registry);
  await waitFor(async () => { await again.reconcileTakeover(); return soleHold(again.record)?.releasedAt !== undefined; }, 15000);
  expect(await probeRun(work())).toMatchObject({ line: { working: false, paused: true } });
  expect(await scan()).toMatchObject({ group: "idle", state: { kind: "paused" } });
}, 120000);

// Catches a restarted Kiln that answers while it carries on its setup after Start: it would answer as not working.
it("finishes a setup after Start left unfinished before the restarted Kiln answers (AC-GROUP-05)", async () => {
  const sandbox = createSandbox();
  try {
    const product = createRepository(sandbox, "product", createGithubOrigin(sandbox, "acme", "product").url);
    commitFiles(sandbox, product, `docs/prds/${FOLDER}`, prdDirectoryFiles());
    git(sandbox, product, "push", "-q", "origin", "develop");
    const bin = join(sandbox.root, "bin");
    installStandIns(bin); installKiln(bin);
    const scenario = join(sandbox.root, "scenario.json");
    writeFileSync(scenario, JSON.stringify({ sessions: [] }));
    writeFileSync(join(sandbox.root, "gh-state.json"), JSON.stringify({ pulls: [] }));
    const base = Object.fromEntries(Object.entries(sandbox.env).filter(([key]) => key.toUpperCase() !== "PATH"));
    const env: NodeJS.ProcessEnv = { ...base, PATH: fixtureAgentPath(sandbox.env, bin), KILN_STANDIN_SCENARIO: scenario, KILN_STANDIN_GH_STATE: join(sandbox.root, "gh-state.json"), KILN_PORT_RANGE: await reservePortRange(), KILN_NO_BROWSER: "1" };
    const kilnRun = (runEnv: NodeJS.ProcessEnv) => {
      const signals = new EventEmitter();
      let served!: (address: string) => void;
      const address = new Promise<string>(resolve => (served = resolve));
      const done = runKilnCommand(["run", `docs/prds/${FOLDER}/`], { cwd: product, env: runEnv, stdout: { write: () => true }, stderr: { write: () => true }, signals, openBrowser: async () => ({ kind: "opened" as const }), onServing: served });
      return { done, signals, address };
    };
    // The first `kiln run` writes the record; the setup Start began is then left unfinished, as a Ctrl+C after Start's save leaves it.
    const first = kilnRun(env);
    await first.address; first.signals.emit("SIGINT"); await first.done;
    const stateDirectory = prdStateDirectory(stateRoot(env), product, "product", `docs/prds/${FOLDER}`);
    const recordPath = join(stateDirectory, "prd.json");
    const record = JSON.parse(readFileSync(recordPath, "utf8")) as PrdRecord;
    record.startedAt = "2026-12-05T08:00:00.000Z"; record.refinementConfirmedAt = record.startedAt;
    record.repositories = [{ name: "product", kind: "prd", mainCheckoutPath: product, github: "acme/product", baseBranch: "develop", worktreePath: join(sandbox.root, ".worktrees", FOLDER, "product"), baseCommit: git(sandbox, product, "rev-parse", "develop").trim() }] as PrdRecord["repositories"];
    writeFileSync(recordPath, JSON.stringify(record));
    const setUp = () => (JSON.parse(readFileSync(recordPath, "utf8")) as PrdRecord).repositories.every(entry => entry.setupCompletedAt !== undefined);

    // Adding the worktree takes a while, so the home's probe samples the restarted Kiln throughout its setup.
    const slow = join(sandbox.root, "slow-git");
    mkdirSync(slow);
    const realGit = execFileSync("which", ["git"], { encoding: "utf8", env }).trim();
    writeFileSync(join(slow, "git"), `#!/bin/sh\nfor arg in "$@"; do [ "$arg" = worktree ] && sleep 0.5; done\nexec '${realGit}' "$@"\n`, { mode: 0o755 });
    const again = kilnRun({ ...env, PATH: slow + delimiter + env.PATH });
    const samples: { during: boolean; probe: RunProbe }[] = [];
    let serving = false;
    void again.address.then(() => { serving = true; });
    for (const until = Date.now() + 60_000; !(serving && setUp()) && Date.now() < until;) {
      const probe = await probeRun(readWork(stateRoot(env), stateDirectory), Date.now() + 500);
      samples.push({ during: !setUp(), probe });
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    expect(setUp()).toBe(true);
    expect(samples.filter(one => one.during).length).toBeGreaterThan(2);
    // No answer comes while the setup runs: the Kiln finishes it first, then answers.
    expect(samples.filter(one => one.during && one.probe.feature !== undefined)).toEqual([]);
    expect((await probeRun(readWork(stateRoot(env), stateDirectory))).feature).toEqual(expect.any(String));
    again.signals.emit("SIGINT"); await again.done;
  } finally { sandbox.cleanup(); }
}, 120000);
