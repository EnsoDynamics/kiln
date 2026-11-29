/**
 * The Comet Library continuation the continuation-execution integration files share, with the
 * engine reopened on its saved record. Each file owns its harness variable, because some of its
 * tests set it themselves, so `fixture` hands the new harness to `keep` and `request` reads the
 * current one through `current`.
 */
import { recoveryRequest } from "./phase-recovery-request.js";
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

/** The person reviews the personal-seat warning under the replacement execution before its first turn. */
export async function reviewContinuationSpending(engine: Engine, waitForWork = true): Promise<void> {
  await engine.settled();
  const hold = engine.record.billing?.hold;
  const charge = hold?.observed.spending?.charges[0];
  if (!charge || charge.required !== "warning" || charge.warningId) throw new Error("Expected the new execution to need its own warning.");
  await engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: charge.readingId, kind: "warning", approved: true });
  const result = await engine.checkAgain(recoveryRequest(engine, "verify"));
  if (!result.ok) throw new Error(result.reason);
  if (waitForWork) await engine.settled();
}
