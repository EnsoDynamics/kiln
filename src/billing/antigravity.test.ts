// How an Antigravity CLI account pays decides whether Kiln uses it, asks first or can't use it
// (Kiln Antigravity CLI AC-BILL-01, AC-BILL-02; technical design, "How the account pays").
// The decisions run through the real billing authority, so each row is proved by what a launch,
// and a conversation under way, would be allowed to do.

import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANTIGRAVITY_NOT_SIGNED_IN, type AntigravityReading } from "../agents/antigravity.js";
import { ANTIGRAVITY_ADC_NO_PROJECT, ANTIGRAVITY_BASE_URL_SET, ANTIGRAVITY_LICENSE_UNREAD, ANTIGRAVITY_LICENSED_CLOUD, ANTIGRAVITY_NOT_PERSONAL, ANTIGRAVITY_PLAN_ROUTE, ANTIGRAVITY_PLAN_UNREAD, ANTIGRAVITY_UNIDENTIFIED, ANTIGRAVITY_UNREAD, ANTIGRAVITY_WHAT_WORKS, inspectAntigravity, inspectAntigravityReading, withEarlierPlan } from "./antigravity.js";
import { BillingAuthority, newBillingState } from "./authority.js";
import { billingHeading, chargeTerms } from "./cards.js";
import type { Inspection } from "./inspection.js";

const at = "2026-12-17T14:00:00Z";
const reading = (facts: Partial<AntigravityReading>): AntigravityReading => ({ at, startedAt: at, installed: true, version: "1.5.32", config: { aiCredits: "off" }, ...facts });
const PRO = reading({ email: "sam@gmail.com", authMethod: "consumer", plan: "Google AI Pro", tier: "g1-pro-tier", accountKind: "personal" });
const FREE = reading({ email: "sam@gmail.com", authMethod: "consumer", plan: "Free", tier: "free-tier", accountKind: "personal" });
const API_KEY = reading({ authMethod: "api-key", accountKind: "api_key", config: { aiCredits: "unknown", modelProvider: "gemini-api-key" } });
const cloud = (name: string) => ({ email: "sam@acme-shop.dev", authMethod: "agent-platform", config: { aiCredits: "unknown" as const, project: name, location: "us-central1" } });
const project = (name: string) => reading({ ...cloud(name), accountKind: "cloud_project", tierRead: true });
// A Cloud sign-in that carries a license tier, as Gemini Enterprise does, and one whose plan read failed.
const ENTERPRISE = reading({ ...cloud("acme-shop-ai"), accountKind: "unidentified", tierRead: true, tier: "standard-tier", plan: "Gemini Enterprise" });
const LICENSE_UNREAD = reading({ ...cloud("acme-shop-ai"), accountKind: "unidentified" });
const WORKSPACE_FREE = reading({ email: "sam@acme-shop.dev", authMethod: "consumer", plan: "Free", tier: "free-tier", accountKind: "unidentified" });
// A Google AI plan tier on a Google sign-in with no metered limit: a Workspace seat or Workspace Pay-As-You-Go (ACCT-001).
const WORKSPACE_SEAT = reading({ email: "sam@acme-shop.dev", authMethod: "consumer", plan: "Google AI Pro", tier: "g1-pro-tier", tierRead: true, accountKind: "unidentified" });
const PLAN_UNREAD = reading({ email: "sam@gmail.com", authMethod: "consumer", accountKind: "unidentified" });
const FAILED = reading({ failed: true, problem: "Kiln couldn't read Antigravity CLI's model list. Press Refresh in the Accounts card." });
const SIGNED_OUT = reading({ signedOut: true, problem: ANTIGRAVITY_NOT_SIGNED_IN });

const launch = { agentId: "antigravity" as const, model: "" };
const resume = { ...launch, subscriptionContinuation: true };

/** A billing authority whose Antigravity reading is whatever `next` was last given. */
function authority() {
  const state = newBillingState("execution-one");
  let next: Inspection = inspectAntigravityReading(PRO, {});
  const billing = new BillingAuthority({ state: () => state, generation: () => 0, inspect: async () => structuredClone(next), save: () => {}, changed: () => {}, busy: () => false, readiness: () => true, cancelled: () => false, completed: () => false, now: () => at });
  const read = async (one: AntigravityReading | undefined, target: typeof launch | typeof resume = launch, env: NodeJS.ProcessEnv = {}) => { next = inspectAntigravityReading(one, env); return billing.refresh("/repo", {}, [], true, target); };
  const accept = () => billing.command("approval", { executionId: state.executionId, readingId: billing.forTarget(launch).next!.spending!.charges[0]!.readingId, kind: "paid", approved: true }, "/repo", {});
  return { state, billing, read, accept };
}

describe("what pays decides whether Kiln uses the account, asks first or can't use it (AC-BILL-01)", () => {
  it.each([["on a Google AI plan", PRO, "Google AI Pro"], ["free, with a gmail.com address", FREE, "Free"]] as [string, AntigravityReading, string][])("uses a personal Google account %s without asking", async (_name, account, plan) => {
    const h = authority();
    const read = await h.read(account);
    expect(read.readinessError).toBeUndefined();
    expect(read.summary).toMatchObject({ agentId: "antigravity", route: "subscription", email: "sam@gmail.com", plan, approved: true });
    expect(read.summary.spending).toMatchObject({ permitted: true, charges: [{ payer: "sam@gmail.com", plan, route: ANTIGRAVITY_PLAN_ROUTE, required: "subscription" }] });
    expect(h.billing.forTarget(launch)).toMatchObject({ canLaunch: true, next: { canApprove: false } });
    // Nothing was accepted, and nothing needed to be.
    expect(h.state.spending?.decisions).toEqual([]);
  });

  it("asks before using a Gemini API key, names the key as the payer and never holds the key (AC-BILL-02, AC-RUN-04)", async () => {
    const h = authority();
    const env = { GEMINI_API_KEY: "AIza-secret-canary" };
    const inspection = inspectAntigravityReading(API_KEY, env);
    expect(inspection.identity).toEqual({ kind: "api_key" });
    expect(inspection.evidence?.credential).toEqual({ kind: "api_key" });
    const read = await h.read(API_KEY, launch, env);
    expect(read.summary).toMatchObject({ route: "metered", provider: "Gemini API", approved: false });
    const charge = read.summary.spending!.charges[0]!;
    expect(charge).toMatchObject({ payer: "Gemini API key", route: "Gemini API key", required: "paid", settingsUrl: "https://aistudio.google.com/usage" });
    // The warning's words are the mockup's "charged separately" state.
    expect(chargeTerms(charge)).toBe("Google bills this Gemini API key for each request, from the first one. No spending limit is known.");
    expect(billingHeading(read.summary)).toMatchObject({ title: "Gemini API", identity: "Gemini API key", settingsUrl: "https://aistudio.google.com/usage" });
    // No request until the person allows it for this run.
    expect(h.billing.forTarget(launch)).toMatchObject({ canLaunch: false, next: { canApprove: true } });
    await h.accept();
    expect(h.billing.forTarget(launch).canLaunch).toBe(true);
    expect(h.state.spending?.decisions).toMatchObject([{ kind: "paid", agentId: "antigravity", terms: { payer: "Gemini API key" } }]);
    expect(JSON.stringify([h.state, h.billing.forTarget(launch)])).not.toContain("secret-canary");
  });

  it("asks before using a Google Cloud project, and asks again for another project (AC-BILL-02)", async () => {
    const h = authority();
    expect(inspectAntigravityReading(project("acme-shop-ai"), {}).evidence?.credential).toEqual({ kind: "cloud_project", project: "acme-shop-ai", location: "us-central1", email: "sam@acme-shop.dev" });
    const read = await h.read(project("acme-shop-ai"));
    const charge = read.summary.spending!.charges[0]!;
    expect(charge).toMatchObject({ payer: "acme-shop-ai", route: "Google Cloud project", required: "paid", settingsUrl: "https://console.cloud.google.com/billing" });
    expect(chargeTerms(charge)).toBe("Google bills the Google Cloud project acme-shop-ai for each request, from the first one. No spending limit is known.");
    expect(billingHeading(read.summary)).toMatchObject({ title: "Google Cloud project", identity: "acme-shop-ai" });
    expect(h.billing.forTarget(launch).canLaunch).toBe(false);
    await h.accept();
    expect(h.billing.forTarget(launch).canLaunch).toBe(true);
    // Another project is another credential: its charges were never allowed.
    await h.read(project("acme-shop-sandbox"));
    expect(h.billing.forTarget(launch)).toMatchObject({ canLaunch: false, next: { spending: { charges: [{ payer: "acme-shop-sandbox", required: "paid" }] } } });
    await h.read(project("acme-shop-ai"));
    expect(h.billing.forTarget(launch).canLaunch).toBe(true);
  });

  it.each([
    ["a Google Workspace seat, which reports no metered limit", WORKSPACE_SEAT, {}, ANTIGRAVITY_UNIDENTIFIED],
    ["a free-tier account whose address isn't a personal one", WORKSPACE_FREE, {}, ANTIGRAVITY_NOT_PERSONAL],
    ["a Google sign-in whose plan read failed", PLAN_UNREAD, {}, ANTIGRAVITY_PLAN_UNREAD],
    ["Gemini Enterprise signed in through Google Cloud with a project set", ENTERPRISE, {}, ANTIGRAVITY_LICENSED_CLOUD],
    ["a Google Cloud sign-in whose license read failed", LICENSE_UNREAD, {}, ANTIGRAVITY_LICENSE_UNREAD],
    ["a Google Cloud sign-in on the free tier", { ...ENTERPRISE, tier: "free-tier", plan: "Free" }, {}, ANTIGRAVITY_UNIDENTIFIED],
    ["requests sent to another address", PRO, { GOOGLE_GEMINI_BASE_URL: "https://proxy.example.test" }, ANTIGRAVITY_BASE_URL_SET],
    ["Application Default Credentials with no project named", reading({ authMethod: "adc", accountKind: "unidentified" }), { AGY_ADC_AUTH: "1" }, ANTIGRAVITY_ADC_NO_PROJECT],
    ["a sign-in Kiln doesn't recognise", reading({ email: "sam@acme-shop.dev", authMethod: "enterprise", accountKind: "unidentified" }), {}, ANTIGRAVITY_UNIDENTIFIED],
    ["a Google account whose plan read answered with no plan", { ...PLAN_UNREAD, tierRead: true }, {}, ANTIGRAVITY_UNIDENTIFIED],
    ["a reading that failed", FAILED, {}, FAILED.problem!],
    ["nobody signed in", SIGNED_OUT, {}, ANTIGRAVITY_NOT_SIGNED_IN],
    ["no reading at all", undefined, {}, ANTIGRAVITY_UNREAD],
  ] as [string, AntigravityReading | undefined, NodeJS.ProcessEnv, string][])("can't start a conversation on %s, and says why", async (_name, account, env, reason) => {
    const h = authority();
    // The base-URL case is identified from the environment, as `accountKindOf` reads it.
    const one = account && env.GOOGLE_GEMINI_BASE_URL ? { ...account, accountKind: "unidentified" as const } : account;
    const read = await h.read(one, launch, env);
    expect(read.readinessError).toBe(reason);
    expect(read.evidence).toBeUndefined();
    expect(h.billing.forTarget(launch)).toMatchObject({ canLaunch: false, next: { readinessError: reason, canApprove: false } });
    expect(h.billing.reasonAbout(launch)).toBe("account");
  });

  it("says what does work wherever it can't tell that the account is one it uses", () => {
    for (const sentence of [ANTIGRAVITY_NOT_PERSONAL, ANTIGRAVITY_UNIDENTIFIED, ANTIGRAVITY_LICENSED_CLOUD]) expect(sentence).toContain(ANTIGRAVITY_WHAT_WORKS);
    expect(ANTIGRAVITY_NOT_PERSONAL).toMatch(/^Kiln can't tell that this Google account is a personal one/);
    // The words, as the requirement's table gives what works: a personal Google account, free or on a Google AI plan; a Gemini API key or a Google Cloud project once allowed.
    expect(ANTIGRAVITY_UNIDENTIFIED).toBe("Kiln can't identify how this Antigravity CLI account pays, so it doesn't use it. Kiln can use Antigravity CLI signed in to a personal Google account, free or on a Google AI plan, or, once you allow its charges for a run, on a Gemini API key or a Google Cloud project.");
  });
});

describe("a failed plan read after an earlier good one", () => {
  const earlier = { email: "sam@gmail.com", authMethod: "consumer", accountKind: "personal", plan: "Google AI Pro" };
  it("keeps the earlier answer for the same email and sign-in method", () => {
    expect(withEarlierPlan(PLAN_UNREAD, undefined, earlier)).toMatchObject({ accountKind: "personal", plan: "Google AI Pro" });
    expect(inspectAntigravityReading(withEarlierPlan(PLAN_UNREAD, earlier), {})).toMatchObject({ summary: { route: "subscription", plan: "Google AI Pro" }, evidence: { subscription: true } });
  });
  it("stays unidentified for another email, another sign-in method, or an account never identified", () => {
    expect(withEarlierPlan({ ...PLAN_UNREAD, email: "alex@gmail.com" }, earlier).accountKind).toBe("unidentified");
    expect(withEarlierPlan(PLAN_UNREAD, { ...earlier, authMethod: "oauth-personal" }).accountKind).toBe("unidentified");
    expect(withEarlierPlan(PLAN_UNREAD, { ...earlier, accountKind: "unidentified" }).accountKind).toBe("unidentified");
    expect(withEarlierPlan(PLAN_UNREAD).accountKind).toBe("unidentified");
  });
  it("keeps an earlier Cloud project answer for the same email, sign-in method and project only", () => {
    const held = { email: "sam@acme-shop.dev", authMethod: "agent-platform", accountKind: "cloud_project", project: "acme-shop-ai" };
    expect(withEarlierPlan(LICENSE_UNREAD, held).accountKind).toBe("cloud_project");
    expect(withEarlierPlan(LICENSE_UNREAD, { ...held, project: "acme-shop-sandbox" }).accountKind).toBe("unidentified");
    expect(withEarlierPlan(LICENSE_UNREAD, { ...held, email: "alex@acme-shop.dev" }).accountKind).toBe("unidentified");
    // A read that answered with a license tier is never overridden by an earlier answer.
    expect(withEarlierPlan(ENTERPRISE, held)).toBe(ENTERPRISE);
  });
  it("leaves a reading that did read its plan as it is", () => {
    expect(withEarlierPlan(WORKSPACE_FREE, { email: "sam@acme-shop.dev", authMethod: "consumer", accountKind: "personal", plan: "Google AI Pro" })).toBe(WORKSPACE_FREE);
    expect(withEarlierPlan(API_KEY, earlier)).toBe(API_KEY);
  });
});

describe("a conversation under way (AC-BILL-01)", () => {
  it.each([
    ["a reading that fails", FAILED], ["a plan read that fails", PLAN_UNREAD], ["no reading at all", undefined],
    ["an account Kiln can't tell is personal", WORKSPACE_FREE], ["another personal account", { ...PRO, email: "alex@gmail.com" }],
    ["a Google Cloud sign-in that carries a license", ENTERPRISE],
  ] as [string, AntigravityReading | undefined][])("carries on after %s", async (_name, later) => {
    const h = authority();
    const started = await h.read(PRO);
    const read = await h.read(later, resume);
    expect(read.readinessError).toBeUndefined();
    expect(read.summary.spending).toMatchObject({ permitted: true, charges: [{ route: ANTIGRAVITY_PLAN_ROUTE, required: "subscription" }] });
    // The check just before the next request still passes on the terms the conversation started on.
    expect(h.billing.stillPermitted(started.summary, resume)).toBe(true);
    // The same reading starts no new conversation unless it is an account Kiln uses.
    expect(h.billing.forTarget(launch).canLaunch).toBe(later?.accountKind === "personal");
  });

  it.each([["a Gemini API key", API_KEY, "Gemini API key"], ["a Google Cloud project", project("acme-shop-ai"), "acme-shop-ai"]] as [string, AntigravityReading, string][])("stops before the next request once a reading shows %s, until its charges are allowed", async (_name, later, payer) => {
    const h = authority();
    const started = await h.read(PRO);
    const read = await h.read(later, resume);
    expect(read.summary.spending).toMatchObject({ permitted: false, charges: [{ payer, required: "paid" }] });
    expect(h.billing.stillPermitted(started.summary, resume)).toBe(false);
    await h.accept();
    expect((await h.read(later, resume)).summary.spending?.permitted).toBe(true);
  });

  it("doesn't carry on with nobody signed in", async () => {
    const h = authority();
    await h.read(PRO);
    expect(await h.read(SIGNED_OUT, resume)).toMatchObject({ readinessError: ANTIGRAVITY_NOT_SIGNED_IN, summary: { spending: { permitted: false } } });
  });

  it("doesn't carry on with a Google Cloud sign-in whose license it couldn't read, which may be billed for each request (AC-BILL-02)", async () => {
    const h = authority();
    const started = await h.read(PRO);
    expect(await h.read(LICENSE_UNREAD, resume)).toMatchObject({ readinessError: ANTIGRAVITY_LICENSE_UNREAD, summary: { spending: { permitted: false } } });
    expect(h.billing.stillPermitted(started.summary, resume)).toBe(false);
    // Once a Refresh reads no license, it is a Cloud project: the card comes before the next request.
    expect((await h.read(project("acme-shop-ai"), resume)).summary.spending).toMatchObject({ permitted: false, charges: [{ payer: "acme-shop-ai", required: "paid" }] });
  });
});

describe("a launch's own reading", () => {
  const folders: string[] = [];
  // A reading keeps its private folders under the temporary directory. This file's readings get their own, so they
  // never show up as leftovers to the reading tests that run beside it and count what a reading leaves there.
  const sharedTmp = process.env.TMPDIR;
  beforeEach(() => { const own = mkdtempSync(join(tmpdir(), "agy-billing-tmp-")); folders.push(own); process.env.TMPDIR = own; });
  afterEach(() => {
    if (sharedTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = sharedTmp;
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
  });

  /** A stand-in `agy` signed in with a Google account whose plan can't be read: `acp` exits at once. */
  function standIn(): { executable: string; runs: () => { args: string[]; hooks?: string; cwd: string }[] } {
    const folder = mkdtempSync(join(tmpdir(), "agy-billing-"));
    folders.push(folder);
    const executable = join(folder, "agy");
    const usage = JSON.stringify({ num_turns: 0, command: { name: "usage", data: { groups: [{ name: "Gemini Models", description: "Models within this group: Gemini 4 Neon", buckets: [{ id: "gemini-5h", window: "5h", remaining_fraction: 0.5 }] }] } } });
    writeFileSync(executable, `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(join(folder, "runs.jsonl"))}, JSON.stringify({ args, hooks: process.env.CMUX_ANTIGRAVITY_HOOKS_DISABLED, cwd: process.cwd() }) + "\\n");
const say = text => process.stdout.write(text + "\\n");
if (args[0] === "--version") say("1.5.32");
else if (args[0] === "models") say("gemini-4-neon-high\\tGemini 4 Neon (High)");
else if (args[0] === "usage") say(${JSON.stringify(usage)});
else if (args[0] === "-p" && args[1] === "/config") {
  fs.writeFileSync(args[args.indexOf("--log-file") + 1], "I applyAuthResult: email=sam@gmail.com, authMethod=consumer\\n");
  say(JSON.stringify({ num_turns: 0, command: { name: "config", data: { config: { useG1Credits: true } } } }));
}
else if (args[0] === "acp") process.exit(3);
`);
    chmodSync(executable, 0o755);
    return { executable, runs: () => readFileSync(join(folder, "runs.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line)) };
  }

  it("is taken in the session's folder with cmux's wrapper kept out, and keeps an earlier plan answer when its plan read fails (AC-RUN-04)", async () => {
    const agy = standIn();
    const cwd = mkdtempSync(join(tmpdir(), "agy-session-"));
    folders.push(cwd);
    const signal = new AbortController().signal;
    const never = await inspectAntigravity(agy.executable, cwd, process.env, signal);
    expect(never.readinessError).toBe(ANTIGRAVITY_PLAN_UNREAD);
    const kept = await inspectAntigravity(agy.executable, cwd, process.env, signal, { earlier: () => [undefined, { email: "sam@gmail.com", authMethod: "consumer", accountKind: "personal", plan: "Google AI Pro" }] });
    expect(kept).toMatchObject({ summary: { route: "subscription", email: "sam@gmail.com", plan: "Google AI Pro" }, evidence: { subscription: true } });
    expect(kept.readinessError).toBeUndefined();
    const runs = agy.runs();
    expect(new Set(runs.map(run => run.hooks))).toEqual(new Set(["1"]));
    expect(runs.filter(run => run.args[0] === "usage").map(run => run.cwd.replace(/^\/private/, ""))).toEqual([cwd.replace(/^\/private/, ""), cwd.replace(/^\/private/, "")]);
    // No command it runs sends a prompt.
    expect(runs.filter(run => run.args[0] === "-p").map(run => run.args[1])).toEqual(["/config", "/config"]);
  });

  it("shares the Accounts card's reading when it isn't a launch's, and runs no `agy` of its own", async () => {
    const agy = standIn();
    const read = await inspectAntigravity(agy.executable, tmpdir(), process.env, new AbortController().signal, { panel: async () => API_KEY });
    expect(read.evidence?.charges[0]).toMatchObject({ payer: "Gemini API key", status: "payable" });
    expect(() => agy.runs()).toThrow();
    // A shared reading that couldn't be taken reads as a failed one, never as an account Kiln uses.
    const failed = await inspectAntigravity(agy.executable, tmpdir(), process.env, new AbortController().signal, { panel: async () => { throw new Error("cancelled"); } });
    expect(failed).toMatchObject({ readinessError: ANTIGRAVITY_UNREAD, canContinueSubscription: true });
  });
});
