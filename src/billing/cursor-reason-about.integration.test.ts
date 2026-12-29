// Kiln Home Status and Navigation AC-BILL-06 (BILL-002): when Kiln can't use a Cursor route, the
// reading says whether its reason is about the whole account, for the account's card, or about
// the selected model, for the rows of the activities that chose it. Each cause is read from the
// native-CLI stand-in by `inspectCursor` itself.
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CURSOR_SESSIONS_UNSUPPORTED, inspectCursor, inspectCursorContinuation, readCursorAccount } from "./cursor.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { BillingAuthority, newBillingState } from "./authority.js";
import type { Inspection } from "./inspection.js";
import { createSandbox } from "../test-support/git-repositories.js";

let sandbox: ReturnType<typeof createSandbox>;
let cursor: string;
beforeAll(() => { sandbox = createSandbox(); cursor = installCursorPicker(sandbox.root); });
afterAll(async () => { await sandbox.cleanup(); });
const inspect = (env: NodeJS.ProcessEnv, model = "composer-2.5") =>
  inspectCursor(cursor, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", ...env }, AbortSignal.timeout(20000), model);

describe("a Grok Build reason about the account", () => {
  it.each([
    ["an API key routes Grok Build elsewhere", { CURSOR_API_KEY: "fixture-key" }, /^CURSOR_API_KEY or CURSOR_API_ENDPOINT routes Grok Build through an API connection/],
    ["an API endpoint routes Grok Build elsewhere", { CURSOR_API_ENDPOINT: "https://example.invalid" }, /^CURSOR_API_KEY or CURSOR_API_ENDPOINT routes Grok Build through an API connection/],
    ["an agent host is set", { KILN_CURSOR_FIXTURE_HOST: "fixture-host" }, /uses an agent host/],
    ["the plan isn't Pro", { KILN_CURSOR_FIXTURE_TIER: "Business" }, /this account's Business plan has not been qualified/],
    ["the CLI reports no version", { KILN_CURSOR_FIXTURE_NO_VERSION: "1" }, /didn't report its version/],
  ])("is marked about the account when %s, even for a qualified model", async (_, env, reason) => {
    const read = await inspect(env);
    expect(read.readinessError).toMatch(reason);
    expect(read.readinessError).not.toContain("composer-2.5");
    expect(read).not.toHaveProperty("reasonAbout");
  });

  it("wins over a reason about the model when both apply", async () => {
    const read = await inspect({ CURSOR_API_KEY: "fixture-key" }, "gpt-5.5");
    expect(read.readinessError).toMatch(/^CURSOR_API_KEY/);
    expect(read).not.toHaveProperty("reasonAbout");
  });
});

describe("a Grok Build reason about the model", () => {
  it("is kept only for a model outside the qualified list on an account Kiln can otherwise use", async () => {
    const read = await inspect({}, "gpt-5.5");
    expect(read).toMatchObject({ reasonAbout: "model", readinessError: expect.stringMatching(/^Grok Build has not established every payer for gpt-5\.5 /) });
  });
});

// Technical design, "Phase 10 session driver on Cursor CLI 2.x": Kiln's session driver is proven on Cursor CLI 2.x, so a launch
// or resume there is checked like any other, and an older CLI is refused with a reason about the account.
describe("Grok Build versions", () => {
  const older = { KILN_CURSOR_FIXTURE_VERSION: "2026.11.22-e9042b2" };

  it("launches on Grok Build 2.x, the versions the driver was qualified on", async () => {
    for (const version of ["2.0.13", "2.0.15"]) expect((await inspect({ KILN_CURSOR_FIXTURE_VERSION: version })).readinessError).toBeUndefined();
  });

  it("refuses a launch on a later major version the driver was not qualified on", async () => {
    expect((await inspect({ KILN_CURSOR_FIXTURE_VERSION: "3.0.0" })).readinessError).toBe(CURSOR_SESSIONS_UNSUPPORTED);
  });

  it("resumes a conversation on Grok Build 2.x", async () => {
    const read = await inspectCursorContinuation(cursor, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_VERSION: "2.0.13" }, AbortSignal.timeout(20000));
    expect(read.readinessError).toBeUndefined();
  });

  it("refuses a launch of a qualified model on an older CLI, about the account, and reads no usage for it", async () => {
    const count = `${sandbox.root}/older-usage-reads.txt`;
    const read = await inspect({ ...older, KILN_CURSOR_USAGE_COUNT: count });
    expect(read.readinessError).toBe(CURSOR_SESSIONS_UNSUPPORTED);
    expect(read).not.toHaveProperty("reasonAbout");
    expect(existsSync(count)).toBe(false);
  });

  it("still refuses an unqualified model on an older CLI for the model, not the CLI", async () => {
    expect(await inspect(older, "gpt-5.5")).toMatchObject({ reasonAbout: "model", readinessError: expect.stringMatching(/^Grok Build has not established every payer for gpt-5\.5 /) });
  });

  it("refuses to resume a conversation on an older CLI", async () => {
    const read = await inspectCursorContinuation(cursor, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", ...older }, AbortSignal.timeout(20000));
    expect(read.readinessError).toBe(CURSOR_SESSIONS_UNSUPPORTED);
  });

  it("still reads the account and its Grok Build models pool on an older CLI", async () => {
    const reading = await readCursorAccount(cursor, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", ...older }, AbortSignal.timeout(20000));
    expect(reading).toMatchObject({ account: { plan: "Pro" }, usage: { limit: { percent: 97 }, onDemand: { state: "off" } } });
    expect(reading).not.toHaveProperty("problem");
  });
});

// AC-SPEND-04: an identity read that fails is optional for a saved conversation. The reading keeps
// its reason, so a fresh launch stays refused, and carries the terms native resume continues on,
// so the conversation's resume (by Kiln or in a terminal) proceeds. A sign-out carries none.
describe("a Grok Build identity read that fails", () => {
  const authority = () => {
    const state = newBillingState("execution-one");
    let next: Inspection;
    const billing = new BillingAuthority({ state: () => state, generation: () => 0, inspect: async () => next, save: () => {}, changed: () => {}, busy: () => false, readiness: () => true, cancelled: () => false, completed: () => false, now: () => new Date().toISOString() });
    return { billing, read: async (one: Inspection) => { next = one; await billing.refresh(sandbox.root, {}, [], false, { agentId: "cursor", model: "composer-2.5" }); } };
  };
  const launch = { agentId: "cursor" as const, model: "composer-2.5" }, resume = { ...launch, subscriptionContinuation: true };

  it("refuses a launch and admits the saved conversation's resume", async () => {
    const read = await inspect({ KILN_CURSOR_FIXTURE_ACCOUNT_FAILS: "1" });
    expect(read.readinessError).toMatch(/Cannot identify the signed-in Grok Build user/);
    expect(read).toMatchObject({ canContinueSubscription: true, continuation: { agentId: "cursor", subscription: true, charges: [{ route: "Cursor personal included pools" }] } });
    const a = authority(); await a.read(read);
    expect(a.billing.forTarget(launch).canLaunch).toBe(false);
    expect(a.billing.forTarget(resume)).toMatchObject({ canLaunch: true, next: { spending: { permitted: true } } });
  });

  it.each([
    ["the Bedrock setting can't be read", { KILN_CURSOR_FIXTURE_BEDROCK_FAILS: "1" }, /^Verify the AWS inference payer/],
    ["the CLI reports no version", { KILN_CURSOR_FIXTURE_NO_VERSION: "1" }, /didn't report its version/],
  ])("refuses a launch and admits the saved conversation's resume when %s", async (_, env, reason) => {
    const read = await inspect(env);
    expect(read.readinessError).toMatch(reason);
    const a = authority(); await a.read(read);
    expect(a.billing.forTarget(launch).canLaunch).toBe(false);
    expect(a.billing.forTarget(resume)).toMatchObject({ canLaunch: true, next: { spending: { permitted: true } } });
    // Positive evidence of another payer, or a sign-out, still refuses it.
    for (const refused of [{ CURSOR_API_KEY: "fixture-key" }, { KILN_CURSOR_FIXTURE: "signed-out" }]) {
      await a.read(await inspect({ ...env, ...refused }));
      expect(a.billing.forTarget(resume).canLaunch).toBe(false);
    }
  });

  it("refuses the saved conversation too once Bedrock is on", async () => {
    const a = authority(); await a.read(await inspect({ KILN_CURSOR_FIXTURE: "external" }));
    expect(a.billing.forTarget(resume).canLaunch).toBe(false);
  });

  it("is no continuation once Grok Build reports the user signed out", async () => {
    const read = await inspect({ KILN_CURSOR_FIXTURE: "signed-out" });
    expect(read.canContinueSubscription).toBeUndefined();
    expect(read.continuation).toBeUndefined();
    const a = authority(); await a.read(read);
    expect(a.billing.forTarget(resume).canLaunch).toBe(false);
  });
});
