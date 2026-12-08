// Kiln Home Status and Navigation AC-BILL-06 (BILL-002): when Kiln can't use a Cursor route, the
// reading says whether its reason is about the whole account, for the account's card, or about
// the selected model, for the rows of the activities that chose it. Each cause is read from the
// native-CLI stand-in by `inspectCursor` itself.
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CURSOR_SESSIONS_UNSUPPORTED, inspectCursor, inspectCursorContinuation, readCursorAccount } from "./cursor.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { createSandbox } from "../test-support/git-repositories.js";

let sandbox: ReturnType<typeof createSandbox>;
let cursor: string;
beforeAll(() => { sandbox = createSandbox(); cursor = installCursorPicker(sandbox.root); });
afterAll(async () => { await sandbox.cleanup(); });
const inspect = (env: NodeJS.ProcessEnv, model = "composer-2.5") =>
  inspectCursor(cursor, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", ...env }, AbortSignal.timeout(20000), model);

describe("a Cursor reason about the account", () => {
  it.each([
    ["an API key routes Cursor elsewhere", { CURSOR_API_KEY: "fixture-key" }, /^CURSOR_API_KEY or CURSOR_API_ENDPOINT routes Cursor through an API connection/],
    ["an API endpoint routes Cursor elsewhere", { CURSOR_API_ENDPOINT: "https://example.invalid" }, /^CURSOR_API_KEY or CURSOR_API_ENDPOINT routes Cursor through an API connection/],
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

describe("a Cursor reason about the model", () => {
  it("is kept only for a model outside the qualified list on an account Kiln can otherwise use", async () => {
    const read = await inspect({}, "gpt-5.5");
    expect(read).toMatchObject({ reasonAbout: "model", readinessError: expect.stringMatching(/^Cursor has not established every payer for gpt-5\.5 /) });
  });
});

// Technical design, "Cursor CLI 2.x (Grok Build), measured 2026-12-07": until phase 10 rebuilds the session driver, a
// launch or resume on Cursor CLI 2.x is refused with a reason about the account, while its account and usage still read.
describe("Cursor CLI 2.x (Grok Build)", () => {
  const grok = { KILN_CURSOR_FIXTURE_VERSION: "2.0.13" };

  it("refuses a launch of a qualified model, about the account, and reads no usage for it", async () => {
    const count = `${sandbox.root}/grok-usage-reads.txt`;
    const read = await inspect({ ...grok, KILN_CURSOR_USAGE_COUNT: count });
    expect(read.readinessError).toBe(CURSOR_SESSIONS_UNSUPPORTED);
    expect(read).not.toHaveProperty("reasonAbout");
    expect(existsSync(count)).toBe(false);
  });

  it("still refuses an unqualified model for the model, not the CLI", async () => {
    expect(await inspect(grok, "gpt-5.5")).toMatchObject({ reasonAbout: "model", readinessError: expect.stringMatching(/^Cursor has not established every payer for gpt-5\.5 /) });
  });

  it("refuses to resume a conversation", async () => {
    const read = await inspectCursorContinuation(cursor, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", ...grok }, AbortSignal.timeout(20000));
    expect(read.readinessError).toBe(CURSOR_SESSIONS_UNSUPPORTED);
  });

  it("still reads the account and its Cursor models pool", async () => {
    const reading = await readCursorAccount(cursor, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", ...grok }, AbortSignal.timeout(20000));
    expect(reading).toMatchObject({ account: { plan: "Pro" }, usage: { limit: { percent: 97 }, onDemand: { state: "off" } } });
    expect(reading).not.toHaveProperty("problem");
  });

  it("launches on the CLI version the driver was qualified on", async () => {
    expect((await inspect({ KILN_CURSOR_FIXTURE_VERSION: "2026.11.22-e9042b2" })).readinessError).toBeUndefined();
  });
});
