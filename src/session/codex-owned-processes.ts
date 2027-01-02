// Remember descendant identities while the parent exists, including detached tool groups.
import { fileURLToPath } from "node:url";
import { endProcessTree, HELPER_TIMEOUT_MS, spawnPiped, type HelperResult, type PipedChild } from "../platform/helper-process.js";
import { identifyProcess, probeProcess } from "../platform/process-start-time.js";
import type { SessionRun } from "../state/records.js";

/** The run's owner mark and recorded processes: Codex's, Cursor CLI's or Antigravity CLI's. */
const ownerFacts = (run: SessionRun) => run.codex ?? run.cursor ?? run.antigravity;
/** The agent a message names. */
const agentOf = (run: SessionRun) => run.antigravity ? "Antigravity" : run.cursor ? "Grok Build" : "Codex";

/** The look for a run's processes couldn't start, failed or ran out of time, which says nothing of whether one is left: the same look may answer later. */
export class OwnershipUnread extends Error {}

/** How long one read of a process's identity may take. */
const IDENTITY = { timeoutMs: 5000 };

/** The waits between looks at a session's processes, which a test shortens. */
export interface LookPace {
  /** Before the next look, after one that answered. */
  everyMs: number;
  /** The same, after one that didn't. */
  unreadEveryMs: number;
  /** A look that took longer than these is followed by as long a pause as it took, up to this. */
  longestMs: number;
  /** How long the list goes unread before the session's output says so. */
  sayAfterMs: number;
}
const LOOK_PACE: LookPace = { everyMs: 250, unreadEveryMs: 1000, longestMs: 5000, sayAfterMs: 60_000 };

export class CodexOwnedProcesses {
  private timer: NodeJS.Timeout | undefined;
  private look: Promise<void> = Promise.resolve();
  private closed = false;
  private unread: { since: number; said: boolean } | undefined;
  /** A fault in what was read. A list that couldn't be read is looked at again and is never one. */
  failure: Error | undefined;
  /**
   * @param onFailure a fault, which ends the work.
   * @param say a line for the session's output, when the list has gone unread a while and when it is read again.
   */
  constructor(private run: SessionRun, private save: () => void, private onFailure: (error: Error) => void, private say: (text: string) => void, private pace: LookPace = LOOK_PACE) {}
  /** Rejects when the first look fails, whichever way: nothing has been sent to the agent yet. */
  async start(): Promise<void> {
    await this.capture();
    this.lookIn(this.pace.everyMs);
  }
  private lookIn(ms: number): void {
    if (this.closed) return;
    this.timer = setTimeout(() => { this.look = this.lookAgain(); }, ms);
    this.timer.unref();
  }
  private async lookAgain(): Promise<void> {
    const began = Date.now();
    let pause = this.pace.everyMs;
    try {
      const unread = await this.capture().then(() => undefined, (error: unknown) => { if (error instanceof OwnershipUnread) return error; throw error; });
      if (unread) { pause = this.pace.unreadEveryMs; this.wentUnread(unread, began); } else this.wasRead();
    } catch (error) {
      this.failure ??= error as Error;
      // Told of a fault, the session saves it. That failing too, as on a full disk, must not end Kiln: the session's next save says so.
      try { this.onFailure(this.failure); } catch { /* As above. */ }
    }
    this.lookIn(Math.max(pause, Math.min(Date.now() - began, this.pace.longestMs)));
  }
  private wentUnread(error: OwnershipUnread, began: number): void {
    this.unread ??= { since: began, said: false };
    const unreadMs = Date.now() - this.unread.since;
    if (this.unread.said || unreadMs < this.pace.sayAfterMs) return;
    this.unread.said = true;
    this.say(`Kiln hasn't been able to read this computer's process list for ${Math.round(unreadMs / 1000)} seconds, so it can't track what ${agentOf(this.run)} starts meanwhile. The session keeps working, and Kiln keeps trying. ${error.message}`);
  }
  private wasRead(): void {
    const said = this.unread?.said;
    this.unread = undefined;
    if (said) this.say("Kiln can read this computer's process list again.");
  }
  /** An exact child identity observed under this attempt, including by the pause watcher. */
  remember(entry: { pid: number; startTime: string }): void {
    const facts = ownerFacts(this.run);
    if (!facts) throw new Error("Cannot record a process without its owning attempt.");
    const owned = facts.ownedProcesses ??= [];
    if (owned.some(process => process.pid === entry.pid && process.startTime === entry.startTime)) return;
    owned.push(entry);
    this.save();
    if (owned.length > 4096) throw new Error(`${agentOf(this.run)} process tree exceeds the supported bound.`);
  }
  private async capture(): Promise<void> {
    const facts = ownerFacts(this.run);
    if (!this.run.pid || !facts) return;
    // Windows kernel Job Object membership survives reparenting; repeated CIM processes
    // would add no ownership and can otherwise outlive the interruption grace.
    if (process.platform === "win32") return;
    const owned = facts.ownedProcesses ??= [];
    // A concurrent pause scan can append an identity after the inventory starts.
    // The older inventory says nothing about that new process.
    const before = owned.length;
    const inventory = await processInventory(this.run);
    const processes = inventory.processes;
    const livePids = new Set(processes.map(row => row[0]));
    for (let i = before - 1; i >= 0; i--) if (!livePids.has(owned[i]!.pid)) owned.splice(i, 1);
    await markedProcesses(this.run, entry => this.remember(entry), inventory.owned);
    const parents = new Set<number>();
    if (await this.isLive(this.run.pid, this.run.processStartTime)) parents.add(this.run.pid);
    for (const process of owned) if (await this.isLive(process.pid, process.startTime)) parents.add(process.pid);
    for (let changed = true; changed;) {
      changed = false;
      for (const [pid, parent] of processes) if (parents.has(parent!) && !parents.has(pid!)) {
        const found = await identifyProcess(pid!, IDENTITY);
        if (found.state === "gone") continue;
        if (found.state === "inconclusive") throw unreadProcess(this.run, found.reason);
        parents.add(pid!); changed = true;
        this.remember({ pid: pid!, startTime: found.startTime });
      }
    }
  }
  private async isLive(pid: number, startTime: string | undefined): Promise<boolean> {
    if (startTime === undefined) return false;
    const found = await probeProcess(pid, startTime, IDENTITY);
    if (found.state === "inconclusive") throw unreadProcess(this.run, found.reason);
    return found.state === "alive";
  }
  async close(): Promise<void> { this.closed = true; clearTimeout(this.timer); await this.look; }
}

/**
 * Makes a look that only couldn't read the process list again, until it answers, `forMs` has
 * passed since the first began or Kiln is `stopping`. Any other failure is the look's answer.
 *
 *   await untilRead(() => stopOwned(run), 30_000)
 */
export async function untilRead<T>(look: () => Promise<T>, forMs: number, stopping: () => boolean = () => false): Promise<T> {
  for (const deadline = Date.now() + forMs;;) {
    try { return await look(); }
    catch (error) { if (!(error instanceof OwnershipUnread) || Date.now() >= deadline || stopping()) throw error; }
    await new Promise(resolve => setTimeout(resolve, Math.min(LOOK_PACE.unreadEveryMs, Math.max(0, deadline - Date.now()))));
  }
}

/**
 * Stops what the run's agent started and returns once all of it is known to have ended. PID reuse
 * never authorizes termination. Missing ownership is an actionable failure. `rereadMs` is how long a
 * process list that can't be read is read again, unless Kiln is `stopping`; one still unread then
 * throws `OwnershipUnread` and leaves the run marked, so Kiln looks again by itself.
 *
 *   await stopCodexOwnedProcesses(run, { rereadMs: controls.rereadMs, stopping: () => signal.aborted })
 */
export async function stopCodexOwnedProcesses(run: SessionRun, { graceMs = 5000, rereadMs = 0, stopping }: { graceMs?: number; rereadMs?: number; stopping?: () => boolean } = {}): Promise<void> {
  delete run.cleanupUnread;
  try { await untilRead(() => stopOwned(run, graceMs), rereadMs, stopping); }
  catch (error) { if (error instanceof OwnershipUnread) run.cleanupUnread = true; throw error; }
}

/**
 * Whether the process list answers now, for a run whose cleanup couldn't read it. It stops nothing
 * and changes nothing. A fault in what was read is an answer too.
 */
export async function processListReadable(run: SessionRun): Promise<boolean> {
  try { await markedProcesses(run, () => undefined); return true; }
  catch (error) { return !(error instanceof OwnershipUnread); }
}

async function stopOwned(run: SessionRun, graceMs: number): Promise<void> {
  const owned = [...(ownerFacts(run)?.ownedProcesses ?? [])];
  let ownershipError: unknown;
  // What is already known is stopped whether or not the rest could be read.
  try { await markedProcesses(run, entry => { if (!owned.some(process => process.pid === entry.pid && process.startTime === entry.startTime)) owned.push(entry); }); } catch (error) { ownershipError = error; }
  if (run.pid !== undefined) {
    if (!run.processStartTime) {
      let gone = false;
      try { process.kill(run.pid, 0); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") gone = true; else throw error; }
      if (!gone) throw new Error(`${agentOf(run)} process ownership was not persisted. Stop that process in a terminal before resuming.`);
    }
    else owned.unshift({ pid: run.pid, startTime: run.processStartTime });
  }
  // One Kiln couldn't ask about is never signalled, and never counted as ended.
  const look = async () => {
    const states = await Promise.all(owned.map(async entry => ({ ...entry, found: await probeProcess(entry.pid, entry.startTime, IDENTITY) })));
    return { live: states.filter(entry => entry.found.state === "alive"), unread: states.flatMap(({ found }) => found.state === "inconclusive" ? [found.reason] : [])[0] };
  };
  const end = async (signal: "SIGTERM" | "SIGKILL") => {
    for (const entry of (await look()).live) {
      await endProcessTree(entry.pid, signal);
      if (process.platform !== "win32" && (await probeProcess(entry.pid, entry.startTime, IDENTITY)).state === "alive") { try { process.kill(entry.pid, signal); } catch { /* Exited between identity check and signal. */ } }
    }
  };
  const left = async (forMs: number, everyMs: number) => {
    for (const deadline = Date.now() + forMs;;) {
      const now = await look();
      if (!now.live.length && now.unread === undefined || Date.now() >= deadline) return now;
      await new Promise(resolve => setTimeout(resolve, everyMs));
    }
  };
  await end("SIGTERM");
  await left(graceMs, 100);
  await end("SIGKILL");
  const last = await left(1000, 50);
  if (last.live.length) throw new Error(`${agentOf(run)} tool processes remain alive; close them before resuming.`);
  if (ownershipError) throw ownershipError;
  if (last.unread !== undefined) throw unreadProcess(run, last.unread);
}

interface ProcessInventory { processes: [number, number][]; owned: number[] }
async function processInventory(run: SessionRun): Promise<ProcessInventory> {
  if (!ownerFacts(run)?.processOwner) throw new Error(`${agentOf(run)} process owner is missing.`);
  let child: PipedChild;
  try { child = spawnPiped(process.execPath, [fileURLToPath(new URL("../../prompts/codex-process-owners.mjs", import.meta.url))], { cwd: process.cwd(), env: process.env, stdin: "pipe" }); }
  catch (error) { throw new OwnershipUnread(`Could not establish ${agentOf(run)} process ownership. ${(error as Error).message}`); }
  return new Promise<ProcessInventory>((resolve, reject) => {
    let stdout = "", stderr = "";
    const timer = setTimeout(() => { void endProcessTree(child.pid, "SIGKILL"); reject(processCheckFailure(`${agentOf(run)} ownership helper did not respond within its startup/transport deadline.`, { exitCode: null, failure: "timeout", stderr })); }, HELPER_TIMEOUT_MS);
    child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8");
    child.stderr.on("data", (text: string) => { stderr = (stderr + text).slice(0, 2048); });
    child.stdout.on("data", (text: string) => { stdout += text; if (stdout.length > 2 * 1024 * 1024) { void endProcessTree(child.pid, "SIGKILL"); reject(new Error(`${agentOf(run)} ownership query exceeds its bound.`)); } });
    const unread = (error: Error) => reject(new OwnershipUnread(`Could not establish ${agentOf(run)} process ownership. ${error.message}`));
    child.on("error", unread); child.stdin!.on("error", unread);
    child.on("close", (code, signal) => { clearTimeout(timer); if (code !== 0) reject(processCheckFailure(`Could not establish ${agentOf(run)} process ownership.`, { exitCode: code, stderr, ...(signal ? { failure: `ended by ${signal}` } : {}) })); else { try {
      const value = JSON.parse(stdout) as ProcessInventory;
      if (!value || Object.keys(value).length !== 2 || !Array.isArray(value.processes) || !value.processes.length || value.processes.length > 65536 || !value.processes.every(row => Array.isArray(row) && row.length === 2 && Number.isInteger(row[0]) && row[0] > 0 && Number.isInteger(row[1]) && row[1] >= 0) || new Set(value.processes.map(row => row[0])).size !== value.processes.length || !Array.isArray(value.owned) || value.owned.length > 4096 || new Set(value.owned).size !== value.owned.length || !value.owned.every(id => Number.isInteger(id) && id > 0 && value.processes.some(row => row[0] === id))) throw new Error("Invalid process ownership result.");
      resolve(value);
    } catch (error) { reject(error); } } });
    child.stdin!.end(JSON.stringify({ owner: ownerFacts(run)!.processOwner }));
  });
}

/** Gives `take` each process that carries the run's owner mark, as it is identified. */
async function markedProcesses(run: SessionRun, take: (entry: { pid: number; startTime: string }) => void, observed?: number[]): Promise<void> {
  if (!ownerFacts(run)?.processOwner || process.platform === "win32") return;
  for (const pid of observed ?? (await processInventory(run)).owned) {
    const found = await identifyProcess(pid, IDENTITY);
    if (found.state === "inconclusive") throw unreadProcess(run, found.reason);
    if (found.state === "found") take({ pid, startTime: found.startTime });
  }
}

const unreadProcess = (run: SessionRun, reason: string) => new OwnershipUnread(`Kiln couldn't tell whether a process ${agentOf(run)} started is still running. ${reason}`);

/** The ownership helper's exit code for a list it read that can't be right or can't be handled. */
const HELPER_FAULT = 3;

/** Never include ps stdout: the ownership query reads other processes' environments. */
function processCheckFailure(message: string, result: Pick<HelperResult, "exitCode" | "failure" | "stderr">): Error {
  const status = result.exitCode === null ? result.failure ?? "no exit status" : `exit ${result.exitCode}`;
  const stderr = result.stderr.slice(0, 2048).replace(/\p{Cc}/gu, " ").trim();
  const text = `${message} Ownership helper: ${status}${stderr ? `; ${stderr}` : "."}`;
  return result.exitCode === HELPER_FAULT ? new Error(text) : new OwnershipUnread(text);
}
