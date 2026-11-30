import { afterEach, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { configureCursorOnly } from "../test-support/cursor-picker-fixture.js";
import { findExecutable } from "../platform/helper-process.js";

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
