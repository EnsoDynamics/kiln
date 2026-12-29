import { afterEach, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { configureCursorOnly } from "../test-support/cursor-picker-fixture.js";
import type { BillingSummary } from "../billing/inspection.js";
import type { SessionRecord } from "../state/records.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot } from "./snapshot.js";

// The Cursor conversation Kiln hosts in tmux, which CI does not install, stands in here: it reports the launch
// prompt submitted, as the real session does once Cursor takes it, then ends. `cursor-build.integration.test.ts`
// runs the real session where tmux is installed.
const launches = vi.hoisted(() => [] as unknown[]);
vi.mock("../session/cursor-session.js", async importOriginal => ({
  ...await importOriginal<typeof import("../session/cursor-session.js")>(),
  runCursorSession: async (o: { billing: unknown; cause: "launch"; session: SessionRecord; control: { operationId: string; attemptId: string; promptDigest: string }; onSubmitted(): void }) => {
    launches.push(structuredClone(o.billing));
    const at = new Date().toISOString();
    o.session.runs.push({ startedAt: at, endedAt: at, cause: o.cause, control: { ...o.control, submitted: true }, handoff: "confirmed" });
    o.onSubmitted();
    throw new Error("The stand-in Grok Build session ended.");
  },
}));

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; launches.length = 0; });

// Cursor runs only on macOS, which CI's macOS integration job covers.
it.skipIf(process.platform !== "darwin")("shows the billing a Grok Build launch used on Grok Build's card, and keeps it after Kiln restarts (AC-BILL-04)", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  const engine = await configureCursorOnly(h);
  const bin = join(root, "bin");
  h.env.PATH = bin + delimiter + h.env.PATH;
  const panel = join(root, "cursor-usage.json");
  writeFileSync(panel, JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: 10, resetsAt: "2026-12-24T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null }));
  h.env.KILN_CURSOR_USAGE_REPORT = panel;
  await engine.refreshAgents();
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  engine.record.plan = recordedPlan(read.plan);
  engine.modelChoicesChanged(); await engine.refreshBilling(true);
  const card = (on = engine) => buildSnapshot(on).billingCards.find(one => one.agentId === "cursor");
  await waitFor(() => !!card()?.usage, 20000);
  expect(card()).toMatchObject({ agent: "Grok Build", identity: "cursor@example.test", plan: "Pro", billed: "subscription" });
  expect(card()).not.toHaveProperty("lastLaunch");

  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await waitFor(() => launches.length === 1, 30000);
  await engine.settled();
  const used = launches[0] as BillingSummary;
  expect(used).toMatchObject({ agentId: "cursor", route: "subscription", email: "cursor@example.test", plan: "Pro" });
  // The card shows the billing that launch used, as Claude Code's and Codex's do.
  expect(card()!.lastLaunch).toEqual(used);
  expect(engine.record.billing!.lastLaunch).toEqual({ cursor: used });
  // Saved with the run: the next `kiln run` shows it before Cursor runs again.
  expect(card(h.reopenFromDisk())!.lastLaunch).toEqual(used);
});
