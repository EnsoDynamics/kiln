import { inspectCursor } from "../billing/cursor.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { createSandbox } from "../test-support/git-repositories.js";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, landingSession, type Harness } from "../test-support/engine-harness.js";
import { buildSnapshot } from "./snapshot.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); });
it("holds Start for unchecked terms and allows independent advance consent and offline withdrawal without model work", async () => {
  harness = await createHarness({ reviewSpending: false, sessions: [landingSession()] });
  const { engine } = harness;
  harness.env.KILN_STANDIN_VERSION = "2.1.332";
  await engine.refreshBilling(true);
  const check = engine.billing.view.next!;
  expect(check.spending).toMatchObject({ permitted: false, charges: [{ required: "warning", payer: "alex@acme-shop.dev" }] });
  expect((await engine.start({ refinementConfirmed: true })).ok).toBe(false);
  const body = { executionId: engine.record.executionId!, readingId: check.readingId, approved: true };
  const paid = await engine.billingCommand("approval", { ...body, kind: "paid" });
  expect(paid.canLaunch).toBe(false);
  const warning = await engine.billingCommand("approval", { ...body, kind: "warning" });
  expect(warning.canLaunch).toBe(true);
  const reopened = harness.reopenFromDisk();
  await reopened.refreshBilling(true);
  expect(buildSnapshot(reopened).agents.find(a => a.agentId === "claude_code")?.billing?.next?.spending?.permitted).toBe(true);
  harness.env.ANTHROPIC_API_KEY = "synthetic-unattributed-override";
  await reopened.refreshBilling(true);
  expect(reopened.billing.view.next?.spending?.unavailable).toContain("billing organization");
  for (let i = 0; i < 2; i++) await reopened.billingCommand("clear", { executionId: body.executionId, decisionId: paid.decisionId });
  expect(reopened.billing.view.decisions?.map(d => d.id)).toEqual([warning.decisionId]);
  expect(harness.claudeCalls()).toHaveLength(0);
});

it("requires separate authority for Pro delegates, retains each decision after restart, and refuses a wider cap before submission", async () => {
  harness = await createHarness({ reviewSpending: false, sessions: [landingSession()] });
  const { engine, env, sandbox } = harness;
  const account = join(sandbox.root, "payer.json");
  const report = join(sandbox.root, "limits.jsonl");
  env.KILN_STANDIN_ACCOUNT = account;
  env.KILN_STANDIN_USAGE = report;
  writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", orgId: "personal-org", email: "person@example.test", subscriptionType: "pro" }));
  const usage = (cap?: number) => writeFileSync(report, JSON.stringify({ usage_report: { rate_limits: { limits: [], extra_usage: { is_enabled: false, monthly_limit: cap, currency: "USD" } } } }));
  env.ANTHROPIC_DEFAULT_OPUS_MODEL = "claude-opus-4-6[1m]";
  env.KILN_STANDIN_MODELS = join(sandbox.root, "delegate-models.json");
  writeFileSync(env.KILN_STANDIN_MODELS, JSON.stringify({
    ...JSON.parse(readFileSync(new URL("../../test/fixtures/proof-gate-1/supported-models.json", import.meta.url), "utf8")),
    agents: [{ name: "reviewer", description: "Review work", model: "claude-sonnet-4-6[1m]" }],
  }));
  usage(5000);
  await engine.refreshBilling(true);
  const charges = engine.billing.view.next!.spending!.charges;
  expect(charges.map(c => c.required)).toEqual(["warning", "paid", "paid", "paid"]);
  expect(charges[1]!.trigger).toContain("Fable");
  expect(charges[1]!.exposure).toMatch(/50.00 per month/);
  const accept = (index: number) => engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: charges[index]!.readingId, kind: charges[index]!.required, approved: true });
  await accept(0);
  expect((await engine.start({ refinementConfirmed: true })).ok).toBe(false);
  await accept(1);
  expect(charges[2]!.trigger).toContain("sonnet-4-6[1m]");
  expect(engine.billing.view.canLaunch).toBe(false);
  await accept(2);
  expect(charges[3]!.trigger).toContain("opus-4-6[1m]");
  await accept(3);
  const restored = harness.reopenFromDisk();
  await restored.refreshAgents();
  expect(restored.billing.view.canLaunch).toBe(true);
  usage();
  expect((await restored.start({ refinementConfirmed: true })).ok).toBe(false);
  expect(restored.billing.view.next?.spending?.charges[1]?.exposure).toContain("potentially uncapped");
  expect(harness.claudeCalls()).toHaveLength(0);
});

it("requires an identified personal Cursor route and denies unqualified external or delegated payers", async () => {
  const sandbox = createSandbox();
  try {
    const executable = installCursorPicker(sandbox.root);
    for (const [profile, model, remedy] of [
      ["managed", "composer-2.5", "workspace owner"],
      ["unidentified-team", "composer-2.5", "active team"],
      ["external", "composer-2.5", "AWS inference payer"],
      ["personal", "unqualified-model", "delegated models"],
    ] as const) {
      const read = await inspectCursor(executable, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: profile }, AbortSignal.timeout(10000), model);
      expect(read.readinessError).toContain(remedy);
      expect(read.evidence).toBeUndefined();
    }
  } finally { await sandbox.cleanup(); }
});
