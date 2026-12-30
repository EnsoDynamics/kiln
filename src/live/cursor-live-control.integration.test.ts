// Kiln Cursor CLI and Ordered Fallbacks AC-RUN-03, AC-RUN-05 and AC-RUN-06: a message, Pause now,
// its cancellation and hand-back on a running Cursor phase, through the real controller, journal
// and HTTP surface. The terminal is the controlled native stand-in in a real tmux pane, whose tools
// pass through the attempt plugin's real hook; scripts/proof-run/cursor-live-control-proof.mjs
// proves the same adapter against the installed CLI.
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { Receipt } from "../control/commands.js";
import type { Engine } from "../engine/engine.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { cacheSnapshot } from "../control/projection.js";
import { findExecutable } from "../platform/helper-process.js";
import type { LocalServer } from "../server/local-server.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { git } from "../test-support/git-repositories.js";
import { cursorInstruction } from "../session/cursor-transcript.js";
import { cursorKey, parseCursorSpec } from "../models/cursor-choice.js";
import { configureCursorOnly } from "../test-support/cursor-picker-fixture.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { readGate } from "./gate.js";
import type { LiveTarget } from "./target.js";
import { soleHold } from "../test-support/holds.js";

const supported = process.platform === "darwin" && !!findExecutable("tmux", process.env);
let h: Harness | undefined; let engine: Engine; let server: LocalServer | undefined; let origin: string; let root: string; let release: string;
let other: ChildProcess | undefined; let unlock: (() => void) | undefined;
afterEach(async () => { other?.kill("SIGKILL"); other = undefined; unlock?.(); unlock = undefined; await server?.close(); server = undefined; await h?.cleanup(); h = undefined; });
/** The qualified parent configuration. Kiln launches and resumes exactly this. */
const SPEC = "composer-2.5[fast=false]";

/** A scripted tool call, or a delegate whose own tools run under its own conversation. */
interface Tool { command?: string; waitFor?: string; repeatPre?: true; briefPrompt?: number; runFor?: number; confirm?: true | string; menuFile?: string; confirmDelay?: number; unended?: true; landsPhase?: true; task?: { command: string; waitFor?: string; model?: string }[]; stray?: true }
const scenario = (live: object) => writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", live }));
/** A Cursor phase running its first command, held until `release` exists, with the live target open. */
async function setup(live: (release: string) => { tools: Tool[]; [key: string]: unknown }): Promise<LiveTarget> {
  h = await createHarness({ sessions: [] });
  root = h.sandbox.root; release = join(root, "release-first");
  scenario(live(release));
  engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  // Before its conversation is open there is nothing to pause yet, and Kiln says that, not that Cursor can't be paused (Kiln Follow Your Run UI AC-PAUSE-01).
  await waitFor(() => engine.sessionOpening);
  // Read as after a phase that follows another, with no command of Kiln's still under way.
  const { controls } = (engine as unknown as { controlsNow(...busy: false[]): { controls: { name: string; available: boolean; reason: string | null }[] } }).controlsNow(false, false, false);
  expect(controls.find(control => control.name === "take-over")).toMatchObject({ available: false, reason: "Its session is still opening. Try again in a few seconds." });
  await waitFor(() => engine.liveView()?.input?.available === true && tools().length === 0 && Object.keys(gate().operations).length === 1);
  // The controller the browser, the bot route and the `kiln` commands all reach.
  const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Returns", token: engine.record.token });
  server = hosted.server; unlock = hosted.release;
  origin = `http://127.0.0.1:${hosted.port}`;
  return engine.liveTarget()!;
}
async function post(path: string, body: unknown) {
  const response = await fetch(`${origin}/api/${path}`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": engine.record.token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as { receipt?: Receipt; outcome?: string; code?: string; reason?: string } };
}
/** A `kiln` command from a terminal, as a person or a bot runs it. */
async function kiln(args: string[], input?: string): Promise<{ code: number | null; body: Record<string, unknown> }> {
  const [command, ...rest] = args;
  const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), command!, join(h!.repository, engine.record.prdDirectory!), ...rest, "--json"], { cwd: root, env: h!.env, stdio: ["pipe", "pipe", "pipe"] });
  let output = ""; child.stdout.on("data", chunk => { output += String(chunk); }); child.stdin.on("error", () => {}); child.stdin.end(input);
  const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
  return { code, body: JSON.parse(output) as Record<string, unknown> };
}
const lines = <T>(name: string): T[] => existsSync(join(root, name)) ? readFileSync(join(root, name), "utf8").trim().split("\n").map(line => JSON.parse(line) as T) : [];
const tools = () => lines<{ generation: string; command: string; outcome: string; notice?: string }>("cursor-tools.jsonl");
const turns = () => lines<{ chat: string; model: string; prompt: string; resume: boolean; instruction?: true }>("cursor-turns.jsonl");
const receipt = (id: string) => engine.commands.lookup(id).operation as Receipt;
const run = () => engine.latestSession("1")!.runs.at(-1)!;
const gate = () => readGate(run().live!.gateDirectory);
const userRows = () => readFileSync(engine.latestSession("1")!.cursor!.transcript!, "utf8").trim().split("\n").map(line => JSON.parse(line) as { role?: string; message?: { content: { text: string }[] } }).filter(row => row.role === "user").map(row => row.message!.content[0]!.text);
const twoTools = (first: string) => ({ tools: [{ command: "first", waitFor: first }, { command: "second" }], afterInstruction: [{ command: "after" }] });

it.skipIf(!supported)("delivers one literal instruction to the running attempt: the command it runs finishes, the older turn starts nothing more, and a retry is the same receipt", async () => {
  const target = await setup(twoTools);
  expect(engine.liveView()).toMatchObject({ agent: "Grok Build", available: true, input: { available: true, reason: "Grok Build reads this at its next opportunity. The current tool may finish first." } });
  expect(target.providerSessionId).toBe(engine.latestSession("1")!.cursor!.chatId);
  // The terminal and bot commands read the same controls: both actions are offered on this exact target.
  for (const name of ["message", "take-over", "request-pause"] as const) expect(engine.controlView().controls.find(control => control.name === name)).toMatchObject({ available: true });
  const text = "  /usage @src/a.ts “quoted” 'single'\n$(do-not-run) \\ back\tslash  ";
  expect((await post("live/message", { instructionId: "m1", target, text })).status).toBe(202);
  await engine.commands.settled();
  expect(receipt("m1")).toMatchObject({ message: { delivery: "submitted", agent: "Grok Build" }, effects: { message: "submitted" } });
  // A repeat of the same ID answers from its receipt, and a different text under it is refused. Neither writes.
  expect((await post("live/message", { instructionId: "m1", target, text })).body.receipt?.id).toBe(receipt("m1").id);
  expect((await post("live/message", { instructionId: "m1", target, text: "different" })).status).toBe(409);
  // One instruction is in the provider at a time, so a later stop can't confirm an earlier message.
  expect(engine.liveView()?.input).toMatchObject({ available: false, pending: 1, reason: "Grok Build is still taking in your last message. Send the next one once it shows as received." });
  const second = await post("live/message", { instructionId: "m2", target, text: "second" });
  expect(second.status).toBe(409);
  // While its command is held, the write has settled and the receipt is still only submitted.
  expect(receipt("m1").message?.delivery).toBe("submitted");
  expect(tools()).toEqual([]);
  writeFileSync(release, "go");
  await engine.settled();
  const uuid = receipt("m1").message!.uuid;
  expect(receipt("m1")).toMatchObject({ state: "completed", message: { delivery: "received", receivedAt: expect.any(String), resultAt: expect.any(String) }, effects: { message: "received", session: "not_started", plan: "not_advanced" } });
  expect(engine.commands.lookup("m1")).toMatchObject({ message_receipt: "Received by Grok Build" });
  // The shell record: the admitted command ran, the older turn's next one never did, and the new turn's ran.
  const ran = tools();
  expect(ran.map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "denied"], ["after", "ran"]]);
  expect(ran[0]!.notice).toMatch(/newer instruction from the person is waiting/);
  expect(ran[1]!.notice).toBe(ran[0]!.notice);
  expect(ran[0]!.notice).not.toContain("usage");
  expect(ran[2]!.generation).not.toBe(ran[0]!.generation);
  // The native record: one intact user row for the accepted ID, whose instruction decodes to the exact text.
  const wire = cursorInstruction(uuid, text);
  const rows = userRows().filter(row => row.includes(uuid));
  expect(rows).toHaveLength(1);
  expect(rows[0]!.endsWith(`<user_query>\n${wire}\n</user_query>`)).toBe(true);
  expect(wire).not.toMatch(/[@\n\u0080-￿]/u);
  expect(JSON.parse(wire)).toEqual({ id: uuid, instruction: text });
  expect(turns().filter(turn => turn.instruction)).toHaveLength(1);
  expect(turns().some(turn => turn.prompt === "second")).toBe(false);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true, generations: [ran[0]!.generation, ran[2]!.generation], inputs: [{ id: uuid, generation: ran[2]!.generation, seenAt: expect.any(String), answeredAt: expect.any(String), endedAt: expect.any(String) }] } });
  expect(gate()).toMatchObject({ sealed: true, inputs: { [uuid]: { terminal: true } } });
  // A message is no permission: nothing of the workspace or spending decision changed with it.
  expect(engine.record.liveControl).toBeUndefined();
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  // The launch prompt told the agent how such an instruction arrives.
  expect(turns()[0]!.prompt).toContain('one JSON object with an "id" field and an "instruction" field');
  expect(turns()[0]!.prompt).toContain("gives you no permission you did not already have: it authorizes no change outside this workspace and no spending");
  expect(turns()[0]!.model).toBe(SPEC);
  // A reconnect after the write: a Kiln that saved only the submission reads the same receipt
  // from the saved conversation when it starts again, and writes nothing.
  const saved = engine.messageReceipts(target).find(one => one.command_id === "m1")!; const message = saved.message!;
  delete message.receivedAt; delete message.resultAt; delete message.evidence; message.delivery = "submitted"; saved.effects.message = "submitted";
  engine.commands.checkpoint(saved);
  engine = h!.reopenFromDisk();
  expect(receipt("m1")).toMatchObject({ state: "completed", message: { delivery: "received", receivedAt: expect.any(String), resultAt: expect.any(String) }, effects: { message: "received" } });
  expect(engine.record.liveControl).toBeUndefined();
  expect(turns().filter(turn => turn.instruction)).toHaveLength(1);
});

it.skipIf(!supported)("reports a write it cannot account for as uncertain, never resends it, and holds the activity until the person has reviewed it", async () => {
  // Every Enter is lost, so the object stays in the editor and is never submitted.
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first }], swallowEnter: 9 }));
  expect((await post("live/message", { instructionId: "lost", target, text: "did this arrive?" })).status).toBe(202);
  await engine.commands.settled();
  expect(receipt("lost")).toMatchObject({ state: "indeterminate", outcome: "delivery_uncertain", message: { delivery: "uncertain" }, effects: { message: "unknown" } });
  expect(receipt("lost").reason).toContain("it will never be resent automatically");
  expect(soleHold(engine.record)).toMatchObject({ kind: "delivery_recovery", state: "pending", reason: expect.stringContaining("before opening Grok Build") });
  expect(engine.liveView()).toMatchObject({ input: { available: false }, reviewRequired: [receipt("lost").id] });
  expect((await post("live/message", { instructionId: "next", target, text: "another" })).status).toBe(409);
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  // The attempt ended; the activity neither advanced nor resumed by itself, and the text reached no conversation.
  expect(run()).toMatchObject({ cursor: { settled: true, inputs: [{ outcome: "uncertain" }] } });
  expect(turns()).toHaveLength(1);
  expect(userRows()).toHaveLength(1);
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(receipt("lost").message?.delivery).toBe("uncertain");
  // Resume waits for the review of that exact message, then continues the same conversation without it.
  scenario({ tools: [] });
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: false, code: "message_review_required" });
  await engine.settled();
  expect(turns()).toHaveLength(1);
  expect(soleHold(engine.record)).toMatchObject({ kind: "delivery_recovery" });
  expect(engine.latestSession("1")!.runs).toHaveLength(1);
  expect(engine.reviewMessages(target, [receipt("lost").id])).toMatchObject({ ok: true });
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(turns()).toHaveLength(2);
  expect(turns()[1]).toMatchObject({ chat: target.providerSessionId, resume: true });
  expect(turns()[1]!.prompt).not.toContain("did this arrive?");
  expect(engine.record.liveControl).toBeUndefined();
}, 90_000);

it.skipIf(!supported)("continues after a subscription switch, and gives a message no spending permission on a separately billed route", async () => {
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first }] }));
  try {
    // A newly detected separate API route needs its own warning and choice first: nothing is sent and the conversation is kept.
    h!.env.CURSOR_API_KEY = "offline-api-route";
    await post("live/message", { instructionId: "metered", target, text: "Do more work" });
    await engine.commands.settled();
    expect(receipt("metered")).toMatchObject({ outcome: "spending_required", message: { delivery: "not_sent" } });
    expect(receipt("metered").message!.writeStartedAt).toBeUndefined();
    expect(engine.liveTarget()).toEqual(target);
    delete h!.env.CURSOR_API_KEY;
    // Another person's subscription signed in since launch interrupts nothing (AC-SPEND-04).
    h!.env.KILN_CURSOR_FIXTURE_USER = "someone-else";
    expect((await post("live/message", { instructionId: "switched", target, text: "Carry on" })).status).toBe(202);
    await engine.commands.settled();
    expect(receipt("switched").message?.delivery).toBe("submitted");
  } finally { writeFileSync(release, "go"); await engine.settled(); }
  expect(receipt("switched").message?.delivery).toBe("received");
  expect(turns().filter(turn => turn.instruction).map(turn => JSON.parse(turn.prompt).instruction)).toEqual(["Carry on"]);
  // The check before that message read the account now signed in, which differs from the launch's.
  expect(run().billing?.email).toBe("cursor@example.test");
  expect(engine.billing.forTarget(engine.billingTarget("cursor", engine.latestSession("1")!.cursor!.launchSpec)).next?.email).toBe("someone-else@example.test");
});

it.skipIf(!supported)("takes a second instruction once the first is received, binds each generation to its own instruction and holds only the superseded one", async () => {
  const second = (name: string) => join(h!.sandbox.root, name);
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first }, { command: "second" }], afterInstruction: [{ command: "after", waitFor: join(first, "..", "release-after") }, { command: "after-2" }] }));
  expect((await post("live/message", { instructionId: "one", target, text: "first instruction" })).status).toBe(202);
  await engine.commands.settled();
  writeFileSync(release, "go");
  // The first instruction's generation is at work in its own command; its prompt hook named it.
  await waitFor(() => receipt("one").message?.delivery === "received" && tools().some(tool => tool.command === "second") && engine.liveView()?.input?.available === true);
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "denied"]]);
  expect((await post("live/message", { instructionId: "two", target, text: "second instruction" })).status).toBe(202);
  await engine.commands.settled();
  expect(receipt("two").message?.delivery).toBe("submitted");
  writeFileSync(second("release-after"), "go");
  await engine.settled();
  // The first instruction's command finished and its next was refused; the second instruction's generation ran both of its own.
  const ran = tools();
  expect(ran.map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "denied"], ["after", "ran"], ["after-2", "denied"], ["after", "ran"], ["after-2", "ran"]]);
  expect(new Set(ran.map(tool => tool.generation)).size).toBe(3);
  expect(receipt("one").message?.delivery).toBe("received");
  expect(receipt("two").message).toMatchObject({ delivery: "received", resultAt: expect.any(String) });
  expect(turns().filter(turn => turn.instruction).map(turn => JSON.parse(turn.prompt).instruction)).toEqual(["first instruction", "second instruction"]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true, generations: [ran[0]!.generation, ran[2]!.generation, ran[4]!.generation], inputs: [{ generation: ran[2]!.generation }, { generation: ran[4]!.generation }] } });
});

it.skipIf(!supported)("keeps a Pause now hold over a Kiln stop and restart, and releases nothing while a command it could not account for is open", async () => {
  const target = await setup(twoTools);
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  await server!.close(); server = undefined;
  // Kiln is stopped while the command still runs: the terminal closes with that command unaccounted for.
  await engine.stop("sigint");
  engine = h!.reopenFromDisk(); await engine.prepare();
  expect((await engine.decide()).kind).toBe("needs_you");
  await engine.reconcileTakeover();
  expect(soleHold(engine.record)).toMatchObject({ state: "pending", target, operationId: expect.any(String) });
  // The page names the operation Kiln is waiting on.
  expect(soleHold(engine.record)!.reason).toMatch(/^Waiting for completed-operation evidence: Shell /);
  expect(run().cursor!.failure).toMatch(/unaccounted tool or delegate operations/);
  expect(run()).toMatchObject({ cursor: { outstanding: expect.any(Object) } });
  expect(run().cursor!.settled).toBeUndefined();
  expect(readGate(run().live!.gateDirectory)).toMatchObject({ sealed: true, stop: { by: "seal" } });
  // Nothing resumed by itself, and Resume starts nothing while the hold is unreleased.
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: false, code: "recovery_unavailable" });
  await engine.settled();
  expect(turns()).toHaveLength(1);
  expect(engine.record.liveControl).toBeDefined();
});

it.skipIf(!supported)("confirms through Grok Build's prompt hook, and presses Enter once more only while the object is still in the editor", async () => {
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first }], swallowEnter: 1 }));
  // The longest instruction: 4,000 units that the transport carries as some 24,000 characters.
  const longest = "é".repeat(3990) + " /usage";
  expect((await post("live/message", { instructionId: "hooked", target, text: longest })).status).toBe(202);
  await engine.commands.settled();
  expect(receipt("hooked").message?.delivery).toBe("submitted");
  writeFileSync(release, "go");
  await engine.settled();
  expect(receipt("hooked").message).toMatchObject({ delivery: "received" });
  expect(turns().filter(turn => turn.instruction)).toHaveLength(1);
  expect(userRows().filter(row => row.includes(receipt("hooked").message!.uuid))).toHaveLength(1);
  expect(turns().filter(turn => turn.instruction).map(turn => JSON.parse(turn.prompt).instruction)).toEqual([longest]);
  // The prompt hook named the instruction's generation as it was written, ahead of any tool.
  const [input] = run().cursor!.inputs!;
  expect(run().cursor!.generations).toHaveLength(2);
  expect(run().cursor!.generations![1]).toBe(input!.generation);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
});

it.skipIf(!supported)("refuses a message before any write when the prompt editor is not ready, and fails the receipt", async () => {
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first }] }));
  scenario({ tools: [{ command: "first", waitFor: release }], editor: "typed" });
  await new Promise(resolve => setTimeout(resolve, 600));
  const refused = await post("live/message", { instructionId: "stale-focus", target, text: "never typed" });
  await engine.commands.settled();
  expect(receipt("stale-focus")).toMatchObject({ state: "failed", outcome: "input_unavailable", message: { delivery: "not_sent" }, effects: { message: "not_sent" } });
  expect(receipt("stale-focus").message!.writeStartedAt).toBeUndefined();
  expect(refused.body.receipt?.reason ?? receipt("stale-focus").reason).toMatch(/Grok Build’s prompt was not ready for a message\. Nothing was sent\./);
  expect(engine.record.liveControl).toBeUndefined();
  scenario({ tools: [{ command: "first", waitFor: release }] });
  writeFileSync(release, "go");
  await engine.settled();
  expect(turns()).toHaveLength(1);
  expect(userRows()).toHaveLength(1);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true, inputs: [{ outcome: "not_sent" }] } });
});

it.skipIf(!supported)("Pause now holds during a command and its cancellation lets the attempt carry on", async () => {
  const target = await setup(twoTools);
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  expect(engine.liveView()?.pauseNow).toMatchObject({ phase: "pausing", agent: "Grok Build", stopped: false, running: [{ tool: "Shell", input: "first" }], cancel: { available: true } });
  // Admission to queued inputs closed with the press.
  expect((await post("live/message", { instructionId: "held", target, text: "not now" })).status).toBe(409);
  expect(gate().stop).toBeUndefined();
  expect((await post("live/cancel-take-over", { instructionId: "cancel", target, takeoverInstructionId: "pause" })).body).toMatchObject({ ok: true, outcome: "takeover_withdrawn" });
  expect(engine.record.liveControl).toBeUndefined();
  // Pause after the activity and its cancellation are the engine's own, whichever agent runs.
  expect(engine.pause()).toMatchObject({ ok: true });
  expect(engine.record.pause.requestedAt).toBeDefined();
  expect(engine.cancelPause()).toMatchObject({ ok: true });
  expect(engine.record.pause.requestedAt).toBeUndefined();
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "ran"]]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
  expect(turns().filter(turn => turn.instruction)).toHaveLength(0);
});

it.skipIf(!supported)("Pause now finishes the command, starts nothing more, releases the conversation, waits for a visible Grok Build terminal, and hands back on the saved model", async () => {
  const target = await setup(twoTools);
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  expect(soleHold(engine.record)).toMatchObject({ state: "pending" });
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  // The admitted command finished and the next was refused with the checkpoint text, never run.
  const ran = tools();
  expect(ran.map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "denied"]]);
  expect(ran[1]!.notice).toMatch(/^Kiln paused this activity\./);
  const paused = run();
  expect(readGate(paused.live!.gateDirectory)).toMatchObject({ sealed: true, stop: { by: "deny", operationId: receipt("pause").id } });
  expect(paused.cursor).toMatchObject({ settled: true, outstanding: {} });
  expect(engine.liveView()?.pauseNow).toMatchObject({ phase: "paused", agent: "Grok Build", stopped: true, running: [], lastCommand: { tool: "Shell", input: "first" }, lastSaid: "That step was held, so I am stopping here." });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  const chat = engine.latestSession("1")!.cursor!.chatId!;
  // Taking the terminal over: the paused page's command opens this conversation on the saved configuration.
  const stopped = buildSnapshot(engine).needsYou!;
  expect(stopped.resumeCommand).toContain(`--resume ${chat}`);
  // The saved choice keeps the order it was saved in; it names exactly the parameters Kiln launches with.
  const saved = engine.latestSession("1")!.cursor!.launchSpec;
  expect(stopped.resumeCommand).toContain(`--model '${saved}'`);
  expect(cursorKey(parseCursorSpec(saved)!)).toBe(cursorKey(parseCursorSpec(SPEC)!));
  // Verify runs the existing checks and advances nothing while they fail; the hold stays.
  expect(await engine.checkAgain({ ...recoveryRequest(engine, "verify") })).toMatchObject({ ok: true, outcome: "still_stopped" });
  expect(soleHold(engine.record)!.state).toBe("released");
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  // A terminal Kiln can see on this conversation holds Resume, an idle one included.
  const elsewhere = join(root, "elsewhere"); mkdirSync(elsewhere);
  writeFileSync(join(elsewhere, "agent"), "setInterval(() => {}, 1 << 30);\n");
  other = spawn(process.execPath, [join(elsewhere, "agent"), "--resume", chat], { stdio: "ignore" });
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.obstacle?.code === "terminal_in_use"; });
  expect(soleHold(engine.record)).toMatchObject({ state: "pending", obstacle: { reason: "Exit Grok Build, then press Resume. Another terminal has this conversation open." } });
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Too early." })).toMatchObject({ ok: false, code: "recovery_unavailable" });
  await engine.settled();
  expect(turns()).toHaveLength(1);
  expect(engine.record.liveControl).toBeDefined();
  // Once it has exited, an explicit Resume continues the same conversation on the saved configuration,
  // on whichever subscription the CLI is now signed in to.
  h!.env.KILN_CURSOR_FIXTURE_USER = "someone-else";
  other.kill("SIGKILL");
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  scenario({ tools: [] });
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Carry on from the hold." })).toMatchObject({ ok: true });
  await engine.settled();
  const [launched, resumed, ...more] = turns();
  expect(more).toEqual([]);
  expect(resumed).toMatchObject({ chat, resume: true, model: SPEC });
  expect(launched!.model).toBe(SPEC);
  // The resumed attempt ran on the subscription signed in at hand-back, with no fresh decision asked of anyone.
  expect(run().billing?.email).toBe("someone-else@example.test");
  expect(engine.record.billing?.hold).toBeUndefined();
  // The paused attempt's target is no longer a live one: a message to it writes nothing.
  expect((await post("live/message", { instructionId: "stale", target, text: "to the old attempt" })).status).toBe(409);
  expect(turns()).toHaveLength(2);
  expect(launched!.chat).toBe(chat);
  expect(resumed!.prompt).toContain("Carry on from the hold.");
  expect(engine.record.liveControl).toBeUndefined();
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
  expect(engine.latestSession("1")!.runs).toHaveLength(2);
});

it.skipIf(!supported)("Verify under a Pause now hold advances only once the existing checks pass, and starts no session", async () => {
  const target = await setup(twoTools);
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  expect(await engine.checkAgain(recoveryRequest(engine, "advance"))).toMatchObject({ ok: true, outcome: "still_stopped" });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  // The person finishes the phase in their own terminal, then exits it.
  const path = join(engine.worktreePath, "docs/prds/customer-returns/phase-1-return-intake.md");
  writeFileSync(path, readFileSync(path, "utf8").replace("\n", "\n\n**Closed:** 2026-11-30\n"));
  git(h!.sandbox, engine.worktreePath, "add", "docs/prds/customer-returns/phase-1-return-intake.md");
  git(h!.sandbox, engine.worktreePath, "commit", "-qm", "test: finish the paused phase");
  git(h!.sandbox, engine.worktreePath, "push", "-qu", "origin", engine.record.settings.featureBranch);
  // A terminal Kiln can see on the conversation holds Verify as it holds Resume.
  const elsewhere = join(root, "elsewhere"); mkdirSync(elsewhere);
  writeFileSync(join(elsewhere, "agent"), "setInterval(() => {}, 1 << 30);\n");
  other = spawn(process.execPath, [join(elsewhere, "agent"), "--resume", target.providerSessionId], { stdio: "ignore" });
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.obstacle?.code === "terminal_in_use"; });
  expect(await engine.checkAgain(recoveryRequest(engine, "advance"))).toMatchObject({ ok: false, reason: expect.stringContaining("Exit Grok Build, then press Resume.") });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  other.kill("SIGKILL");
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  expect(await engine.checkAgain(recoveryRequest(engine, "advance"))).toMatchObject({ ok: true, outcome: "advanced" });
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
  expect(engine.record.liveControl).toBeUndefined();
  expect(turns()).toHaveLength(1);
});

it.skipIf(!supported)("holds advancement under Pause now even when the admitted command lands the phase, until Verify", async () => {
  // The command admitted before the press closes and pushes the phase; the turn's next step is refused.
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first, landsPhase: true }, { command: "second" }] }));
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "denied"]]);
  // The completion evidence is on the feature branch, yet the hold keeps the phase open and starts nothing next.
  expect(readFileSync(join(engine.worktreePath, "docs/prds/customer-returns/phase-1-return-intake.md"), "utf8")).toContain("**Closed:** 2026-11-30");
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(engine.latestSession("2")).toBeUndefined();
  expect(turns()).toHaveLength(1);
  expect(soleHold(engine.record)!.state).toBe("released");
  // Verify runs the existing checks on what landed and advances, still starting no session.
  expect(await engine.checkAgain(recoveryRequest(engine, "advance"))).toMatchObject({ ok: true, outcome: "advanced" });
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
  expect(engine.record.liveControl).toBeUndefined();
  expect(turns()).toHaveLength(1);
});

it.skipIf(!supported)("turns a written message Grok Build never took in into an uncertain receipt when the attempt ends, and holds the activity", async () => {
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first }], dropFollowUp: true }));
  expect((await post("live/message", { instructionId: "unread", target, text: "never consumed" })).status).toBe(202);
  await engine.commands.settled();
  expect(receipt("unread").message?.delivery).toBe("submitted");
  writeFileSync(release, "go");
  // Kiln gives Cursor's queue its time, then ends the attempt with the write unaccounted for.
  await engine.settled();
  expect(receipt("unread")).toMatchObject({ state: "indeterminate", outcome: "delivery_uncertain", message: { delivery: "uncertain" } });
  expect(receipt("unread").message!.receivedAt).toBeUndefined();
  expect(soleHold(engine.record)).toMatchObject({ kind: "delivery_recovery" });
  expect(engine.liveView()?.reviewRequired).toEqual([receipt("unread").id]);
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(turns()).toHaveLength(1);
  expect(userRows()).toHaveLength(1);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true, inputs: [{ writtenAt: expect.any(String) }] } });
  expect(run().cursor!.inputs![0]!.seenAt).toBeUndefined();
}, 90_000);

it.skipIf(!supported)("says Grok Build opened no conversation when hand-back asks for a model the account no longer offers, and keeps the conversation", async () => {
  const target = await setup(twoTools);
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ refuseModel: true }));
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  const refused = run();
  expect(refused.result).toBeUndefined();
  expect(refused.launchError).toBe(`Grok Build did not open the conversation, and shows the model as ${SPEC} · always-approve. The account may no longer offer the saved model: press Refresh in the Accounts card and review the selection.`);
  expect(refused.exitCode).toBe(1);
  expect(turns()).toHaveLength(1);
  expect(engine.latestSession("1")!.cursor).toMatchObject({ chatId: target.providerSessionId });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(JSON.stringify(buildSnapshot(engine).needsYou)).toContain("Grok Build did not open the conversation");
}, 90_000);

it.skipIf(!supported)("takes a message, reports its receipt and shows the pause from the kiln commands a terminal or bot runs", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }] }));
  const status = await kiln(["status"]);
  expect(status.body.live_control).toMatchObject({ agent: "Grok Build", available: true, input: { available: true } });
  const file = join(root, "message with spaces.txt"); writeFileSync(file, "  /usage from the terminal  ");
  const sent = await kiln(["message", "--command-id", "from-terminal", "--only-if-status-matches", String(status.body.status_token), "--message-file", file]);
  expect(sent.code, JSON.stringify(sent.body)).toBe(0);
  await engine.commands.settled();
  const pending = await kiln(["status"]);
  expect((pending.body.live_control as { messages: { receipt: string }[] }).messages.map(message => message.receipt)).toEqual(["Sent to session — not confirmed read"]);
  expect((await kiln(["command-status", "--command-id", "from-terminal"])).body).toMatchObject({ message_receipt: "Sent to session — not confirmed read" });
  writeFileSync(release, "go");
  await engine.settled();
  expect((await kiln(["command-status", "--command-id", "from-terminal"])).body).toMatchObject({ message_receipt: "Received by Grok Build", operation: { state: "completed" } });
  expect(turns().filter(turn => turn.instruction).map(turn => JSON.parse(turn.prompt).instruction)).toEqual(["  /usage from the terminal  "]);
});


it.skipIf(!supported)("withholds every control on a running Grok Build phase once its controller is disconnected, and says to reconnect", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }] }));
  expect((await kiln(["status"])).body.live_control).toMatchObject({ agent: "Grok Build", available: true, input: { available: true } });
  // The controller's last saved view, then the controller goes away while Cursor's command is still held.
  cacheSnapshot(engine, buildSnapshot(engine));
  await server!.close(); server = undefined; unlock!(); unlock = undefined;
  const offline = await kiln(["status"]);
  expect(offline.body.status_token).toBeNull();
  expect(offline.body.live_control).toMatchObject({ agent: "Grok Build", state: "stale", available: false, reason: "Controller disconnected; reconnect before acting.", input: { available: false, reason: "Controller disconnected; reconnect before sending." } });
  for (const name of ["message", "take-over", "request-pause"]) expect((offline.body.controls as { name: string }[]).find(control => control.name === name)).toMatchObject({ available: false, reason: expect.stringContaining("disconnected"), invocation: null });
  // Nothing reached Cursor while it was unreachable.
  expect(turns().filter(turn => turn.instruction)).toHaveLength(0);
  writeFileSync(release, "go"); await engine.settled();
});

it.skipIf(!supported)("admits a delegate's own tools, which Grok Build reports under the delegate's conversation, and settles the attempt", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { task: [{ command: "child-read" }, { command: "child-check" }] }, { command: "after" }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["child-read", "ran"], ["child-check", "ran"], ["Task", "ran"], ["after", "ran"]]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true, outstanding: {}, delegates: 1 } });
  expect(run().cursor!.failure).toBeUndefined();
});

// AC-MODEL-02: Cursor chooses its delegates' models, so a delegate on another model still runs in a resumed conversation.
it.skipIf(!supported)("runs a resumed conversation's delegate that reports a different model from the saved choice", async () => {
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first }] }));
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  scenario({ tools: [{ task: [{ command: "child-read", model: "composer-2.5" }] }] });
  expect(await engine.resume(recoveryRequest(engine))).toMatchObject({ ok: true });
  await engine.settled();
  expect(turns().map(turn => [turn.resume, turn.model])).toEqual([[false, SPEC], [true, SPEC]]);
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["child-read", "ran"], ["Task", "ran"]]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true, outstanding: {} } });
  expect(run().cursor!.failure).toBeUndefined();
});

it.skipIf(!supported)("refuses a delegate Grok Build would start after Pause now, so none of its tools run", async () => {
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first }, { task: [{ command: "child-read" }] }] }));
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  expect(tools().filter(tool => tool.command !== "first").every(tool => tool.outcome !== "ran")).toBe(true);
  expect(run().cursor).toMatchObject({ settled: true, outstanding: {} });
});

it.skipIf(!supported)("fails the attempt at settlement when a delegate's conversation was never saved with the chat", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { task: [{ command: "child-read" }] }], delegateUnsaved: true }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["child-read", "ran"], ["Task", "ran"]]);
  expect(run().cursor).toMatchObject({ failure: expect.stringMatching(/delegate's conversation was not saved with this chat/) });
  expect(run().cursor!.settled).toBeUndefined();
});

it.skipIf(!supported)("refuses a running delegate's next tool under Pause now", async () => {
  // The parent's Task is admitted and its child waits before its first tool.
  const target = await setup(first => ({ tools: [{ task: [{ command: "child-read", waitFor: first }] }] }));
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["child-read", "denied"], ["Task", "ran"]]);
  expect(tools()[0]!.notice).toMatch(/^Kiln paused this activity\./);
});

it.skipIf(!supported)("refuses a running delegate's next tool once a newer instruction supersedes the generation that started it", async () => {
  const target = await setup(first => ({ tools: [{ task: [{ command: "child-read", waitFor: first }] }] }));
  expect((await post("live/message", { instructionId: "newer", target, text: "Stop that review." })).status).toBe(202);
  await engine.commands.settled();
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().slice(0, 2).map(tool => [tool.command, tool.outcome])).toEqual([["child-read", "denied"], ["Task", "ran"]]);
  expect(tools()[0]!.notice).toMatch(/newer instruction from the person is waiting/);
});

it.skipIf(!supported)("still fails the attempt on a tool event from another conversation when no Task is open", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { stray: true }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(run().cursor!.failure).toMatch(/did not match its saved conversation/);
});

it.skipIf(!supported)("takes Grok Build asking again for a call it already admitted as the same operation", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first, repeatPre: true }, { command: "second" }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "ran"]]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true, outstanding: {} } });
  expect(run().cursor!.failure).toBeUndefined();
});

it.skipIf(!supported)("refuses a call Grok Build asks for again after Pause now, and accounts for it as never run", async () => {
  const target = await setup(first => ({ tools: [{ command: "first", waitFor: first, repeatPre: true }, { command: "second" }] }));
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "denied"], ["second", "denied"]]);
  expect(run().cursor).toMatchObject({ settled: true, outstanding: {} });
});

it.skipIf(!supported)("confirms Grok Build's delete of a file inside the assigned worktree, as Claude Code and Codex delete there unasked", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { confirm: "docs/scratch.json" }, { command: "after" }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["Delete", "deleted"], ["after", "ran"]]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true, outstanding: {} } });
});

it.skipIf(!supported)("stops instead of waiting when Grok Build asks a person to confirm deleting a file outside the assigned worktree", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { confirm: "/private/var/kiln-outside-every-root.txt" }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(run().cursor!.failure).toMatch(/^Grok Build is waiting for tool permission/);
  expect(engine.record.phases["1"]?.stop).toBeDefined();
  // Every Cursor session is told to delete with the shell.
  expect(turns()[0]!.prompt).toContain("remove files with a shell command such as `rm` or `git rm` instead");
});

it.skipIf(!supported)("releases a Pause now that cuts off a delegate mid-turn, and hands back on the same chat", async () => {
  // The delegate's first tool runs and its second waits; refused under Pause now, it returns with no end row.
  h = await createHarness({ sessions: [] });
  root = h.sandbox.root; release = join(root, "release-first");
  scenario({ tools: [{ task: [{ command: "child-read" }, { command: "child-next", waitFor: release }], unended: true }] });
  engine = await configureCursorOnly(h);
  expect(await engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await waitFor(() => engine.liveView()?.input?.available === true && tools().some(tool => tool.command === "child-read"));
  const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Returns", token: engine.record.token });
  server = hosted.server; unlock = hosted.release; origin = `http://127.0.0.1:${hosted.port}`;
  const target = engine.liveTarget()!;
  expect((await post("live/take-over", { instructionId: "pause", target })).status).toBe(202);
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; }, 90_000);
  expect(tools().find(tool => tool.command === "child-next")?.outcome).toBe("denied");
  const paused = run();
  expect(paused.cursor).toMatchObject({ settled: true, outstanding: {}, interruptedDelegates: [expect.stringMatching(/\.jsonl$/)] });
  // Hand-back resumes the same conversation; the cut-off delegate does not hold it.
  scenario({ tools: [] });
  expect(await engine.resume({ ...recoveryRequest(engine), note: "Carry on." })).toMatchObject({ ok: true });
  await engine.settled();
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
  expect(engine.latestSession("1")!.runs).toHaveLength(2);
}, 150_000);

it.skipIf(!supported)("waits out a delete menu Grok Build still draws just after Kiln answered it", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { confirm: "scratch.json", confirmDelay: 2000 }, { command: "after" }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["Delete", "deleted"], ["after", "ran"]]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
});

it.skipIf(!supported)("carries on past a permission prompt Grok Build answers itself in always-approve mode", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { command: "approved", briefPrompt: 3000 }, { command: "after" }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["approved", "ran"], ["after", "ran"]]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
});

// The approved command can then run for minutes with no event: Cursor's report of the prompt it
// answered is no reason to stop. 7 s: the command must outlast the 5 s a prompt may stay drawn.
it.skipIf(!supported)("carries on while a command Grok Build approved itself runs past 5 seconds", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { command: "long", briefPrompt: 500, runFor: 7000 }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["long", "ran"]]);
  expect(run()).toMatchObject({ exitCode: 0, cursor: { settled: true } });
});

it.skipIf(!supported)("stops for a person when a permission prompt stays on the screen", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { command: "held", briefPrompt: 60_000 }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(run().cursor!.failure).toMatch(/^Grok Build is waiting for tool permission/);
  expect(tools().some(tool => tool.command === "held")).toBe(false);
});

it.skipIf(!supported)("never answers a delete menu naming a different file from the admitted call", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { confirm: "scratch.json", menuFile: "other.json" }] }));
  writeFileSync(release, "go");
  await engine.settled();
  expect(run().cursor!.failure).toMatch(/^Grok Build is waiting for tool permission/);
  expect(tools().some(tool => tool.outcome === "deleted")).toBe(false);
});

it.skipIf(!supported)("never answers a delete through a linked folder that leads outside the assigned worktree", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }, { confirm: "linked/escape.json" }] }));
  const outside = mkdtempSync(join(tmpdir(), "kiln-outside-"));
  symlinkSync(outside, join(engine.latestSession("1")!.workingDirectory!, "linked"));
  writeFileSync(release, "go");
  await engine.settled();
  expect(run().cursor!.failure).toMatch(/^Grok Build is waiting for tool permission/);
  expect(tools().some(tool => tool.outcome === "deleted")).toBe(false);
});

// AC-RUN-03: pause after the activity, cancelling a pending pause and continuing, from the kiln
// commands a terminal or bot runs, on a Cursor phase. The pause takes effect: the phase finishes,
// and the next activity waits until Continue starts it on Cursor.
it.skipIf(!supported)("pauses after a Grok Build phase, cancels and requests the pause again, and continues on the next activity from the kiln commands", async () => {
  await setup(first => ({ tools: [{ command: "first", waitFor: first }] }));
  writeFileSync(join(root, "cursor-scenario.json"), JSON.stringify({ status: "success", land: true, live: { tools: [{ command: "first", waitFor: release }] } }));
  const token = async () => String((await kiln(["status"])).body.status_token);
  const requested = await kiln(["request-pause", "--command-id", "pause-after", "--only-if-status-matches", await token()]);
  expect(requested.code, JSON.stringify(requested.body)).toBe(0);
  await engine.commands.settled();
  expect(engine.record.pause.requestedAt).toBeDefined();
  const cancelled = await kiln(["cancel-pause", "--command-id", "cancel-pause", "--only-if-status-matches", await token()]);
  expect(cancelled.code, JSON.stringify(cancelled.body)).toBe(0);
  await engine.commands.settled();
  expect(engine.record.pause.requestedAt).toBeUndefined();
  expect((await kiln(["request-pause", "--command-id", "pause-again", "--only-if-status-matches", await token()])).code).toBe(0);
  await engine.commands.settled();
  writeFileSync(release, "go");
  await engine.settled();
  // The phase finished; the pause held the next activity, which has no session yet.
  expect(engine.record.phases["1"]?.doneAt).toBeDefined();
  expect(engine.record.pause.activeSince).toBeDefined();
  expect(turns()).toHaveLength(1);
  const paused = await kiln(["status"]);
  expect(paused.body.pause_status).toMatch(/Paused before the next activity\./);
  // Continue starts the next activity on Cursor, in a conversation of its own.
  const continued = await kiln(["continue", "--command-id", "continue", "--only-if-status-matches", String(paused.body.status_token)]);
  expect(continued.code, JSON.stringify(continued.body)).toBe(0);
  await waitFor(() => turns().length === 2, 60_000);
  expect(engine.record.pause.activeSince).toBeUndefined();
  expect(turns()[1]).toMatchObject({ resume: false, model: SPEC });
  expect(turns()[1]!.chat).not.toBe(turns()[0]!.chat);
  // Pause after this one too, so the run stops here.
  expect(engine.pause()).toMatchObject({ ok: true });
  await engine.settled();
});

// AC-RUN-03: Pause now, Verify and a reply (resume with an instruction) on a Cursor phase from the
// kiln commands, as the browser's own Pause now test does through the page's routes.
it.skipIf(!supported)("takes over a Grok Build phase, verifies it and resumes it with an instruction from the kiln commands", async () => {
  await setup(twoTools);
  const token = async () => String((await kiln(["status"])).body.status_token);
  const taken = await kiln(["take-over", "--command-id", "pause-now", "--only-if-status-matches", await token()]);
  expect(taken.code, JSON.stringify(taken.body)).toBe(0);
  expect(soleHold(engine.record)).toMatchObject({ state: "pending" });
  writeFileSync(release, "go");
  await engine.settled();
  await waitFor(async () => { await engine.reconcileTakeover(); return soleHold(engine.record)?.state === "released"; });
  expect(tools().map(tool => [tool.command, tool.outcome])).toEqual([["first", "ran"], ["second", "denied"]]);
  const paused = await kiln(["status"]);
  expect(paused.body.live_control).toMatchObject({ agent: "Grok Build", pauseNow: { phase: "paused", agent: "Grok Build" } });
  // Verify runs the existing checks; the phase is unfinished, so nothing advances and the hold stays.
  const verified = await kiln(["verify-and-advance", "--command-id", "verify", "--only-if-status-matches", String(paused.body.status_token)]);
  expect(verified.code, JSON.stringify(verified.body)).toBe(0);
  await waitFor(() => receipt("verify").state !== "in_progress" && receipt("verify").state !== "accepted", 60_000);
  expect((await kiln(["command-status", "--command-id", "verify"])).body).toMatchObject({ operation: { state: "completed", outcome: "completion_checks_failed", effects: { session: "not_started", plan: "not_advanced" } } });
  expect(engine.record.phases["1"]?.doneAt).toBeUndefined();
  expect(soleHold(engine.record)!.state).toBe("released");
  // A reply hands back to the same conversation, on the saved model, with the instruction.
  scenario({ tools: [] });
  const file = join(root, "reply.txt"); writeFileSync(file, "Pick up after the held step.");
  const replied = await kiln(["reply", "--command-id", "reply", "--only-if-status-matches", await token(), "--message-file", file]);
  expect(replied.code, JSON.stringify(replied.body)).toBe(0);
  await engine.commands.settled();
  await engine.settled();
  const [launched, resumed, ...more] = turns();
  expect(more).toEqual([]);
  expect(resumed).toMatchObject({ chat: launched!.chat, resume: true, model: SPEC });
  expect(resumed!.prompt).toContain("Pick up after the held step.");
  expect(engine.record.liveControl).toBeUndefined();
});
