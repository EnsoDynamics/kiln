import { inspectCursor } from "../billing/cursor.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { createSandbox } from "../test-support/git-repositories.js";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, landingSession, type Harness } from "../test-support/engine-harness.js";
import { buildSnapshot } from "./snapshot.js";
import { ACTIONS } from "../control/commands.js";
import { commandContracts } from "../control/help.js";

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
  expect(engine.billing.view.next!.spending!.charges).toEqual([expect.objectContaining({ required: "paid", route: "Anthropic API", payer: "fixture-payer",
    trigger: "API inference, including delegated work, from the first request", exposure: "Organization limit unreadable, potentially uncapped" })]);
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

it("reads the Grok Build account again when one read fails, and holds only when it fails twice", async () => {
  const sandbox = createSandbox();
  try {
    const executable = installCursorPicker(sandbox.root);
    const fails = join(sandbox.root, "team-fails");
    const read = (count: number) => { writeFileSync(fails, String(count)); return inspectCursor(executable, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_TEAM_FAILS: fails }, AbortSignal.timeout(20000), "composer-2.5"); };
    const once = await read(1);
    expect(once.readinessError ?? "").not.toMatch(/Cannot identify the signed-in Grok Build user/);
    expect(once.evidence).toMatchObject({ agentId: "cursor", subscription: true });
    expect((await read(2)).readinessError).toMatch(/Cannot identify the signed-in Grok Build user/);
  } finally { await sandbox.cleanup(); }
});

it("requires an identified personal Grok Build route and denies unqualified external or delegated payers", async () => {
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

// AC-SPEND-03: an accepted metered route belongs to its execution. Nothing a person or bot can
// call withdraws it, and the next execution, after a reset, warns again before any request.
it("offers no way to withdraw an accepted metered route, and a new execution asks again", async () => {
  harness = await createHarness({ reviewSpending: false, sessions: [landingSession()] });
  const { env } = harness;
  env.ANTHROPIC_API_KEY = "fixture-billing-key";
  env.KILN_STANDIN_API_ORG = "fixture-payer";
  await harness.engine.refreshBilling(true);
  const first = harness.engine.record.executionId!;
  const accepted = await harness.engine.billingCommand("approval", { executionId: first, readingId: harness.engine.billing.view.next!.readingId, approved: true, kind: "paid" });
  expect(accepted.canLaunch).toBe(true);
  // No control action and no `kiln` command clears, withdraws or revokes a spending choice.
  const withdrawal = /clear|withdraw|revoke|spending|billing|approval/i;
  expect(ACTIONS.filter(action => withdrawal.test(action))).toEqual([]);
  expect(commandContracts.filter(contract => contract.path.some(part => withdrawal.test(part)))).toEqual([]);
  for (const action of ["withdraw", "clear-billing", "revoke"]) {
    expect(() => harness!.engine.commands.submit({ command_id: `try-${action}`, execution_id: first, status_token: harness!.engine.controlView().token, action, inputs: {} } as never, "caller", true)).toThrow(/Invalid command identity, action or inputs/);
  }
  expect(await harness.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await harness.engine.settled();
  const calls = harness.claudeCalls().length;
  expect(calls).toBeGreaterThan(0);
  expect(harness.engine.record.billing!.spending!.decisions.map(d => d.id)).toEqual([accepted.decisionId]);
  // A reset starts a new execution.
  harness.engine.commands.submit({ command_id: "reset-execution", execution_id: first, status_token: harness.engine.controlView().token, action: "reset", inputs: {} }, "caller", true);
  await harness.engine.commands.settled();
  const next = harness.reopenFromDisk();
  expect(next.record.executionId).not.toBe(first);
  await next.refreshAgents(); await next.refreshBilling(true);
  expect(next.billing.view).toMatchObject({ canLaunch: false, decisions: [], next: { canApprove: true, spending: { permitted: false, charges: [{ required: "paid", payer: "fixture-payer" }] } } });
  expect(next.billing.view.next!.spending!.charges[0]!.paidId).toBeUndefined();
  expect(await next.start({ refinementConfirmed: true })).toMatchObject({ ok: false });
  expect(harness.claudeCalls()).toHaveLength(calls);
});
