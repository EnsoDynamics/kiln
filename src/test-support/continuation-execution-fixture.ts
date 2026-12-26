/**
 * The Comet Library continuation the continuation-execution integration files share, with the
 * engine reopened on its saved record. Each file owns its harness variable, because some of its
 * tests set it themselves, so `fixture` hands the new harness to `keep` and `request` reads the
 * current one through `current`.
 */
import { Engine } from "../engine/engine.js";
import { readPrdRecord } from "../state/records.js";
import { createCometContinuation } from "./comet-continuation-fixture.js";
import { waitFor, type Harness } from "./engine-harness.js";

export function continuationFixture(current: () => Harness, keep: (h: Harness) => void) {
  async function fixture(integrate = true) {
    const f = await createCometContinuation(); keep(f.h); const h = current(); if (integrate) f.integrate();
    h.engine.close();
    const make = () => new Engine({ paths: { ...h.engine.paths, repositoryName: "comet-library" }, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, record: readPrdRecord(h.stateDirectory)!, sleepReader: { next: async () => [] }, originRetryMs: 0 });
    h.engine = make();
    await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.billing.pending && !h.engine.billing.busy);
    return { ...f, make };
  }
  function request(proposalId: string, commandId: string) { const h = current(); return { proposalId, commandId, executionId: h.engine.record.executionId!, statusToken: h.engine.controlView().token }; }
  return { fixture, request };
}

/** A new execution continues on its signed-in subscription without another spending action. */
export async function reviewContinuationSpending(engine: Engine, waitForWork = true): Promise<void> {
  if (waitForWork) await engine.settled();
  if (engine.record.billing?.hold) throw new Error(engine.record.billing.hold.reason);
}

/** Continue prepares Git worktrees and activates the new execution before it can dispatch a session. */
export async function waitForActivation(engine: Engine): Promise<void> {
  await waitFor(() => {
    const current = engine.record.continuation;
    const accepted = current?.acceptances.find(row => row.id === current.currentAcceptanceId);
    if (accepted?.state === "blocked") throw new Error(accepted.reason ?? "Continuation blocked");
    return accepted?.state === "active" && accepted.newExecutionId === engine.record.executionId;
  });
}
