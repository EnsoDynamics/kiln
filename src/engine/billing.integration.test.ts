import { recoveryRequest } from "../test-support/phase-recovery-request.js";
// Dispatch proofs use real temporary Git and scripted model processes; passive-boundary.integration
// separately proves the real provider SDK/auth contract. No paid inference is used here.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHarness as createEngineHarness, landingSession, pullRequestSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { createGithubOrigin, createRepository } from "../test-support/git-repositories.js";
import { readPrdRecord } from "../state/records.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import { buildSnapshot } from "./snapshot.js";
import { cacheSnapshot, handoffProjection, inspectionSnapshot, statusProjection } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import { runPrdOn } from "../test-support/model-choices.js";
import { billingHolds } from "../../view/src/lib/agents.js";
async function createHarness(options: Parameters<typeof createEngineHarness>[0]) {
  const h = await createEngineHarness(options);
  h.env.KILN_STANDIN_API_ORG = "test-api-organization";
  return h;
}
let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });
/** `kiln handoff` for phase 1's latest conversation with Kiln not running, from the snapshot Kiln saved last. */
const offlineHandoff = async (h: Harness) => {
  cacheSnapshot(h.engine, inspectionSnapshot(h.engine));
  return (await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine.latestSession("1")!.sessionId, h.env)).data;
};
const approval = (h: Harness) => ({ executionId: h.engine.record.executionId, readingId: h.engine.billing.view.next!.readingId, kind: h.engine.billing.view.next!.spending?.charges[0]?.required ?? "paid", approved: true });
async function ready() { await h!.engine.refreshBilling(); await waitFor(() => !h!.engine.readers.claude_code.state.pending); }
describe("Claude billing at the common dispatch boundary", () => {
  it("dispatches nothing before API approval, retains the grant after restart, then gates every phase and finalization", async () => {
    h = await createHarness({ sessions: [landingSession("one"), landingSession("two"), landingSession("three"), pullRequestSession()] });
    h.env.ANTHROPIC_API_KEY = "private-credential-canary"; await ready();
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false });
    expect(h.claudeCalls()).toHaveLength(0); expect(h.engine.record.startedAt).toBeUndefined();
    await h.engine.billingCommand("approval", approval(h)); expect(h.claudeCalls()).toHaveLength(0);
    const approved = h.engine.record.billing!.spending!.decisions.find(d => d.kind === "paid")!;
    expect(approved.id).toBeTruthy();
    h.env.ANTHROPIC_FOUNDRY_RESOURCE = "inactive-foundry";
    h.env.ANTHROPIC_VERTEX_PROJECT_ID = "inactive-vertex";
    h.env.AWS_PROFILE = "inactive-aws-profile";
    h.engine = h.reopenFromDisk(); await h.engine.refreshAgents(); await ready();
    expect(h.engine.record.billing!.spending!.decisions).toContainEqual(approved); expect(h.engine.billing.view.canLaunch).toBe(true);
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true }); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(4); expect(h.engine.record.completedAt).toBeDefined(); expect(h.engine.record.billing!.approval).toBeUndefined(); expect(h.engine.billing.view.canLaunch).toBe(true);
    for (const key of ["1", "2b", "3", "pr"]) expect(h.engine.latestSession(key)!.runs[0]!.billing).toMatchObject({ route: "metered", approved: true });
    const serialized = JSON.stringify(buildSnapshot(h.engine)) + readFileSync(join(h.stateDirectory, "prd.json"), "utf8");
    expect(serialized).not.toContain("private-credential-canary"); expect(JSON.stringify(buildSnapshot(h.engine))).not.toContain(h.engine.record.billing!.key);
  });
  it("holds changed post-setup settings before any model run, survives restart, and approval alone cannot continue", async () => {
    h = await createHarness({ sessions: [landingSession()] }); await ready();
    // An ordinary engine listener changes the impending launch environment as setup finishes.
    const off = h.engine.onChange(() => { if (h!.engine.record.setupCompletedAt) h!.env.ANTHROPIC_API_KEY = "new-post-setup-canary"; });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true }); await h.engine.settled(); off();
    expect(h.claudeCalls()).toHaveLength(0); expect(h.engine.record.billing!.hold).toMatchObject({ phaseKey: "1", action: "launch" });
    expect(h.engine.latestSession("1")!.runs).toHaveLength(0); expect(buildSnapshot(h.engine).feature.state).toBe("needs_you");
    // AC-RUN-05/06: terminal guidance is actionable and never carries the credential.
    const messages = h.events.flatMap(event => event.kind === "message" ? [event.text] : []);
    expect(messages).toContainEqual(expect.stringMatching(/^Billing hold: .*Open Kiln's browser address above to review billing and continue\.$/));
    expect(messages.join("\n")).not.toContain("new-post-setup-canary");
    h.engine = h.reopenFromDisk(); await h.engine.refreshAgents(); await ready();
    expect((await h.engine.decide()).kind).toBe("needs_you"); expect(h.claudeCalls()).toHaveLength(0);
    await h.engine.billingCommand("approval", approval(h)); await h.engine.settled(); expect(h.claudeCalls()).toHaveLength(0);
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true }); await h.engine.settled(); expect(h.claudeCalls().length).toBeGreaterThan(0);
  });
  it("reinspects changed billing between every phase and final delivery instead of reusing Start approval", async () => {
    h = await createHarness({ sessions: [landingSession("one"), landingSession("two"), landingSession("three"), pullRequestSession()] });
    h.env.ANTHROPIC_API_KEY = "phase-context-start"; await ready();
    await h.engine.billingCommand("approval", approval(h));
    const changed = new Set<string>();
    const off = h.engine.onChange(() => {
      for (const key of ["1", "2b", "3"]) if (h!.engine.record.phases[key]?.doneAt && !changed.has(key)) {
        changed.add(key); h!.env.ANTHROPIC_API_KEY = `changed-after-${key}`;
      }
    });
    try {
      await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
      for (const [index, next] of ["2b", "3", "pr"].entries()) {
        expect(h.claudeCalls()).toHaveLength(index + 1);
        expect(h.engine.record.billing!.hold).toMatchObject({ phaseKey: next, action: "launch" });
        expect(h.engine.record.billing!.approval).toBeUndefined();
        expect(h.engine.latestSession(next)!.runs).toHaveLength(0);
        await h.engine.billingCommand("approval", approval(h));
        expect(h.claudeCalls()).toHaveLength(index + 1);
        await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
      }
      expect(h.claudeCalls()).toHaveLength(4); expect(h.engine.record.completedAt).toBeDefined();
    } finally { off(); }
  });
  it("preserves the stopped conversation and checks, holds a changed credential on manual Resume, then resumes explicitly", async () => {
    h = await createHarness({ sessions: [{ actions: [{ write: { path: "partial", content: "saved" } }, { result: "Please finish the mapping." }] }, landingSession()] }); await ready();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const session = h.engine.latestSession("1")!; const checks = structuredClone(h.engine.record.phases["1"]!.stop!.checks);
    const attempt = buildSnapshot(h.engine).needsYou!.phaseRecovery!;
    h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(1); expect(h.engine.latestSession("1")!.runs).toHaveLength(1);
    expect(h.engine.record.phases["1"]!.stop!.checks).toEqual(checks); expect(h.engine.record.billing!.hold?.sessionId).toBe(session.sessionId);
    // Status reads the hold's own check run while it names the stopped phase, never the stop's earlier one (waivers "Check Runs").
    const hold = h.engine.record.billing!.hold!;
    expect(hold.run!.id).not.toBe(h.engine.record.phases["1"]!.stop!.run?.id);
    const status = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine) as unknown as { stop: { check_run: { id: string } | null } };
    expect(status.stop.check_run?.id).toBe(hold.run!.id);
    expect(buildSnapshot(h.engine).needsYou!.phaseRecovery!.attemptStartedAt).toBe(attempt.attemptStartedAt);
    expect(buildSnapshot(h.engine).needsYou!.phaseRecovery!.target.stoppedAt).not.toBe(attempt.target.stoppedAt);
    expect(existsSync(join(h.engine.worktreePath, "partial"))).toBe(true);
    // A failed auth lookup after this hold cannot convert the last detected API route into a subscription.
    delete h.env.ANTHROPIC_AUTH_TOKEN;
    h.env.KILN_STANDIN_ACCOUNT = join(h.sandbox.root, "unreadable-auth");
    writeFileSync(h.env.KILN_STANDIN_ACCOUNT, "unreadable");
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(1);
    expect(h.engine.record.billing?.hold?.observed.route).toBe("metered");
    // Nor offer the conversation's terminal resume on its strength (AC-SPEND-04).
    expect(buildSnapshot(h.engine).needsYou?.resumeCommand).toBeUndefined();
    expect(await offlineHandoff(h)).toMatchObject({ resumable: false, resume_command: null });
    delete h.env.KILN_STANDIN_ACCOUNT;
    h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    await h.engine.refreshBilling();
    await h.engine.billingCommand("approval", approval(h)); expect(h.claudeCalls()).toHaveLength(1);
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.claudeCalls()[1]!.args).toContain("--resume"); expect(h.engine.latestSession("1")!.sessionId).toBe(session.sessionId); expect(h.engine.latestSession("1")!.runs[1]!.billing?.approved).toBe(true);
  });
  it("starts and resumes subscription work without approval when only inactive provider endpoints are present", async () => {
    h = await createHarness({ sessions: [{ actions: [{ result: "Saved work." }] }, landingSession()] });
    h.env.KILN_STANDIN_VERSION = "2.1.312";
    h.env.AWS_ENDPOINT_URL = "https://unrelated-aws.example.test";
    h.env.ANTHROPIC_VERTEX_BASE_URL = "https://inactive-vertex.example.test";
    await ready(); expect(h.engine.billing.view.next).toMatchObject({ route: "subscription", sources: [] });
    expect(h.engine.billing.view.canLaunch).toBe(true);
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true }); await h.engine.settled();
    const first = h.engine.latestSession("1")!;
    expect(first.runs[0]!.billing).toMatchObject({ route: "subscription", approved: true });
    h.engine = h.reopenFromDisk(); await h.engine.refreshAgents(); await ready();
    expect(h.engine.billing.view.canLaunch).toBe(true);
    expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true, outcome: "resume_requested" }); await h.engine.settled();
    expect(h.claudeCalls()[1]!.args).toContain("--resume");
    expect(h.engine.latestSession("1")!.sessionId).toBe(first.sessionId);
    expect(h.engine.latestSession("1")!.runs[1]!.billing).toMatchObject({ route: "subscription", approved: true });
    expect(h.engine.record.billing!.approval).toBeUndefined(); expect(h.engine.record.billing!.hold).toBeUndefined();
  });
  it("holds an explicit Claude sign-out, then resumes the same session with an unreadable account and later a missing plan", async () => {
    const stopped = { actions: [{ result: "Waiting for the next instruction." }] };
    h = await createHarness({ sessions: [stopped, stopped, stopped] });
    await ready();
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    const original = h.engine.latestSession("1")!;
    const authFile = join(h.sandbox.root, "resume-auth.json");
    h.env.KILN_STANDIN_ACCOUNT = authFile;
    writeFileSync(authFile, JSON.stringify({ loggedIn: false }));
    await h.engine.resume(recoveryRequest(h.engine));
    await h.engine.settled();
    expect(h.engine.record.billing?.hold).toMatchObject({ sessionId: original.sessionId, reason: expect.stringContaining("Not signed in") });
    expect(h.claudeCalls()).toHaveLength(1);
    expect(billingHolds(buildSnapshot(h.engine), "claude_code", "1")).toBe(true);
    // A sign-out withholds the terminal resume too.
    expect(buildSnapshot(h.engine).needsYou?.resumeCommand).toBeUndefined();
    expect(await offlineHandoff(h)).toMatchObject({ resumable: false, resume_command: null });

    writeFileSync(authFile, "unreadable");
    // A settings reading that fails, even taken again, doesn't hold Kiln's own Resume either (AC-SPEND-04).
    h.env.KILN_STANDIN_VERSION_FAILS = "1";
    h.reopenFromDisk();
    await h.engine.resume(recoveryRequest(h.engine));
    await h.engine.settled();
    expect(h.engine.record.billing?.hold).toBeUndefined();
    expect(h.claudeCalls()[1]?.args).toEqual(expect.arrayContaining(["--resume", original.sessionId]));
    const resumed = h.engine.latestSession("1")!;
    // The page's own Resume stays enabled on the unreadable account, as a fresh launch doesn't (AC-SPEND-04).
    const held = buildSnapshot(h.engine);
    expect(held.resumes).toEqual([{ activityKey: "1", billingPermits: true }]);
    expect(billingHolds(held, "claude_code", "1")).toBe(false);
    expect(billingHolds(held, "claude_code")).toBe(true);
    expect(resumed.runs[0]?.billing?.plan).toBe("Max plan");
    expect(resumed.runs[1]?.billing?.plan).toBeUndefined();
    expect(resumed.runs[1]?.billing?.email).toBeUndefined();
    expect(h.engine.billing.view.canLaunch).toBe(false);
    expect(buildSnapshot(h.engine).needsYou?.freshSessionCommand).toBe("");
    // The saved conversation's terminal resume stays offered, on the stopped page and by kiln handoff (AC-SPEND-04).
    expect(buildSnapshot(h.engine).needsYou?.resumeCommand).toContain(`--resume ${original.sessionId}`);
    const handoff = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), original.sessionId, h.env, h.engine);
    expect(handoff.data).toMatchObject({ resumable: true, resume_command: expect.stringContaining(`--resume ${original.sessionId}`) });
    expect(h.engine.billing.view.next?.diagnostics).toEqual(["inspection_read_failed"]);
    delete h.env.KILN_STANDIN_VERSION_FAILS;
    // With Kiln not running, kiln handoff takes the stop's cached resume command as the controller's judgment,
    // and still refuses it when the terminal's environment carries an API key.
    cacheSnapshot(h.engine, inspectionSnapshot(h.engine));
    const offline = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), original.sessionId, h.env);
    expect(offline.data).toMatchObject({ resumable: true, resume_command: expect.stringContaining(`--resume ${original.sessionId}`) });
    const keyed = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), original.sessionId, { ...h.env, ANTHROPIC_API_KEY: "terminal-canary" });
    expect(keyed.data).toMatchObject({ resumable: false, resume_command: null });
    // Every provider selection Kiln's live check counts refuses it too, whatever truthy spelling it takes.
    for (const extra of [{ CLAUDE_CODE_USE_MANTLE: "true" }, { CLAUDE_CODE_USE_BEDROCK: "yes" }, { ANTHROPIC_PROFILE: "work" }]) {
      const routed = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), original.sessionId, { ...h.env, ...extra });
      expect(routed.data, JSON.stringify(extra)).toMatchObject({ resumable: false, resume_command: null });
    }

    writeFileSync(authFile, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", email: "switched@example.test" }));
    await h.engine.resume(recoveryRequest(h.engine));
    await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(3);
    expect(h.claudeCalls()[2]?.args).toEqual(expect.arrayContaining(["--resume", original.sessionId]));
    expect(h.engine.latestSession("1")!.runs[2]?.billing).toMatchObject({ email: "switched@example.test", approved: true });
  });
  it("refuses an unidentified cloud payer and tracks changes to the selected endpoint", async () => {
    h = await createHarness({ sessions: [] }); h.env.KILN_STANDIN_VERSION = "2.1.312";
    h.env.CLAUDE_CODE_USE_BEDROCK = "1"; h.env.ANTHROPIC_BEDROCK_BASE_URL = "https://gateway-one.example.test";
    await ready(); expect(h.engine.billing.view.next).toMatchObject({ route: "metered", sources: expect.arrayContaining(["Kiln environment · ANTHROPIC_BEDROCK_BASE_URL"]) });
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false }); expect(h.claudeCalls()).toHaveLength(0);
    await expect(h.engine.billingCommand("approval", approval(h))).rejects.toMatchObject({ code: "stale_billing_reading" }); const digest = h.engine.record.billing!.current!.fingerprint;
    h.env.ANTHROPIC_VERTEX_BASE_URL = "https://inactive.example.test"; await ready();
    expect(h.engine.billing.view.next!.spending?.unavailable).toContain("cloud credential"); expect(h.engine.record.billing!.current!.fingerprint).toBe(digest);
    h.env.GOOGLE_APPLICATION_CREDENTIALS = "/unrelated/google.json"; h.env.ANTHROPIC_FOUNDRY_RESOURCE = "unrelated-foundry"; await ready();
    expect(h.engine.billing.view.next!.spending?.unavailable).toContain("cloud credential"); expect(h.engine.record.billing!.current!.fingerprint).toBe(digest);
    h.env.ANTHROPIC_BEDROCK_BASE_URL = "https://gateway-two.example.test"; await ready();
    expect(h.engine.billing.view.next!.approved).toBe(false); expect(h.engine.record.billing!.current!.fingerprint).not.toBe(digest);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false }); expect(h.claudeCalls()).toHaveLength(0);
  });
  it("serializes approval against Start/clear and prevents stale credential replacement from inheriting a click", async () => {
    h = await createHarness({ sessions: [] }); h.env.ANTHROPIC_API_KEY = "A"; await ready();
    const old = approval(h); h.env.ANTHROPIC_API_KEY = "B";
    await expect(h.engine.billingCommand("approval", old)).rejects.toMatchObject({ code: "stale_billing_reading" });
    expect(readPrdRecord(h.stateDirectory)?.billing?.approval).toBeUndefined();
    const command = h.engine.billingCommand("approval", approval(h));
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false });
    await expect(h.engine.billingCommand("clear", approval(h))).rejects.toMatchObject({ code: "invalid_request" });
    await command; expect(h.claudeCalls()).toHaveLength(0);
  });
  it("suspends automatic usage recovery at a billing hold, retaining the refusal and requiring explicit Resume after approval", async () => {
    const claude = new ScriptedClaude(() => new Date());
    const initial = signedIn([usageRow("session", 40)]);
    claude.queue(initial, initial, initial);
    // The model responds before the refusal, so the phase has started and its wait resumes its own conversation (Kiln Phase Model Tiers AC-PICK-04).
    h = await createHarness({ sessions: [{ actions: [{ text: "Working on intake." }, { refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3600 } }, { exit: 1 }] }, landingSession()], engineOptions: { claude } }); await ready();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1"); const wait = structuredClone(h.engine.record.phases["1"]!.wait);
    const refusal = structuredClone(h.engine.latestSession("1")!.runs[0]!.limitRefusal);
    h.env.ANTHROPIC_API_KEY = "auto-recovery-canary";
    claude.queue(signedIn([usageRow("session", 10)]), signedIn([usageRow("session", 10)]));
    await waitFor(() => !!h!.engine.record.billing!.hold); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(1); expect(h.engine.record.phases["1"]!.wait).toMatchObject({ since: wait!.since, sessionId: wait!.sessionId, run: wait!.run });
    expect(h.engine.latestSession("1")!.runs[0]!.limitRefusal).toEqual({ ...refusal, account: { email: "alex@acme-shop.dev", orgId: "org-alex" } });
    await h.engine.billingCommand("approval", approval(h)); claude.queue(signedIn([usageRow("session", 1)]));
    await h.engine.settled(); expect(h.claudeCalls()).toHaveLength(1);
    expect(h.engine.record.billing!.hold).toBeDefined();
    claude.queue(signedIn([usageRow("session", 10)])); await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.engine.latestSession("1")!.runs[1]).toMatchObject({ cause: "person_resume", billing: { route: "metered", approved: true } });
  });

  // AC-RUN-01/03: use the real interrupted-session and wake paths, not a manual Resume proxy.
  it.each(["restart", "sleep"] as const)("holds a changed billing source on automatic %s recovery without losing the conversation", async mode => {
    let slept = ""; let reported = false;
    h = await createHarness({ sessions: [], engineOptions: {
      stopWaitMs: 50, killGraceMs: 50, sleepCheckMs: 20,
      sleepReader: { next: async () => {
        if (reported || !slept || !existsSync(slept)) return [];
        reported = true; writeFileSync(`${slept}.found`, "");
        return [{ at: new Date(Date.now() - 600_000).toISOString(), seconds: 600 }];
      } },
    } });
    slept = join(h.sandbox.root, "billing-sleep"); const working = join(h.sandbox.root, "billing-working");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
      { actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Saving partial billing work." }, { write: { path: "partial-billing-work.txt", content: "retained" } }, { touch: working },
        ...(mode === "restart" ? [{ work: "npm test" }] : [{ waitForFile: `${slept}.found` }, { stderr: "API Error: Connection error." }, { exit: 1 }])] },
      { actions: [{ result: "Saved conversation still needs input." }] },
    ] }));
    await ready(); await h.engine.start({ refinementConfirmed: true }); await waitFor(() => existsSync(working));
    const original = h.engine.latestSession("1")!;
    expect(original.runs[0]!.billing?.route).toBe("subscription");
    if (mode === "restart") {
      await h.engine.stop("sigint"); h.env.ANTHROPIC_API_KEY = "recovery-secret-canary";
      h.engine = h.reopenFromDisk(); await h.engine.prepare();
      expect((await h.engine.decide()).kind).toBe("resume"); await h.engine.continue();
    } else {
      // The stand-in's file write can precede Kiln reading its stdout. A sleep
      // must begin after the last pre-sleep model response has been observed.
      await waitFor(() => h!.engine.outputLines(original).some(line => line.text === "Saving partial billing work."));
      h.env.ANTHROPIC_API_KEY = "recovery-secret-canary"; writeFileSync(slept, "");
    }
    await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(1);
    expect(h.engine.latestSession("1")!.runs).toHaveLength(1);
    expect(h.engine.latestSession("1")!.runs[0]!.interruptedBy).toBe(mode === "restart" ? "sigint" : "sleep");
    expect(h.engine.record.billing!.hold).toMatchObject({ action: "resume", sessionId: original.sessionId, phaseKey: "1" });
    expect(readFileSync(join(h.engine.worktreePath, "partial-billing-work.txt"), "utf8")).toBe("retained");
    await h.engine.billingCommand("approval", approval(h)); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(1);
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(2); expect(h.claudeCalls()[1]!.args).toContain("--resume");
    expect(h.engine.latestSession("1")!.sessionId).toBe(original.sessionId);
    expect(h.engine.latestSession("1")!.runs[1]).toMatchObject({ cause: "person_resume", billing: { route: "metered", approved: true } });
  });

  it("holds Resume now at a changed billing source even when the usage percentage is only advisory", async () => {
    const claude = new ScriptedClaude(() => new Date());
    const initial = signedIn([usageRow("session", 40)]);
    claude.queue(initial, initial, initial);
    h = await createHarness({ sessions: [
      // The model responds before the refusal, so the phase has started (Kiln Phase Model Tiers AC-PICK-04).
      { actions: [{ text: "Working on intake." }, { refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3600 } }, { exit: 1 }] },
      { actions: [{ result: "Manual recovery still needs input." }] },
    ], engineOptions: { claude } }); await ready();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    const wait = structuredClone(h.engine.record.phases["1"]!.wait!);
    // Finish the first post-refusal attribution before taking the preservation baseline.
    claude.queue(signedIn([usageRow("session", 100)]));
    await waitFor(() => !!h!.engine.latestSession("1")!.runs[0]!.limitRefusal?.account);
    const first = structuredClone(h.engine.latestSession("1")!.runs[0]!);
    h.env.ANTHROPIC_API_KEY = "resume-now-private-canary";
    claude.queue(signedIn([usageRow("session", 100)]));
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(1); expect(h.engine.latestSession("1")!.runs).toHaveLength(1);
    expect(h.engine.record.billing!.hold).toMatchObject({ action: "resume", sessionId: wait.sessionId });
    expect(h.engine.record.phases["1"]!.wait).toMatchObject({ since: wait.since, run: wait.run, sessionId: wait.sessionId });
    expect(h.engine.latestSession("1")!.runs[0]!.limitRefusal).toEqual(first.limitRefusal);
    // The hold's card still says which limit stopped the work and when it resets, and once the charges are allowed how to use another account (Kiln Follow Your Run UI AC-STOP-04).
    expect(buildSnapshot(h.engine).work![0]).toMatchObject({ state: "needs_you", limit: { label: first.limitRefusal!.label, resetsAt: first.limitRefusal!.resetsAt }, terminal: { kind: "withheld" } });
    await h.engine.billingCommand("approval", approval(h)); await h.engine.settled(); expect(h.claudeCalls()).toHaveLength(1);
    expect(buildSnapshot(h.engine).work![0]).toMatchObject({ limit: { resetsAt: first.limitRefusal!.resetsAt }, terminal: { also: { command: "claude auth login" } } });
    claude.queue(signedIn([usageRow("session", 100)]));
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.engine.latestSession("1")!.runs[1]).toMatchObject({ cause: "person_resume", billing: { route: "metered", approved: true } });
    expect(h.claudeCalls()).toHaveLength(2);
  });

  it("resumes the saved model when a different next-session choice was retired, while still checking billing", async () => {
    h = await createHarness({ sessions: [{ actions: [{ result: "Need a mapping answer." }] }, landingSession()] }); await ready();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); const original = h.engine.latestSession("1")!;
    await runPrdOn(h.engine, { agentId: "claude_code", model: "sonnet", effort: "medium" }, false);
    const file = join(h.sandbox.root, "retired-next-model.json");
    const catalogue = JSON.parse(readFileSync(new URL("../../test/fixtures/proof-gate-1/supported-models.json", import.meta.url), "utf8"));
    writeFileSync(file, JSON.stringify({ models: catalogue.models.filter((m: { value: string }) => m.value !== "sonnet") })); h.env.KILN_STANDIN_MODELS = file;
    await h.engine.refreshAgents(); await h.engine.refreshBilling();
    // Phase 1 has started, so only the next phase's choice is retired.
    expect(h.engine.selectionError).toBeUndefined(); expect(h.engine.notStartedChoice("2b").problem).toContain("sonnet"); expect(h.engine.billing.view.canLaunch).toBe(true);
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.claudeCalls()[1]!.args).toEqual(expect.arrayContaining(["--resume", original.sessionId, "--model", "claude-opus-5-5"]));
    expect(h.engine.latestSession("1")!.runs).toHaveLength(2); expect(h.engine.record.phases["1"]!.doneAt).toBeDefined();
    expect(h.engine.record.phases["2b"]!.stop?.kind).toBe("selection");
  });

  it("ends a billing inspection's helper when the engine is closed without a stop", async () => {
    // kiln run closes an engine whose setup couldn't finish and serves another; Ctrl+C then stops only the new one.
    h = await createHarness({ sessions: [] }); await ready();
    // The stand-in holds its first account read on one variable and every later one on the other.
    const gate = join(h.sandbox.root, "auth-gate"); h.env.KILN_STANDIN_AUTH_WAIT = gate; h.env.KILN_STANDIN_AUTH_AFTER_WAIT = gate;
    const log = `${h.scenarioPath}.helpers.jsonl`;
    const helpers = () => readFileSync(log, "utf8").trim().split("\n").map(line => JSON.parse(line) as { kind: string; cwd: string; pid: number });
    const earlier = helpers().length;
    const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    try {
      const engine = h.reopenFromDisk();
      // The new engine's inspection reads the account in the launch folder, and the gate holds that read open.
      const inspecting = () => helpers().slice(earlier).find(call => call.kind === "account" && call.cwd === h!.repository);
      await waitFor(() => inspecting() !== undefined);
      const { pid } = inspecting()!;
      expect(alive(pid)).toBe(true);
      engine.close();
      // The held read ends, and so does every other helper the closed engine had started.
      await waitFor(() => !alive(pid) && helpers().slice(earlier).every(call => !alive(call.pid)), 5_000);
      // Once its inspection has settled, the closed engine has started nothing further.
      const started = helpers().length;
      await engine.refreshBilling().catch(() => undefined);
      expect(helpers()).toHaveLength(started);
    } finally { writeFileSync(gate, ""); }
  });

  it.each(["stale", "mismatched", "unattributed", "missing"])("replaces %s cached overflow with a fresh attributed read while retaining usage rows", async kind => {
    const claude = new ScriptedClaude(() => new Date());
    const overflow = { enabled: true, observedAt: new Date(Date.now() - (kind === "stale" ? 6 * 60_000 : 0)).toISOString(), ...(kind === "unattributed" ? {} : { email: kind === "mismatched" ? "other@example.test" : "alex@acme-shop.dev", orgId: "org-alex" }) };
    const cached = signedIn([usageRow("session", 42)], kind === "missing" ? {} : { extraUsage: overflow });
    claude.queue(cached, cached);
    h = await createHarness({ sessions: [], engineOptions: { claude } });
    h.env.KILN_STANDIN_VERSION = "2.1.312"; const account = join(h.sandbox.root, "attributed-account.json");
    writeFileSync(account, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", email: "alex@acme-shop.dev", orgId: "org-alex", subscriptionType: "max" })); h.env.KILN_STANDIN_ACCOUNT = account;
    await h.engine.refreshBilling();
    expect(h.engine.billing.view.next).toMatchObject({ route: "subscription", approved: true });
    expect(h.engine.billing.view.next?.overflow).toMatchObject({ enabled: false }); expect(h.engine.billing.view.canLaunch).toBe(true);
    expect(h.engine.readers.claude_code.state.account?.limits).toMatchObject([{ kind: "session", percent: 42 }]);
    expect(h.engine.record.billing?.hold).toBeUndefined(); expect(h.claudeCalls()).toHaveLength(0);
  });

});

describe("a billing hold on a phase holding a session's request (find repositories anywhere, \"The stops that ask\")", () => {
  const request = { addressPath: "acme-labs/ledger", at: "2026-11-22T12:00:00.000Z" };
  it("saves the question on a launch hold with no retained stop, shows it after a restart without searching, and takes the answer there", async () => {
    h = await createHarness({ sessions: [landingSession()] }); await ready();
    // The phase holds a request a session made earlier; the hold is made as setup finishes.
    const off = h.engine.onChange(() => {
      if (!h!.engine.record.setupCompletedAt || h!.engine.record.phases["1"]?.repositoryRequests) return;
      (h!.engine.record.phases["1"] ??= { sessionIds: [], finishedByPerson: false, repositories: {} }).repositoryRequests = [request];
      h!.env.ANTHROPIC_API_KEY = "new-post-setup-canary";
    });
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled(); off();
    expect(h.engine.record.billing!.hold).toMatchObject({ phaseKey: "1", action: "launch" });
    await waitFor(() => h!.engine.record.billing!.hold!.locate !== undefined);
    expect(h.engine.record.phases["1"]!.stop).toBeUndefined();
    expect(h.engine.record.billing!.hold!.locate).toMatchObject([{ kind: "where", repository: "acme-labs/ledger", checkouts: [] }]);
    // A restarted Kiln shows the hold's saved question from the record.
    h.engine = h.reopenFromDisk(); await h.engine.refreshAgents(); await ready();
    expect((await h.engine.decide()).kind).toBe("needs_you");
    expect(buildSnapshot(h.engine).needsYou!.locate).toMatchObject([{ repository: "acme-labs/ledger", label: "ledger" }]);
    const status = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine) as unknown as { stop: { locate: { address_path: string; available: boolean }[] } };
    expect(status.stop.locate).toMatchObject([{ address_path: "acme-labs/ledger", available: true }]);
    // The hold's phase is the stopped phase, so an answer is accepted there.
    const origin = createGithubOrigin(h.sandbox, "acme-labs", "ledger");
    const ledger = createRepository(h.sandbox, "elsewhere/deep/er/still/ledger", origin.url);
    Object.assign(h.env, h.sandbox.env);
    expect(await h.engine.locateAtStop("acme-labs/ledger", ledger)).toMatchObject({ ok: true, outcome: "located" });
    expect(h.engine.record.billing!.hold!.locate).toBeUndefined();
    expect(h.engine.record.phases["1"]!.repositoryRequests).toBeUndefined();
  });

  it("saves the question on the retained stop when a Resume is held", async () => {
    h = await createHarness({ sessions: [{ actions: [{ result: "Please finish the mapping." }] }, landingSession()] }); await ready();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    h.engine.record.phases["1"]!.repositoryRequests = [request];
    h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.engine.record.billing!.hold?.phaseKey).toBe("1");
    await waitFor(() => h!.engine.record.phases["1"]!.stop!.locate !== undefined);
    expect(h.engine.record.billing!.hold!.locate).toBeUndefined();
    expect(buildSnapshot(h.engine).needsYou!.locate).toMatchObject([{ repository: "acme-labs/ledger" }]);
  });
});

// AC-SPEND-01 and AC-RUN-07: a controlled paid transition on the Claude subscription. Between
// phases the account turns usage credits on with a monthly limit; the next activities dispatch
// on the subscription's settings with no Kiln spending decision or hold.
describe("a Claude subscription that starts drawing usage credits mid-run", () => {
  it("dispatches every later phase and delivery with no new acknowledgement", async () => {
    h = await createHarness({ sessions: [landingSession("one"), landingSession("two"), landingSession("three"), pullRequestSession()] });
    const usage = join(h.sandbox.root, "usage.jsonl");
    const base = readFileSync(new URL("../../test/fixtures/proof-gate-1/usage-report-idle.jsonl", import.meta.url), "utf8").trim().split("\n");
    const credits = (extra: Record<string, unknown>) => writeFileSync(usage, base.map(line => { const e = JSON.parse(line); if (e.usage_report?.rate_limits) e.usage_report.rate_limits.extra_usage = extra; return JSON.stringify(e); }).join("\n"));
    credits({ is_enabled: false, monthly_limit: null, currency: null });
    h.env.KILN_STANDIN_USAGE = usage;
    await ready();
    expect(h.engine.billing.view.next?.spending).toMatchObject({ permitted: true, charges: [{ required: "subscription", route: "Claude subscription" }] });
    let switched = false;
    const off = h.engine.onChange(() => { if (!switched && h!.engine.record.phases["1"]?.doneAt) { switched = true; credits({ is_enabled: true, monthly_limit: 5000, currency: "USD" }); } });
    try {
      expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
      await h.engine.settled();
    } finally { off(); }
    expect(switched).toBe(true);
    expect(h.claudeCalls()).toHaveLength(4); expect(h.engine.record.completedAt).toBeDefined();
    expect(h.engine.record.billing!.spending?.decisions ?? []).toEqual([]);
    expect(h.engine.record.billing!.hold).toBeUndefined();
    const charge = (key: string) => h!.engine.latestSession(key)!.runs[0]!.billing!.spending!.charges[0]!;
    expect(charge("1")).toMatchObject({ required: "subscription", exposure: "Monthly usage-credit limit unreadable, potentially uncapped" });
    // Each later launch read the account again and saw the credits turned on.
    for (const key of ["2b", "3", "pr"]) {
      expect(h.engine.latestSession(key)!.runs[0]!.billing).toMatchObject({ route: "subscription", approved: true });
      expect(charge(key)).toMatchObject({ required: "subscription", exposure: expect.stringMatching(/^USD\s50\.00 per month$/) });
      expect(charge(key).paidId).toBeUndefined();
    }
  });
});

describe("an accepted metered route through recovery, and a model refusal on resume (AC-SPEND-03, AC-SPEND-04)", () => {
  it("resumes a stopped phase on the route accepted for this execution, with no new decision", async () => {
    h = await createHarness({ sessions: [{ actions: [{ write: { path: "partial", content: "saved" } }, { result: "Please finish the mapping." }] }, landingSession()] });
    h.env.ANTHROPIC_API_KEY = "accepted-route-canary"; await ready();
    const accepted = await h.engine.billingCommand("approval", approval(h));
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const session = h.engine.latestSession("1")!;
    expect(h.engine.record.phases["1"]!.stop).toBeDefined();
    // With Kiln not running, kiln handoff still offers the terminal resume on the accepted metered route, with the
    // API key that route needs in the terminal's environment.
    cacheSnapshot(h.engine, inspectionSnapshot(h.engine));
    const offline = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), session.sessionId, h.env);
    expect(offline.data).toMatchObject({ resumable: true, resume_command: expect.stringContaining(`--resume ${session.sessionId}`) });
    h.engine = h.reopenFromDisk(); await h.engine.refreshAgents(); await ready();
    expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true }); await h.engine.settled();
    expect(h.claudeCalls().length).toBeGreaterThanOrEqual(2);
    expect(h.claudeCalls()[1]!.args).toContain("--resume");
    expect(h.engine.latestSession("1")!.sessionId).toBe(session.sessionId);
    expect(h.engine.latestSession("1")!.runs[1]!.billing).toMatchObject({ route: "metered", approved: true });
    expect(h.engine.record.billing!.spending!.decisions.map(d => d.id)).toEqual([accepted.decisionId]);
    expect(h.engine.record.billing!.hold).toBeUndefined();
  });
  it("honors a model-access refusal on a subscription resume: it stops on the same session and launches nothing else", async () => {
    const refusal = "There's an issue with the selected model (claude-opus-4-8). It may not exist or you may not have access to it.";
    h = await createHarness({ sessions: [{ actions: [{ result: "Waiting for the next instruction." }] }, { actions: [{ stderr: refusal }, { exit: 1 }] }, landingSession()] });
    await ready();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const session = h.engine.latestSession("1")!;
    const stoppedAt = h.engine.record.phases["1"]!.stop!.at;
    await h.engine.resume(recoveryRequest(h.engine)); await h.engine.settled();
    expect(h.claudeCalls()).toHaveLength(2);
    expect(h.claudeCalls()[1]!.args).toContain("--resume");
    const latest = h.engine.latestSession("1")!;
    expect(latest.sessionId).toBe(session.sessionId);
    expect(latest.runs[1]).toMatchObject({ exitCode: 1 });
    expect(h.engine.record.phases["1"]!.stop!.at).not.toBe(stoppedAt);
    expect(h.engine.record.phases["1"]!.doneAt).toBeUndefined();
    // The stop offers Resume on that same session; Kiln picks no other model or agent.
    expect(buildSnapshot(h.engine).needsYou).toMatchObject({ exitCode: 1, resumeOffered: true, sessionId: session.sessionId, agentId: "claude_code" });
  });
});
