import { describe, expect, it } from "vitest";
import { BillingAuthority, newBillingState, assertBillingState } from "./authority.js";
import type { Inspection } from "./inspection.js";
const at = "2026-10-26T14:00:00Z";
const inspection = (identity: unknown = "A", route: "metered" | "subscription" | "settings" = "metered"): Inspection => ({ summary: { agentId: "claude_code", route, provider: "Anthropic API", orgId: "test-org", plan: route === "metered" ? "Anthropic API" : "Max plan", email: "alex@example.test", sources: ["Kiln environment · ANTHROPIC_API_KEY"], observedAt: at, diagnostics: [], approved: false }, identity, launchEnv: {} });
function harness() {
  const state = newBillingState("execution-one"); let next = inspection(); let generation = 0; let busy = false; let writes = 0; let fail = false; let cancelled = false;
  const authority = new BillingAuthority({ state: () => state, generation: () => generation, inspect: async () => structuredClone(next), save: () => { if (fail) throw new Error("secret-canary"); writes++; }, changed: () => {}, busy: () => busy, readiness: () => true, cancelled: () => cancelled, completed: () => false, now: () => at });
  const read = () => authority.refresh("/repo", {});
  const body = () => ({ executionId: state.executionId, readingId: authority.view.next!.readingId, kind: "paid", approved: true });
  return { state, authority, read, body, next: (value: Inspection) => { next = value; }, generation: () => { generation++; }, busy: (value: boolean) => { busy = value; }, fail: () => { fail = true; }, cancel: () => { cancelled = true; }, writes: () => writes };
}
describe("execution-scoped billing approval", () => {
  it("keeps a supplied subscription eligible when overages change or the signed-in seat switches", async () => {
    const h = harness();
    const seat = inspection("subscription", "subscription");
    seat.summary.overflow = { enabled: false, observedAt: at };
    h.next(seat);
    await h.read();
    await expect(h.authority.command("approval", { ...h.body(), kind: "warning" }, "/repo", {})).rejects.toMatchObject({ code: "invalid_request" });
    const prepared = structuredClone(h.authority.view.next!);
    expect(h.authority.stillPermitted(prepared)).toBe(true);

    seat.summary.overflow.enabled = true;
    await h.authority.refresh("/repo", {}, [], true, { agentId: "claude_code", model: "sonnet[1m]" });
    expect(h.authority.view.next?.spending?.charges[0]?.required).toBe("subscription");
    const switched = inspection("second-seat", "subscription");
    delete switched.summary.email;
    delete switched.summary.orgId;
    h.next(switched);
    await h.read();
    expect(h.authority.stillPermitted(prepared)).toBe(true);
    expect(h.state.spending?.decisions).toEqual([]);
  });
  it("keeps a panel refresh with an unreadable account scoped to subscription continuation and honors a later metered observation", async () => {
    const h = harness();
    const unknown = inspection("unreadable", "settings");
    delete unknown.summary.plan;
    delete unknown.summary.email;
    delete unknown.summary.orgId;
    unknown.summary.sources = [];
    unknown.readinessError = "Could not read the signed-in account.";
    unknown.canContinueSubscription = true;
    h.next(unknown);
    const resume = { agentId: "claude_code" as const, model: "", subscriptionContinuation: true };
    const prepared = await h.authority.refresh("/repo", {}, [], true, resume);
    expect(prepared.summary.spending?.permitted).toBe(true);
    await h.read();
    expect(h.authority.view.canLaunch).toBe(false);
    expect(h.authority.stillPermitted(prepared.summary, resume)).toBe(true);
    h.next(inspection("API credential"));
    await h.read();
    expect(h.authority.stillPermitted(prepared.summary, resume)).toBe(false);
  });
  it("requires a current reviewed reading, never exposes HMAC material, survives unchanged readings and timestamp-only changes", async () => {
    const h = harness(); await h.read(); expect(h.authority.view.canLaunch).toBe(false);
    const body = h.body(); await h.authority.command("approval", body, "/repo", {});
    expect(h.authority.view.canLaunch).toBe(true); expect(h.state.spending?.decisions[0]?.kind).toBe("paid");
    expect(JSON.stringify(h.authority.view)).not.toContain(h.state.key);
    expect(JSON.stringify(h.authority.view)).not.toContain(h.state.current!.fingerprint);
    const unchanged = inspection(); unchanged.summary.observedAt = "2026-10-26T14:01:00Z"; h.next(unchanged); await h.read(); expect(h.authority.view.next?.approved).toBe(true);
  });
  it.each(["source", "provider", "payer", "credential", "contract"])("invalidates on observable %s change and reuses the matching grant on A → B → A", async field => {
    const h = harness(); h.next(inspection({ [field]: "A" })); await h.read(); await h.authority.command("approval", h.body(), "/repo", {});
    const digest = h.state.current!.fingerprint;
    h.next(inspection({ [field]: "B" })); await h.read(); expect(h.state.approval).toBeUndefined(); expect(h.state.current!.fingerprint).not.toBe(digest);
    h.next(inspection({ [field]: "A" })); await h.read(); expect(h.state.current!.fingerprint).toBe(digest); expect(h.authority.view.canLaunch).toBe(true);
  });
  it("rejects stale clicks, changed selections, extra fields and concurrent work without granting or dispatching", async () => {
    const h = harness(); await h.read(); const old = h.body(); h.next(inspection("B"));
    await expect(h.authority.command("approval", old, "/repo", {})).rejects.toMatchObject({ code: "stale_billing_reading" });
    expect(h.state.approval).toBeUndefined();
    await expect(h.authority.command("approval", { ...h.body(), credential: "secret" }, "/repo", {})).rejects.toMatchObject({ code: "invalid_request" });
    h.busy(true); await expect(h.authority.command("approval", h.body(), "/repo", {})).rejects.toMatchObject({ code: "billing_busy" }); h.busy(false);
    const selected = h.body(); h.generation(); await expect(h.authority.command("approval", selected, "/repo", {})).rejects.toMatchObject({ code: "execution_changed" });
    expect(h.state.approval).toBeUndefined();
  });
  it("retains detected override evidence after optional failure and clears approval after switching away", async () => {
    const h = harness(); await h.read(); await h.authority.command("approval", h.body(), "/repo", {});
    const unavailable = inspection("unavailable", "settings"); unavailable.summary.sources = []; unavailable.summary.diagnostics = ["inspection_timeout"]; h.next(unavailable); await h.read();
    expect(h.authority.view.next?.spending).toMatchObject({ permitted: false, unavailable: expect.any(String) });
    h.next(inspection("subscription", "subscription")); await h.read(); expect(h.authority.view.next?.spending?.charges[0]?.required).toBe("subscription"); expect(h.authority.view.canLaunch).toBe(true);
  });
  it("retains a metered choice for this execution and rejects withdrawal", async () => {
    const h = harness(); await h.read(); await h.authority.command("approval", h.body(), "/repo", {});
    const body = { executionId: h.state.executionId, decisionId: h.state.spending!.decisions[0]!.id }; await expect(h.authority.command("clear", body, "/repo", {})).rejects.toMatchObject({ code: "invalid_request" });
    expect(h.authority.view.canLaunch).toBe(true);
    expect(h.state.spending?.decisions[0]?.withdrawnAt).toBeUndefined();
    expect(newBillingState("new-execution")).not.toHaveProperty("approval");
    expect(() => assertBillingState(h.state, "different-execution")).toThrow("Invalid billing authorization");
  });
  it("fails closed on durable write failure, with sanitized errors and no retained credential", async () => {
    const h = harness(); h.next(inspection({ key: "credential-canary" })); await h.read(); h.fail();
    await expect(h.authority.command("approval", h.body(), "/repo", {})).rejects.toMatchObject({ code: "billing_state_write_failed", message: "Billing state could not be saved. No AI work was authorized." });
    expect(h.state.approval).toBeUndefined(); expect(JSON.stringify(h.state)).not.toContain("credential-canary"); expect(h.authority.view.canLaunch).toBe(false);
  });
});

// Compose the real context extractor with authority; artificial digest inputs alone would
// not notice accidentally omitting a helper/source/payer from the canonical identity.
import { classify, type InventoryRead } from "./inspection.js";
import { emptyInventory } from "./contract.js";
it("keeps approval across unrelated provider changes but revokes it for selected credentials, helpers and sources", async () => {
  let selected = "firstParty"; let env: Record<string, string> = { ANTHROPIC_API_KEY: "same-key" };
  let helpers: InventoryRead["inventory"]["helpers"] = {}; let source = "user";
  const state = newBillingState("execution");
  const a = new BillingAuthority({ state: () => state, generation: () => 0, inspect: async () => classify({ cwd: "/repo", env, read: { version: "2.1.311", projected: env, inventory: { ...emptyInventory(""), complete: true, diagnostics: [], env, sources: { ANTHROPIC_API_KEY: `${source} settings · ANTHROPIC_API_KEY` }, helpers } }, auth: { authMethod: "api_key", orgId: "test-org", apiProvider: selected }, at }), save: () => {}, changed: () => {}, busy: () => false, cancelled: () => false, readiness: () => true, completed: () => false, now: () => at });
  const approve = async () => { await a.refresh("/repo", {}); await a.command("approval", { executionId: "execution", readingId: a.view.next!.readingId, kind: "paid", approved: true }, "/repo", {}); };
  await approve(); const digest = state.current!.fingerprint;
  env = { ...env, ANTHROPIC_FOUNDRY_RESOURCE: "unrelated-resource", GOOGLE_APPLICATION_CREDENTIALS: "/unrelated/google.json", AWS_PROFILE: "unrelated-aws" };
  helpers = { awsAuthRefresh: { value: "private-aws-helper", source: "project settings · awsAuthRefresh" }, gcpAuthRefresh: { value: "private-google-helper", source: "project settings · gcpAuthRefresh" } };
  await a.refresh("/repo", {}); expect(a.view.canLaunch).toBe(true); expect(state.current!.fingerprint).toBe(digest);
  selected = "bedrock"; await a.refresh("/repo", {}); expect(a.view.canLaunch).toBe(false);
  await expect(approve()).rejects.toMatchObject({ code: "stale_billing_reading" }); const bedrock = state.current!.fingerprint;
  env.GOOGLE_APPLICATION_CREDENTIALS = "/another/google.json"; env.ANTHROPIC_FOUNDRY_RESOURCE = "another-unrelated-resource";
  helpers.gcpAuthRefresh!.value = "another-google-helper";
  await a.refresh("/repo", {}); expect(a.view.canLaunch).toBe(false); expect(state.current!.fingerprint).toBe(bedrock);
  env.AWS_PROFILE = "changed-selected-profile"; await a.refresh("/repo", {}); expect(a.view.canLaunch).toBe(false);
  const previous = state.current!.fingerprint; helpers.awsAuthRefresh!.value = "changed-selected-helper";
  await a.refresh("/repo", {}); expect(a.view.canLaunch).toBe(false);
  expect(state.current!.fingerprint).not.toBe(previous); source = "project";
  await a.refresh("/repo", {}); expect(a.view.canLaunch).toBe(false);
});
it.each(["source", "helper", "provider", "payer", "launchProfile"])("invalidates extracted %s context and reuses only exactly matching terms", async kind => {
  const make = (which: "A" | "B") => {
    const env: Record<string, string> = { ANTHROPIC_API_KEY: "same-synthetic-credential" };
    const inventory = { ...emptyInventory(""), complete: true, diagnostics: [] as string[], env: {}, sources: {} as Record<string, string> };
    if (kind === "source") { inventory.env = { ANTHROPIC_API_KEY: "same-synthetic-credential" }; inventory.sources.ANTHROPIC_API_KEY = `${which === "A" ? "user" : "project"} settings · ANTHROPIC_API_KEY`; }
    if (kind === "helper") inventory.helpers.apiKeyHelper = { value: `synthetic-helper-${which}`, source: "project settings · apiKeyHelper" };
    if (kind === "provider" && which === "B") env.CLAUDE_CODE_USE_BEDROCK = "1";
    if (kind === "launchProfile") env.CLAUDE_CONFIG_DIR = `/synthetic-config-${which}`;
    const read: InventoryRead = { inventory, version: "2.1.311", projected: env };
    return classify({ cwd: "/repo", env, read, auth: { authMethod: "api_key", apiProvider: kind === "provider" && which === "B" ? "bedrock" : "firstParty", orgId: kind === "payer" ? which : "same-org" }, at });
  };
  const state = newBillingState("execution"); let next = make("A");
  const a = new BillingAuthority({ state: () => state, generation: () => 0, inspect: async () => structuredClone(next), save: () => {}, changed: () => {}, busy: () => false, cancelled: () => false, readiness: () => true, completed: () => false, now: () => at });
  await a.refresh("/repo", {}); await a.command("approval", { executionId: "execution", readingId: a.view.next!.readingId, kind: "paid", approved: true }, "/repo", {});
  expect(a.view.next?.approved).toBe(true); const digest = state.current!.fingerprint;
  next = make("B"); await a.refresh("/repo", {}); expect(state.current!.fingerprint).not.toBe(digest); expect(state.approval).toBeUndefined();
  next = make("A"); await a.refresh("/repo", {}); expect(state.current!.fingerprint).toBe(digest); expect(a.view.next?.approved).toBe(true);
});

// An automatic Claude Code (or Agent SDK) update alone must not hold an unattended run at
// Needs you (AC-AGENT-01, AC-AGENT-02); a change to Kiln's detection rules still voids approval.
it("keeps a metered approval across a Claude Code update, and voids one granted under another detection contract", async () => {
  const env: Record<string, string> = { ANTHROPIC_API_KEY: "same-synthetic-credential" };
  const inventory = { ...emptyInventory(""), complete: true, diagnostics: [] as string[], env, sources: { ANTHROPIC_API_KEY: "user settings · ANTHROPIC_API_KEY" } };
  let version = "2.1.311";
  const state = newBillingState("execution");
  const a = new BillingAuthority({ state: () => state, generation: () => 0, inspect: async () => classify({ cwd: "/repo", env, read: { version, inventory, projected: env }, auth: { authMethod: "api_key", apiProvider: "firstParty", orgId: "test-org" }, at }), save: () => {}, changed: () => {}, busy: () => false, cancelled: () => false, readiness: () => true, completed: () => false, now: () => at });
  await a.refresh("/repo", {}); await a.command("approval", { executionId: "execution", readingId: a.view.next!.readingId, kind: "paid", approved: true }, "/repo", {});
  const digest = state.current!.fingerprint; expect(a.view.canLaunch).toBe(true);
  version = "2.1.318"; await a.refresh("/repo", {});
  expect(state.current!.fingerprint).toBe(digest); expect(a.view.next?.approved).toBe(true); expect(a.view.canLaunch).toBe(true);
  state.spending!.decisions[0]!.termsId = "0".repeat(64); await a.refresh("/repo", {});
  expect(a.view.next?.approved).toBe(false); expect(a.view.canLaunch).toBe(false);
});
describe("whether a reason Kiln can't use a reading is about one model or the account (AC-BILL-06)", () => {
  const cursor = { agentId: "cursor" as const, model: "claude-opus-4-8" };
  it("says model only when the reading marks its reason as about the model, account for any other reason, and nothing with no reason or no reading", async () => {
    const h = harness();
    expect(h.authority.reasonAbout(cursor)).toBeUndefined();
    h.next({ ...inspection(), readinessError: "Cursor has not established every payer for claude-opus-4-8.", reasonAbout: "model" });
    await h.authority.refresh("/repo", {}, [], true, cursor);
    expect(h.authority.reasonAbout(cursor)).toBe("model");
    h.next({ ...inspection(), readinessError: "This managed Cursor route has not been qualified." });
    await h.authority.refresh("/repo", {}, [], true, cursor);
    expect(h.authority.reasonAbout(cursor)).toBe("account");
    h.next(inspection());
    await h.authority.refresh("/repo", {}, [], true, cursor);
    expect(h.authority.reasonAbout(cursor)).toBeUndefined();
  });
});

// Kiln Accounts and Usage, "The schedule": a billing read in flight holds only while its agent is needed, asked when `pending` is read.
describe("pending counts only the agents the run needs", () => {
  function gated(needed: Set<"claude_code" | "codex" | "cursor">) {
    const state = newBillingState("execution-one");
    let asked = 0; const releases: (() => void)[] = []; const fresh: boolean[] = [];
    const authority: BillingAuthority = new BillingAuthority({ state: () => state, generation: () => 0, save: () => {}, changed: () => {}, busy: () => false, readiness: () => true, cancelled: () => false, completed: () => false, now: () => at,
      inspect: (_cwd, _env, _args, target, own) => { fresh.push(own); return new Promise(resolve => releases.push(() => resolve({ ...inspection(), summary: { ...inspection().summary, agentId: target.agentId } }))); },
      // The route computation reads billing only through routeView, never pending, so asking here never asks again.
      neededAgents: () => { asked++; authority.routeView({ agentId: "claude_code", model: "" }); return needed; } });
    return { authority, needed, asked: () => asked, release: () => releases.splice(0).forEach(release => release()), fresh };
  }
  const codex = { agentId: "codex" as const, model: "" }, claude = { agentId: "claude_code" as const, model: "" };

  it("is false without asking while nothing is in flight", () => {
    const h = gated(new Set(["claude_code"]));
    expect(h.authority.pending).toBe(false);
    expect(h.asked()).toBe(0);
  });

  it("holds nothing for a read of an agent the run doesn't need, which its own view still reports as checking", async () => {
    const h = gated(new Set(["claude_code"]));
    const read = h.authority.refresh("/repo", {}, [], false, codex);
    expect(h.authority.pending).toBe(false);
    expect(h.asked()).toBe(1);
    expect(h.authority.forTarget(codex).pending).toBe(true);
    expect(h.authority.forTarget(claude).pending).toBe(false);
    expect(h.authority.routeView(codex)).not.toHaveProperty("pending");
    // Once the agent becomes needed, the read already in flight holds.
    h.needed.add("codex");
    expect(h.authority.pending).toBe(true);
    expect(h.authority.forTarget(claude).pending).toBe(true);
    h.release(); await read;
    expect(h.authority.pending).toBe(false);
  });

  it("keeps a launch's read its own after it waited for one in flight", async () => {
    const h = gated(new Set(["codex"]));
    const shared = h.authority.refresh("/repo", {}, [], false, codex);
    const launch = h.authority.refresh("/repo", {}, [], true, codex);
    h.release(); await shared;
    await new Promise(resolve => setImmediate(resolve));
    h.release(); await launch;
    expect(h.fresh).toEqual([false, true]);
  });
});

it("reads back a state holding Antigravity CLI's account (Kiln Antigravity CLI AC-BILL-03)", () => {
  const summary = { agentId: "antigravity" as const, route: "subscription" as const, plan: "Google AI Ultra", email: "sam@example.test", sources: [], observedAt: at, diagnostics: [], approved: false };
  const state = { ...newBillingState("execution-one"), current: { fingerprint: "a".repeat(64), summary }, lastLaunch: { antigravity: summary } };
  expect(() => assertBillingState(state, "execution-one")).not.toThrow();
});

it("takes a reading again when a launch beside it on the same account admitted its own meanwhile", async () => {
  const state = newBillingState("execution"); let reads = 0; let answer: () => void = () => {};
  const a = new BillingAuthority({ state: () => state, generation: () => 0, inspect: () => { reads++; return reads === 1 ? new Promise(resolve => { answer = () => resolve(inspection("A", "subscription")); }) : Promise.resolve(inspection("A", "subscription")); }, save: () => {}, changed: () => {}, busy: () => false, cancelled: () => false, readiness: () => true, completed: () => false, now: () => at });
  const waiting = a.refresh("/repo", {});
  a.admitObserved(inspection("A", "subscription"), "/repo");
  answer();
  expect((await waiting).summary.route).toBe("subscription");
  expect(reads).toBe(2);
});
