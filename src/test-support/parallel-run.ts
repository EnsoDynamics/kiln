// A PRD run with Phases run set to In parallel (Kiln Parallel Phases): its phase documents with the
// dependencies a test gives them, and the scripted sessions that land a phase's work by the
// method's steps and can wait at a file until the test lets them go on.

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHarness, pullRequestSession, waitFor, type Harness, type HarnessOptions, type ScenarioSession } from "./engine-harness.js";
import { PHASES, prdDirectoryFiles } from "./fixture-documents.js";
import { git } from "./git-repositories.js";
import { recoveryRequest } from "./phase-recovery-request.js";
import type { Engine } from "../engine/engine.js";
import { startFixtureController } from "./controller-server.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import { scanRepository } from "../home/scan.js";
import { probeRun } from "../control/client.js";

export const FEATURE = "feature/customer-returns";

/** The fixture PRD with these phases, each given as the dependencies its document states, with any lines under its title. */
export function planOf(dependencies: string[], under: Record<string, string> = {}): Record<string, string> {
  const files = prdDirectoryFiles();
  for (const name of Object.keys(PHASES)) delete files[name];
  dependencies.forEach((text, index) => {
    const id = String(index + 1);
    files[`phase-${id}-part.md`] = `# Phase ${id}: Part ${id}\n\n${under[id] ? `${under[id]}\n\n` : ""}## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${text}\n`;
  });
  return files;
}

/** The method's landing steps, as a parallel phase's session runs them, tried again when another phase lands first. */
export const landOn = (branch: string) => ({ bash: `for attempt in 1 2 3 4 5 6; do git fetch -q origin; if git rev-parse -q --verify origin/${branch} >/dev/null; then git rebase -q origin/${branch}; else git rebase -q ${branch}; fi && git push -q origin HEAD:${branch} && break; done` });
export const LAND = landOn(FEATURE);

/** A parallel phase's session; `waits` holds it before its first file, `hold` after it has landed. */
export function parallelSession(file: string, options: { land?: boolean; close?: boolean; hold?: string; waits?: string; split?: { id: string; slug: string; title: string; closed?: boolean }[]; branch?: string } = {}): ScenarioSession {
  const held = (path: string | undefined) => path ? [{ touch: `${path}.here` }, { waitForFile: path }] : [];
  return { actions: [
    { skill: "enso-method:implement-from-requirements" },
    ...held(options.waits),
    { write: { path: file, content: `${file}\n` } },
    ...(options.split ? [{ split: options.split }] : options.close === false ? [] : [{ close: true }]),
    { commit: `feat: ${file}` },
    ...(options.land === false ? [] : [options.branch ? landOn(options.branch) : LAND]),
    ...held(options.hold),
    { result: "The phase is finished." },
    { exit: 0 },
  ] };
}

/** A harness whose phases state `dependencies`, with In parallel chosen before Start. */
export async function parallelHarness(dependencies: string[], sessions: ScenarioSession[], options: Partial<HarnessOptions> & { atMost?: 2 | 3 } = {}) {
  const { atMost, ...rest } = options;
  const h = await createHarness({ files: planOf(dependencies), sessions, ...rest });
  const changed = await h.engine.changeSettings({ phasesRun: { choice: "in_parallel", ...(atMost ? { atMost } : {}) } });
  if (!changed.ok) throw new Error(changed.reason);
  const prd = h.engine.worktreePath;
  const own = (phase: string) => join(h.sandbox.root, ".worktrees", `customer-returns-phase-${phase}`, "acme-shop");
  const run = (cwd: string, ...args: string[]) => git(h.sandbox, cwd, ...args).trim();
  const branches = () => run(h.repository, "branch", "--format=%(refname:short)").split("\n").sort();
  return { h, prd, own, run, branches };
}

/** Files a session waits at, by name, under the harness's folder. */
export function gates(h: Harness) {
  const path = (name: string) => join(h.sandbox.root, `gate-${name}`);
  return { path, reached: (...names: string[]) => waitFor(() => names.every(name => existsSync(`${path(name)}.here`))), open: (name: string) => writeFileSync(path(name), "") };
}

/**
 * A parallel run whose sessions are scripted by phase once its folders are known, with the gates
 * they wait at and what its phases are doing.
 *
 *   const { h, gate, script, done } = await drivenRun(["None", "None", "1"]);
 *   script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], … });
 */
export async function drivenRun(dependencies: string[], options: Parameters<typeof parallelHarness>[2] = {}) {
  const made = await parallelHarness(dependencies, [], options);
  const script = (phaseSessions: Record<string, ScenarioSession[]>, rest: { sessions?: ScenarioSession[]; auditSessions?: unknown[]; preflightSessions?: ScenarioSession[] } = {}) =>
    writeFileSync(made.h.scenarioPath, JSON.stringify({ ...rest, phaseSessions, sessions: rest.sessions ?? [pullRequestSession()] }));
  const doing = (engine = made.h.engine) => engine.phasesInProgress();
  const done = (phase: string) => waitFor(() => made.h.engine.record.phases[phase]?.doneAt !== undefined);
  return { ...made, gate: gates(made.h), script, doing, done };
}

/** Check again, then Mark complete on the run it left, as a person presses them. */
export async function markComplete(engine: Engine) {
  const checked = await engine.checkAgain(recoveryRequest(engine, "verify"));
  if (!checked.ok) throw new Error(checked.reason);
  await engine.settled();
  const offer = engine.markCompleteOffer();
  if (!offer.offered) throw new Error(`Mark complete not offered: ${offer.reason}`);
  engine.commands.submit({ command_id: "mark-complete", execution_id: engine.record.executionId, status_token: engine.controlView().token, action: "waive-and-advance", inputs: { check_run_id: offer.checkRunId, via: "browser" } }, "caller", true);
  await engine.commands.settled();
}

/**
 * The home screen's line for a parallel run, as a home that finds it running reads it: the run
 * answers through a controller of its own, the home probes it and places the line.
 *
 *   const line = await homeItem(h, engine);  // { group: "workingNow", state: { kind: "usage_limit", words: "Waiting for usage · Phases 1 and 3 · …" } }
 */
export async function homeItem(h: Harness, engine: Engine = h.engine) {
  const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
  try { return await homeLine(h); } finally { hosted.release(); await hosted.server.close(); }
}

/**
 * The home screen's line for a run whose controller already answers. A probe the run is too busy to
 * answer in time is asked again, since the home keeps the last answer rather than show it unreadable.
 */
export async function homeLine(h: Harness) {
  const read = async () => {
    const work = readWork(stateRoot(h.env), h.stateDirectory);
    return (await scanRepository({ git: { git: "git", env: h.env }, repository: { name: "acme-shop", path: h.repository }, works: [work], probe: probeRun, setAside: { schemaVersion: 1, repositories: {} } })).items[0]!;
  };
  let line = await read();
  await waitFor(async () => line.state?.kind !== "unreadable" || (line = await read()).state?.kind !== "unreadable");
  return line;
}
