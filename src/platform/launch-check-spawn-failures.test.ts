// The checks made before a launch when the computer is out of file handles: Node then gives a child
// with no pipes, and each check answers that it couldn't be read, so the launch counts as one that
// ended before it began (Kiln Run It Again AC-RETRY-01). Only such a computer makes Node give that
// child, so its spawn is replaced here; what a launch does with the answer is proved in the launch tests.

import childProcess from "node:child_process";
import { EventEmitter } from "node:events";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, expect, it } from "vitest";
import { readModelList } from "../account/model-list.js";
import { readPlan } from "../agents/antigravity.js";
import { boundedRead } from "../billing/bounded-process.js";
import { codexHistoryStart } from "../models/history-start.js";
import type { SessionRecord } from "../state/records.js";

const { spawn } = childProcess; let spawned: string[];
beforeEach(() => {
  spawned = [];
  childProcess.spawn = ((command: string) => {
    spawned.push(command);
    const child = new EventEmitter(); setImmediate(() => child.emit("error", new Error(`spawn ${command} EMFILE`)));
    return child;
  }) as unknown as typeof spawn;
  syncBuiltinESMExports();
});
afterEach(() => { childProcess.spawn = spawn; syncBuiltinESMExports(); });

const cwd = tmpdir(); const env = {}; const { signal } = new AbortController();
const conversation = { agentId: "codex", conversation: { provider: "codex", threadId: "a-thread" }, runs: [] } as unknown as SessionRecord;

it.each<[string, () => Promise<unknown>, unknown]>([
  ["Claude Code's billing details", () => boundedRead("agent", [], { cwd, env }), { diagnostic: "inspection_spawn_failed" }],
  ["Claude Code's models and skills", () => readModelList({ claude: "agent", cwd, env }), { ok: false, error: expect.stringContaining("too many files are open") }],
  ["a Codex conversation", () => codexHistoryStart({ executable: "agent", cwd, env, session: conversation, signal }), { state: "unreadable", reason: expect.stringContaining("too many files are open") }],
  ["Antigravity CLI's plan", () => readPlan("agent", cwd, env, signal), undefined],
])("answers that %s couldn't be read when the computer has no file handles left", async (_what, read, answer) => {
  const found = await read();
  if (answer === undefined) expect(found).toBeUndefined(); else expect(found).toMatchObject(answer as object);
  expect(spawned).toContain("agent");
});
