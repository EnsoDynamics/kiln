import { afterEach, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { configureCursorOnly } from "../test-support/cursor-picker-fixture.js";
import { findExecutable } from "../platform/helper-process.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); });
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env)).each(["manual", "automatic"] as const)("resumes a Cursor-only phase on the exact conversation after a confirmed quota refusal (%s)", async mode => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  const scenario = join(root, "cursor-scenario.json");
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan.", ...(mode === "automatic" ? { resetInSeconds: 2 } : {}) }));
  const engine = await configureCursorOnly(h);
  engine.record.settings.resumeAfterUsageLimit = true;
  const start = await engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toMatchObject({ ok: true });
  await engine.settled();
  const first = engine.latestSession("1");
  expect(first?.runs[0]?.cursor, JSON.stringify({ stop: engine.record.phases["1"]?.stop?.kind, cursor: first?.runs[0]?.cursor?.failure, result: first?.runs[0]?.result })).toMatchObject({ settled: true, terminal: true });
  expect(first?.runs[0]?.limitRefusal).toMatchObject({ agentId: "cursor" });
  if (mode === "automatic") {
    await waitFor(() => engine.latestSession("1")?.runs.length === 2, 30000);
    await engine.settled();
    const latest = engine.latestSession("1")!;
    expect(latest.runs[1]).toMatchObject({ cause: "limit_resume", cursor: { settled: true }, limitRefusal: { agentId: "cursor" } });
    expect(engine.record.phases["1"]?.wait).toBeUndefined();
    expect(engine.record.phases["1"]?.stop).toBeDefined();
    const attempts = readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line));
    expect(attempts.map(turn => [turn.chat, turn.model])).toEqual([[first!.cursor!.chatId, attempts[0].model], [first!.cursor!.chatId, attempts[0].model]]);
    return;
  }
  expect(engine.record.phases["1"]?.wait).toBeUndefined();
  writeFileSync(scenario, JSON.stringify({ exitAfterInput: true }));
  const response = await engine.resume({ ...recoveryRequest(engine), note: "Use the earlier context." });
  expect(response, JSON.stringify(response)).toMatchObject({ ok: true });
  await engine.settled();
  const interrupted = engine.latestSession("1")!;
  expect(interrupted.cursor?.chatId).toBe(first!.cursor!.chatId);
  expect(interrupted.runs.at(-1)).toMatchObject({ exitCode: 1, cursor: { settled: true }, result: { text: expect.stringContaining("Cursor exited before reporting a terminal result") } });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Finish in this conversation." })).toMatchObject({ ok: true });
  await engine.settled();
  const turns = join(root, "cursor-turns.jsonl");
  expect(existsSync(turns)).toBe(true);
  const [initial, continued, completed, ...extra] = readFileSync(turns, "utf8").trimEnd().split("\n").map(line => JSON.parse(line));
  expect(extra).toEqual([]);
  expect(completed.chat).toBe(first!.cursor!.chatId);
  expect(completed.prompt).toContain("Finish in this conversation.");
  expect(initial.prompt).toContain(join(root, "claude-config/skills/implement-from-requirements/SKILL.md"));
  expect(continued).toMatchObject({ chat: first!.cursor!.chatId, resume: true, cwd: initial.cwd, model: initial.model });
  expect(continued.prompt).toContain("Use the earlier context.");
  expect(engine.latestSession("1")?.runs.at(-1)).toMatchObject({ exitCode: 0, control: { delivered: true } });
});

// A long launch prompt shows in Cursor's editor as one collapsed paste, and an Enter that
// arrives with the paste can be lost with it. Found by the packaged proof on CLI 2026.11.22-e9042b2.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("submits a launch prompt whose first Enter Cursor lost with the paste, exactly once", async () => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", launchSwallowEnter: 1 }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs[0]!;
  expect(run, JSON.stringify(run.cursor?.failure)).toMatchObject({ exitCode: 0, control: { submitted: true, delivered: true }, cursor: { settled: true } });
  const turns = readFileSync(join(h.sandbox.root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n");
  expect(turns).toHaveLength(1);
});

it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("stops at Needs you when Cursor never takes the launch prompt, instead of waiting", async () => {
  h = await createHarness({ sessions: [] });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", launchSwallowEnter: 9 }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs[0]!;
  expect(run.cursor).toMatchObject({ settled: true, promptUnsentAt: expect.any(String), failure: expect.stringMatching(/never sent it, so nothing reached the model/) });
  expect(run.cursor?.inputAttemptedAt).toBeUndefined();
  expect(engine.commands.blocked).toBe(false);
  expect(existsSync(join(h.sandbox.root, "cursor-turns.jsonl"))).toBe(false);
  expect(engine.record.phases["1"]?.stop, JSON.stringify(engine.record.phases["1"])).toBeDefined();
}, 60_000);

// Cursor saves a prompt with its whitespace normalized, so a note with a tab or a run of blank
// lines, or an embedded audit report ending in a newline, must not read as a different prompt.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("resumes with a note holding a tab and a run of blank lines, and accounts for the saved prompt", async () => {
  h = await createHarness({ sessions: [] });
  const scenario = join(h.sandbox.root, "cursor-scenario.json");
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Use\tthe earlier context.\n\n\n\nThen finish." })).toMatchObject({ ok: true });
  await engine.settled();
  const resumed = engine.latestSession("1")!.runs.at(-1)!;
  expect(resumed, resumed.cursor?.failure).toMatchObject({ exitCode: 0, control: { submitted: true }, cursor: { settled: true } });
  expect(resumed.cursor?.failure).toBeUndefined();
  const turns = readFileSync(join(h.sandbox.root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { prompt: string });
  expect(turns.at(-1)!.prompt).toContain("Use  the earlier context.\n\nThen finish.");
});

// Cursor saves the model's closing narration and its report as one final message.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("reads a Cursor preflight's report after the narration before it, and stops on its items", async () => {
  h = await createHarness({ sessions: [], preflight: true });
  writeFileSync(join(h.sandbox.root, "cursor-scenario.json"), JSON.stringify({ status: "success", finalText: "All checks are done. I changed nothing in the worktree.\n\nPreflight: 1 item needs you\n\n1. Run `gh auth login`.\n\n2 phases." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const activity = engine.record.preflight!.activities.at(-1)!;
  expect(activity.result).toMatchObject({ outcome: "items", headline: "Preflight: 1 item needs you", items: ["Run `gh auth login`."] });
  expect(engine.latestSession("1")).toBeUndefined();
});

// The native /usage panel the passive usage read finds, with this On-Demand row.
const usagePanel = (root: string, onDemand: string) => writeFileSync(join(root, "cursor-usage-panel.txt"), `Monthly plan and on-demand usage\nCursor Models 0% used\nOther Models 10% used\nOn-Demand ${onDemand}\n`);
const cursorTurns = (root: string) => existsSync(join(root, "cursor-turns.jsonl")) ? readFileSync(join(root, "cursor-turns.jsonl"), "utf8").trimEnd().split("\n").map(line => JSON.parse(line) as { chat: string; resume?: boolean; model: string }) : [];

// AC-SPEND-01 and AC-RUN-07: a controlled paid transition. The account crosses into payable
// on-demand charges between the reviewed reading and the launch; Kiln asks for nothing more.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("launches a Cursor subscription that has crossed into payable on-demand charges with no Kiln spending decision", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root;
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success" }));
  usagePanel(root, "Disabled");
  const engine = await configureCursorOnly(h);
  engine.modelChoicesChanged(); await engine.refreshBilling();
  const route = () => buildSnapshot(engine).agents.find(a => a.agentId === "cursor")!.spendingRoutes![0]!;
  await waitFor(() => !!route().billing.next?.spending, 20000);
  expect(route().billing.next!.spending!.charges).toEqual([expect.objectContaining({ required: "subscription", route: "Cursor personal included pools" })]);
  expect(route().meter).toMatchObject({ label: "Other Models", percent: 10 });
  usagePanel(root, "$12.00 / $50");
  engine.modelChoicesChanged(); await engine.refreshBilling();
  await waitFor(() => route().billing.next?.spending?.charges[0]?.exposure === "USD 50 per month", 20000);
  expect(route().billing).toMatchObject({ canLaunch: true, decisions: [], next: { canApprove: false, spending: { permitted: true, charges: [{ required: "subscription", exposure: "USD 50 per month" }] } } });
  const start = await engine.start({ refinementConfirmed: true });
  expect(start, JSON.stringify(start)).toEqual({ ok: true });
  await engine.settled();
  const run = engine.latestSession("1")!.runs[0]!;
  expect(run, JSON.stringify(run.cursor?.failure)).toMatchObject({ exitCode: 0, billing: { route: "subscription", approved: true } });
  expect(run.billing!.spending!.charges).toEqual([expect.objectContaining({ required: "subscription", exposure: "USD 50 per month" })]);
  expect(engine.record.billing?.spending?.decisions ?? []).toEqual([]);
  expect(engine.record.billing?.hold).toBeUndefined();
  expect(cursorTurns(root)).toHaveLength(1);
});

// AC-SPEND-04: a missing optional account reading never interrupts the saved conversation.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("resumes the same Cursor chat when every optional account reading fails", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root, scenario = join(root, "cursor-scenario.json");
  // A confirmed quota refusal leaves a saved conversation to resume.
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const chat = engine.latestSession("1")!.cursor!.chatId;
  h.env.KILN_CURSOR_FIXTURE_ACCOUNT_FAILS = "1";
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  const response = await engine.resume(recoveryRequest(engine));
  expect(response, JSON.stringify(response)).toMatchObject({ ok: true });
  await engine.settled();
  expect(engine.record.billing?.hold).toBeUndefined();
  const [first, resumed, ...extra] = cursorTurns(root);
  expect(extra).toEqual([]);
  expect(resumed).toMatchObject({ chat, resume: true, model: first!.model });
  expect(engine.latestSession("1")!.cursor!.chatId).toBe(chat);
  expect(engine.latestSession("1")!.runs.at(-1)).toMatchObject({ exitCode: 0, billing: { route: "subscription" } });
});

// AC-SPEND-04: an actual sign-out is honored, and the conversation is kept for when the person signs back in.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("holds a Cursor resume after sign-out, keeping the chat, and resumes it once signed in again", async () => {
  h = await createHarness({ sessions: [] });
  const root = h.sandbox.root, scenario = join(root, "cursor-scenario.json");
  // A confirmed quota refusal leaves a saved conversation to resume.
  writeFileSync(scenario, JSON.stringify({ status: "error", error: "Usage limit reached. Check your plan." }));
  const engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await engine.settled();
  const chat = engine.latestSession("1")!.cursor!.chatId;
  h.env.KILN_CURSOR_FIXTURE = "signed-out";
  writeFileSync(scenario, JSON.stringify({ status: "success" }));
  await engine.resume(recoveryRequest(engine));
  await engine.settled();
  expect(engine.record.billing?.hold).toMatchObject({ phaseKey: "1", action: "resume", reason: expect.stringContaining("Sign in to Cursor") });
  expect(cursorTurns(root)).toHaveLength(1);
  expect(engine.latestSession("1")!.cursor!.chatId).toBe(chat);
  h.env.KILN_CURSOR_FIXTURE = "personal";
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(cursorTurns(root).at(-1)).toMatchObject({ chat, resume: true });
});
