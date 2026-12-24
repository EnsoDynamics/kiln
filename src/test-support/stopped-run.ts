// Driving a stopped run in the integration tests as a caller does, and reading what its card,
// its status and its question before going on say.
import type { Engine } from "../engine/engine.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { waitFor, type ScenarioSession } from "./engine-harness.js";

let commands = 0;
/** One instruction as a caller sends it, for a phase or for the run, settled. */
export async function submit(engine: Engine, action: string, inputs: Record<string, unknown> = {}, phase?: string) {
  const id = `stopped-run-${++commands}`;
  engine.commands.submit({ command_id: id, execution_id: engine.record.executionId, status_token: engine.controlView(phase).token, action, inputs, ...(phase ? { phase } : {}) }, "caller", true);
  const receipt = () => engine.commands.all().find(one => one.command_id === id)!;
  await waitFor(() => !["accepted", "in_progress"].includes(receipt().state), 60_000);
  return receipt();
}

export const card = (engine: Engine, key: string) => buildSnapshot(engine).work!.find(one => one.key === key)!;

/** The question before going on without a fix, which the test expects to be offered. */
export const question = (engine: Engine) => { const offer = engine.markCompleteOffer(); if (!offer.offered) throw new Error(`Going on not offered: ${offer.reason}`); return offer; };

/** Closes and commits its work and never pushes it. */
export const unpushed: ScenarioSession = { actions: [{ write: { path: "src/intake.txt", content: "intake\n" } }, { close: true }, { commit: "feat: intake" }, { result: "Done; the push is blocked here." }, { exit: 0 }] };

/** A preflight's session, whose last message is `words`. */
export const preflight = (words: string, before: ScenarioSession["actions"] = []): ScenarioSession => ({ actions: [{ skill: "enso-method:build-preflight" }, ...before, { result: words }, { exit: 0 }] });
