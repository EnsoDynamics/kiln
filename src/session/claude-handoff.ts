// Whether Claude Code took a prompt Kiln sent it when the run ended without saying so (Kiln Run
// It Again technical design, "Claude Code post-intent reconciliation"): the saved conversation as
// it stood before the prompt, compared with what is there once every process of the run has ended.

import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readSync, type Stats } from "node:fs";
import { join } from "node:path";
import { readGate, unsettled } from "../live/gate.js";
import type { PriorTranscript, SessionRecord, SessionRun } from "../state/records.js";
import { eventsOfRun, runReportedInit } from "./claude-session.js";
import { LAUNCH_CONTROLS, processGroupGone, unresolvedProcess } from "./launch-end.js";

const RECORD_BYTES = 16 * 1024 * 1024;
const READ_MS = 5000;

interface SavedConversation { path?: string; subagents: string[] }

/** A path of the saved conversation that must be this person's own: not a link, not another user's, not writable by others. */
function owned(path: string, writers: number): Stats {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new Error(`${path} is a link.`);
  if (process.getuid && stat.uid !== process.getuid()) throw new Error(`${path} belongs to another user.`);
  if (process.platform !== "win32" && (stat.mode & writers) !== 0) throw new Error(`${path} can be changed by other users.`);
  return stat;
}

function entries(folder: string): string[] {
  try { return readdirSync(folder).sort(); }
  catch (error) { if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return []; throw error; }
}

const exists = (path: string): boolean => {
  try { lstatSync(path); return true; }
  catch (error) { if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return false; throw error; }
};

/** The conversation's files under `<config root>/projects`. Any folder that can't be read or trusted is an error, never an absence. */
function savedConversation(configRoot: string, sessionId: string): SavedConversation {
  const projects = join(configRoot, "projects");
  if (!exists(projects)) return { subagents: [] };
  owned(projects, 0o002);
  const found: SavedConversation = { subagents: [] };
  for (const project of entries(projects)) {
    const folder = join(projects, project);
    const file = join(folder, `${sessionId}.jsonl`);
    const subagents = entries(join(folder, sessionId, "subagents")).map(name => join(folder, sessionId, "subagents", name));
    const hasFile = exists(file);
    if (!hasFile && !subagents.length) continue;
    owned(folder, 0o002);
    if (hasFile) {
      if (found.path !== undefined) throw new Error("the conversation is saved in more than one folder.");
      if (!owned(file, 0o022).isFile()) throw new Error(`${file} is not a regular file.`);
      found.path = file;
    }
    found.subagents.push(...subagents);
  }
  return found;
}

/** Reads `path` in order, giving each chunk with the offset it starts at. */
function readChunks(path: string, read: (chunk: Buffer, at: number) => void): number {
  const deadline = Date.now() + READ_MS;
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const { size } = fstatSync(fd);
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    for (let at = 0; at < size;) {
      if (Date.now() > deadline) throw new Error(`${path} took too long to read.`);
      const count = readSync(fd, buffer, 0, Math.min(buffer.length, size - at), at);
      if (!count) throw new Error(`${path} changed while Kiln read it.`);
      read(buffer.subarray(0, count), at);
      at += count;
    }
    return size;
  } finally { closeSync(fd); }
}

/**
 * The saved conversation just before Kiln sends a prompt, for a later check to compare. Undefined
 * when it can't be read safely: the check then has nothing to compare with, and says so.
 *
 *   priorTranscript("/home/alex/.claude", "4d9a2c7e-…")  // { exists: false }
 */
export function priorTranscript(configRoot: string, sessionId: string): PriorTranscript | undefined {
  try {
    const { path, subagents } = savedConversation(configRoot, sessionId);
    if (path === undefined) return subagents.length ? undefined : { exists: false };
    const hash = createHash("sha256");
    const size = readChunks(path, chunk => hash.update(chunk));
    return { exists: true, path, size, sha256: hash.digest("hex"), subagents };
  } catch { return undefined; }
}

interface SavedRow { type?: string; sessionId?: unknown; message?: { content?: unknown } }

const rowText = (row: SavedRow): string | undefined => {
  const content = row.message?.content;
  if (typeof content === "string") return content;
  return Array.isArray(content) && content.length === 1 && content[0]?.type === "text" && typeof content[0].text === "string" ? content[0].text as string : undefined;
};

/** What the saved conversation says of a prompt sent when it stood as `prior`. */
function promptInHistory(configRoot: string, sessionId: string, prior: PriorTranscript | undefined, promptDigest: string | undefined): "taken" | "untouched" {
  const now = savedConversation(configRoot, sessionId);
  if (!prior) throw new Error("Kiln has no reading of the conversation from before it sent the prompt.");
  const before = prior.exists ? prior.subagents : [];
  if (now.subagents.some(file => !before.includes(file))) return "taken";
  if (before.some(file => !now.subagents.includes(file))) throw new Error("part of the conversation is gone.");
  if (now.path === undefined) { if (prior.exists) throw new Error("the conversation's file is gone."); return "untouched"; }
  const from = prior.exists ? prior.size : 0;
  const earlier = createHash("sha256");
  const later: Buffer[] = []; let laterBytes = 0;
  const size = readChunks(now.path, (chunk, at) => {
    const split = Math.max(0, Math.min(chunk.length, from - at));
    earlier.update(chunk.subarray(0, split));
    if (split < chunk.length) {
      laterBytes += chunk.length - split;
      if (laterBytes > RECORD_BYTES) throw new Error("the conversation's new part is too long to check.");
      later.push(Buffer.from(chunk.subarray(split)));
    }
  });
  if (prior.exists && (size < prior.size || earlier.digest("hex") !== prior.sha256)) throw new Error("the conversation's earlier part changed.");
  if (size === from) { if (prior.exists) return "untouched"; throw new Error("the conversation's file is empty."); }
  for (const line of new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(later)).split("\n")) {
    if (!line.trim()) continue;
    let row: SavedRow;
    try { row = JSON.parse(line) as SavedRow; } catch { throw new Error("the conversation holds a line Kiln can't read."); }
    if (row.sessionId != null && row.sessionId !== sessionId) continue;
    if (row.type === "assistant") return "taken";
    const text = row.type === "user" ? rowText(row) : undefined;
    if (text !== undefined && promptDigest !== undefined && createHash("sha256").update(text).digest("hex") === promptDigest) return "taken";
  }
  throw new Error("the conversation changed, and Kiln can't tell whether it has this prompt.");
}

/**
 * Whether Claude Code refused to reopen the conversation: the run ended with its zero-turn error
 * result, or its message that there is no such conversation, and never reported a start.
 */
export function reopenRefusal(result: Record<string, unknown> | undefined, stderr: string): string | undefined {
  const missing = /No conversation found with session ID[^\n]*/.exec(stderr)?.[0];
  if (missing) return missing;
  if (result?.type !== "result" || result.subtype !== "error_during_execution" || result.is_error !== true || (result.num_turns ?? 0) !== 0) return undefined;
  return Array.isArray(result.errors) && typeof result.errors[0] === "string" ? result.errors[0] : "Claude Code couldn't reopen the conversation.";
}

/** Whether the run's saved events hold anything of a conversation, beyond Claude Code's own notices before a start and its zero-turn error. */
export function startedWorking(stateDirectory: string, session: SessionRecord, runIndex: number): boolean {
  return eventsOfRun(stateDirectory, session, runIndex).some(({ event }) => {
    const row = event as Record<string, unknown>;
    return !(row.type === "system" && row.subtype !== "init") && reopenRefusal(row, "") === undefined;
  });
}

/** What Claude Code saved of a new session, whose ID no earlier conversation had: nothing at all, its prompt, or something Kiln can't tell from either. */
export function freshConversation(configRoot: string, sessionId: string, promptDigest: string | undefined): "absent" | "taken" | "unclear" {
  try { return promptInHistory(configRoot, sessionId, { exists: false }, promptDigest) === "taken" ? "taken" : "absent"; }
  catch { return "unclear"; }
}

/** Whether the saved conversation holds anything the person's or the agent's side added since `since`. One that can't be read says nothing. */
export function conversedSince(configRoot: string, sessionId: string, since: string): boolean {
  try {
    const { path } = savedConversation(configRoot, sessionId);
    if (path === undefined) return false;
    const from = Math.max(0, lstatSync(path).size - RECORD_BYTES);
    const latest: Buffer[] = [];
    readChunks(path, (chunk, at) => { if (at + chunk.length > from) latest.push(Buffer.from(chunk.subarray(Math.max(0, from - at)))); });
    return Buffer.concat(latest).toString("utf8").split("\n").some(line => {
      let row: SavedRow & { timestamp?: unknown };
      try { row = JSON.parse(line) as typeof row; } catch { return false; }
      return (row.type === "assistant" || row.type === "user") && row.sessionId === sessionId && typeof row.timestamp === "string" && Date.parse(row.timestamp) >= Date.parse(since);
    });
  } catch { return false; }
}

/** Why an ended run's processes can't be said to have stopped, or undefined once they all have. */
export async function cleanupProblem(run: SessionRun): Promise<string | undefined> {
  if (run.pid === undefined) return undefined;
  const read = (pid: number) => LAUNCH_CONTROLS.readIdentity(pid, { timeoutMs: LAUNCH_CONTROLS.identityMs });
  let current: string | undefined;
  try { current = await read(run.pid); } catch { return `Kiln couldn't check whether process ${run.pid} has ended.`; }
  // A process that started at another time has only reused the number, so the run's own process and its group are gone.
  const reused = current !== undefined && run.processStartTime !== undefined && current !== run.processStartTime;
  if (!reused && (current !== undefined || !processGroupGone(run.pid))) return unresolvedProcess(run.pid);
  if (!run.live) return undefined;
  let gate;
  try { gate = readGate(run.live.gateDirectory); } catch { return "Kiln's own record of what this session was running can't be read."; }
  if (gate.obstacle) return gate.obstacle;
  for (const { pid, startTime } of gate.tracked) {
    try { if (await read(pid) === startTime) return `Process ${pid}, which this session started, is still running.`; }
    catch { return `Kiln couldn't check whether process ${pid}, which this session started, has ended.`; }
  }
  if (gate.processObservations?.length) return `Kiln couldn't identify process ${gate.processObservations[0]}, which this session started.`;
  return unsettled(gate).length ? "This session had work under way that Kiln can't confirm ended." : undefined;
}

/**
 * Settles whether an ended Claude Code run took the prompt Kiln sent it, when the run never said.
 * Sets `handoff` and returns undefined once that is known; otherwise leaves the run as it is and
 * returns why, which stands as a safety problem until a later check settles it. The caller saves.
 */
export async function reconcileClaudeHandoff(stateDirectory: string, session: SessionRecord, runIndex: number, configFolder: string): Promise<string | undefined> {
  const run = session.runs[runIndex];
  if (!run || run.handoff !== "send_intent" || run.endedAt === undefined) return undefined;
  if (runReportedInit(stateDirectory, session, runIndex)) { run.handoff = "confirmed"; delete run.deliveryUnresolved; return undefined; }
  const unresolved = (detail: string) => run.deliveryUnresolved = `Claude Code ended without saying whether it had Kiln's instructions, and Kiln couldn't settle it: ${detail}`;
  const running = await cleanupProblem(run);
  if (running) return unresolved(running);
  try {
    const history = promptInHistory(run.live?.configRoot ?? configFolder, session.sessionId, run.priorTranscript, run.control?.promptDigest);
    if (history === "taken") run.handoff = "confirmed";
    else if (!startedWorking(stateDirectory, session, runIndex)) run.handoff = "unconfirmed_cleared";
    else return unresolved("Claude Code's output shows it had started working.");
  } catch (error) { return unresolved((error as Error).message); }
  delete run.deliveryUnresolved;
  return undefined;
}
