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
it("starts on a subscription and obtains a separate metered acceptance before using the API", async () => {
  harness = await createHarness({ reviewSpending: false, sessions: [landingSession()] });
  const { engine, env } = harness;
  await engine.refreshBilling(true);
  expect(engine.billing.view.next?.spending).toMatchObject({ permitted: true, charges: [{ required: "subscription", payer: "alex@acme-shop.dev" }] });
  expect(engine.billing.view.decisions).toEqual([]);
  env.ANTHROPIC_API_KEY = "fixture-billing-key";
  env.KILN_STANDIN_API_ORG = "fixture-payer";
  await engine.refreshBilling(true);
  expect((await engine.start({ refinementConfirmed: true })).ok).toBe(false);
  const body = { executionId: engine.record.executionId!, readingId: engine.billing.view.next!.readingId, approved: true, kind: "paid" };
  const accepted = await engine.billingCommand("approval", body);
  expect(accepted.canLaunch).toBe(true);
  const reopened = harness.reopenFromDisk();
  await reopened.refreshBilling(true);
  expect(buildSnapshot(reopened).agents.find(a => a.agentId === "claude_code")?.billing?.next?.spending?.permitted).toBe(true);
  await expect(reopened.billingCommand("clear", { executionId: body.executionId, decisionId: accepted.decisionId })).rejects.toMatchObject({ code: "invalid_request" });
  expect(reopened.billing.view.decisions?.map(d => d.id)).toEqual([accepted.decisionId]);
  expect(harness.claudeCalls()).toHaveLength(0);
});

it("shows Pro delegate credit use and continues under the subscription settings after restart", async () => {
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
  expect(charges.map(c => c.required)).toEqual(Array(4).fill("subscription"));
  expect(charges[1]!.trigger).toContain("Fable");
  expect(charges[1]!.exposure).toMatch(/50.00 per month/);
  expect(charges[2]!.trigger).toContain("sonnet-4-6[1m]");
  expect(charges[3]!.trigger).toContain("opus-4-6[1m]");
  expect(engine.billing.view.decisions).toEqual([]);
  const restored = harness.reopenFromDisk();
  await restored.refreshAgents();
  expect(restored.billing.view.canLaunch).toBe(true);
  usage();
  await restored.refreshBilling(true);
  expect(restored.billing.view.canLaunch).toBe(true);
  expect(restored.billing.view.next?.spending?.charges[1]?.exposure).toContain("potentially uncapped");
  expect(harness.claudeCalls()).toHaveLength(0);
});

it("reads the Cursor account again when one read fails, and holds only when it fails twice", async () => {
  const sandbox = createSandbox();
  try {
    const executable = installCursorPicker(sandbox.root);
    const fails = join(sandbox.root, "team-fails");
    const read = (count: number) => { writeFileSync(fails, String(count)); return inspectCursor(executable, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_TEAM_FAILS: fails }, AbortSignal.timeout(20000), "composer-2.5"); };
    const once = await read(1);
    expect(once.readinessError ?? "").not.toMatch(/Cannot identify the signed-in Cursor user/);
    expect(once.evidence).toMatchObject({ agentId: "cursor", subscription: true });
    expect((await read(2)).readinessError).toMatch(/Cannot identify the signed-in Cursor user/);
  } finally { await sandbox.cleanup(); }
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
