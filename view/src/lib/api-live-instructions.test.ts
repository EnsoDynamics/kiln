// Pause now and Cancel keep one instruction ID only while the answer is uncertain, so a Pause now
// pressed again after a Cancel is a new instruction (Kiln Pause Now, "Design Decisions").
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { LiveTarget } from "../../../src/live/target.js";
import { cancelTakeOver, checkAgain, checkForNewPhases, chooseStartFrom, locateRepository, pause, takeOver, type PageConfig } from "./api.js";
import { Connection } from "./connection.svelte.js";

const target: LiveTarget = { executionId: "e", activityId: "a", activityKey: "2b", sessionId: "s", providerSessionId: "s", attemptId: "t" };
const config: PageConfig = { token: "token", base: "/customer-returns" };

/** Answers each request with the next status, and records each request's instruction ID and path. */
function answering(...statuses: (number | "network")[]) {
  const sent: { path: string; instructionId: string; takeoverInstructionId?: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { instructionId: string; takeoverInstructionId?: string };
    sent.push({ path, instructionId: body.instructionId, ...(body.takeoverInstructionId ? { takeoverInstructionId: body.takeoverInstructionId } : {}) });
    const status = statuses.shift() ?? 202;
    if (status === "network") throw new Error("Network down.");
    return new Response(JSON.stringify(status < 300 ? { ok: true, receipt: {} } : { ok: false, code: "x", reason: "Refused." }), { status });
  }));
  return sent;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("live instruction identity", () => {
  it("replays the same Pause now instruction after an uncertain answer, then starts a new one after a definite answer", async () => {
    const sent = answering("network", 503, 202, 202);
    expect((await takeOver(config, target)).ok).toBe(false);
    expect((await takeOver(config, target)).ok).toBe(false);
    expect((await takeOver(config, target)).ok).toBe(true);
    await takeOver(config, target);
    expect(sent[1]!.instructionId).toBe(sent[0]!.instructionId);
    expect(sent[2]!.instructionId).toBe(sent[0]!.instructionId);
    expect(sent[3]!.instructionId).not.toBe(sent[2]!.instructionId);
  });

  it("forgets a refused instruction, and sends Cancel to its own route with the hold's instruction ID", async () => {
    const sent = answering(409, 503, 202);
    const refused = await cancelTakeOver(config, target, "pause-now-2b");
    // The refusal's code reaches the page, as a paused Start's does (run restart AC-FROM-06).
    expect(refused).toEqual({ ok: false, reason: "Refused.", code: "x" });
    await cancelTakeOver(config, target, "pause-now-2b");
    await cancelTakeOver(config, target, "pause-now-2b");
    expect(sent.map(one => one.path)).toEqual(["/api/live/cancel-take-over", "/api/live/cancel-take-over", "/api/live/cancel-take-over"]);
    expect(sent.every(one => one.takeoverInstructionId === "pause-now-2b")).toBe(true);
    expect(sent[1]!.instructionId).not.toBe(sent[0]!.instructionId);
    expect(sent[2]!.instructionId).toBe(sent[1]!.instructionId);
  });
});

describe("an answer to where a repository is", () => {
  it("is a new instruction when given again after git couldn't check it, and the same one while its outcome isn't known (Kiln Start the Build Repositories AC-HOLD-02)", async () => {
    const ids: string[] = [];
    const answers = [{ code: "check_unavailable", reason: "Couldn't read it.", retryWithNewCommand: true }, { code: "operation_indeterminate", reason: "Not known." }, {}];
    vi.stubGlobal("fetch", vi.fn(async (_path: string, init: RequestInit) => {
      ids.push((init.headers as Record<string, string>)["X-Kiln-Command-Id"]!);
      const answer = answers.shift()!;
      return new Response(JSON.stringify(answer), { status: "code" in answer ? 503 : 200 });
    }));
    const page: PageConfig = { token: "token", base: "/customer-returns", controlToken: "e:before" };
    for (let press = 0; press < 3; press++) await locateRepository(page, "acme/loyalty-api", "~/code/loyalty-api");
    expect([ids[1] === ids[0], ids[2] === ids[1]]).toEqual([false, true]);
  });
});

describe("the check for new phases", () => {
  it("takes the status token its answer carries, so a press straight after it is not refused as stale", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ check: { status: "unchanged" }, controlToken: "e:after-check" }), { status: 200 })));
    const page: PageConfig = { token: "token", base: "/customer-returns", controlToken: "e:before-check" };
    expect((await checkForNewPhases(page, false)).check).toMatchObject({ status: "unchanged" });
    expect(page.controlToken).toBe("e:after-check");
  });
});

describe("the phase an action is for (Kiln Parallel Phases, \"HTTP\")", () => {
  it("names the phase the page shows, with that phase's token, on an action on one phase, and sends the run's on the rest", async () => {
    const sent: { path: string; headers: Record<string, string> }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit) => {
      sent.push({ path, headers: init.headers as Record<string, string> });
      return new Response(JSON.stringify({ ok: true, controlToken: `after ${path}` }));
    }));
    const shared: PageConfig = { token: "token", base: "/customer-returns", controlToken: "run", phase: { key: "2", token: "phase 2" } };
    await checkAgain(shared); await pause(shared); await checkAgain(shared); await pause(shared);
    expect(sent.map(({ path, headers }) => [path, headers["X-Kiln-Phase"], headers["X-Kiln-Status"]])).toEqual([
      ["/api/check-again", "2", "phase 2"], ["/api/pause", undefined, "run"],
      // Each answer's token replaces only its own.
      ["/api/check-again", "2", "after /api/check-again"], ["/api/pause", undefined, "after /api/pause"],
    ]);
  });
});

// Snapshots and answers travel on separate connections, so either can arrive first. Kiln numbers both as it writes them.
describe("an answer and a snapshot that cross", () => {
  /** A page on Kiln's event stream. Each request waits until the test answers it. */
  function openPage() {
    let receive!: (event: { lastEventId: string; data: string }) => void;
    vi.stubGlobal("EventSource", class { addEventListener(name: string, listener: typeof receive) { if (name === "snapshot") receive = listener; } close() {} });
    const sent: { status: string | undefined; answer: (order: number, controlToken: string) => void }[] = [];
    vi.stubGlobal("fetch", vi.fn((_path: string, init: RequestInit) => new Promise<Response>(resolve => {
      sent.push({ status: (init.headers as Record<string, string>)["X-Kiln-Status"], answer: (order, controlToken) => resolve(new Response(JSON.stringify({ ok: true, controlToken }), { headers: { "X-Kiln-Order": String(order) } })) });
    })));
    const page: PageConfig = { token: "token", base: "/customer-returns" };
    const connection = new Connection(page);
    connection.open();
    onTestFinished(() => connection.close());
    const snapshot = (order: number, controlToken: string, phaseTokens: Record<string, string> = {}) => receive({ lastEventId: String(order), data: JSON.stringify({ controlToken, feature: {}, inProgress: Object.entries(phaseTokens).map(([key, token], index) => ({ key, controlToken: token, shown: index === 0 })) }) });
    const requests = (count: number) => vi.waitFor(() => expect(sent).toHaveLength(count), { interval: 1 });
    return { page, sent, snapshot, requests };
  }

  it.each<[string, (page: PageConfig) => Promise<unknown>]>([
    ["a command", page => pause(page)],
    ["the check for new phases", page => checkForNewPhases(page, false)],
    ["a choice under Start from", page => chooseStartFrom(page, { newFromBase: true })],
  ])("keeps a newer snapshot's token when the answer to %s arrives after it", async (_name, act) => {
    const { page, sent, snapshot, requests } = openPage();
    snapshot(1, "opened");
    const acted = act(page);
    await requests(1);
    snapshot(3, "changed since");
    sent[0]!.answer(2, "answered");
    await acted;
    void pause(page);
    await requests(2);
    expect(sent[1]!.status).toBe("changed since");
  });

  // The check for new phases and a choice under Start from don't wait for one another, so their answers can cross too.
  it("keeps a later answer's token when an earlier answer arrives after it", async () => {
    const { page, sent, snapshot, requests } = openPage();
    snapshot(1, "opened");
    const checked = checkForNewPhases(page, false);
    const chosen = chooseStartFrom(page, { newFromBase: true });
    await requests(2);
    sent[1]!.answer(3, "later"); await chosen;
    sent[0]!.answer(2, "earlier"); await checked;
    expect(page.controlToken).toBe("later");
  });

  it("sends a second press with the first one's answer, whatever snapshot came while the first was working", async () => {
    const { page, sent, snapshot, requests } = openPage();
    snapshot(1, "opened");
    void pause(page); void pause(page);
    await requests(1);
    snapshot(2, "working");
    sent[0]!.answer(3, "answered");
    await requests(2);
    expect(sent.map(one => one.status)).toEqual(["opened", "answered"]);
  });

  it("takes a snapshot's token however low its number, since a restarted Kiln counts from the start again", async () => {
    const { page, sent, snapshot, requests } = openPage();
    snapshot(40, "before the restart");
    snapshot(1, "after the restart");
    void pause(page); void pause(page);
    await requests(1);
    sent[0]!.answer(2, "answered");
    await requests(2);
    expect(sent.map(one => one.status)).toEqual(["after the restart", "answered"]);
  });

  it("does both for a phase's own token", async () => {
    const { page, sent, snapshot, requests } = openPage();
    snapshot(1, "run", { 2: "opened", 3: "phase 3" });
    void checkAgain(page); void checkAgain(page); void checkAgain(page);
    await requests(1);
    snapshot(2, "run", { 2: "working", 3: "phase 3" });
    sent[0]!.answer(3, "answered");
    await requests(2);
    snapshot(5, "run", { 2: "changed since", 3: "phase 3" });
    sent[1]!.answer(4, "answered again");
    await requests(3);
    expect(sent.map(one => one.status)).toEqual(["opened", "answered", "changed since"]);
    expect(page.phases).toEqual({ 2: "changed since", 3: "phase 3" });
  });
});
