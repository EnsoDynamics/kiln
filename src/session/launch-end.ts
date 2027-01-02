// How a launch that fails is ended and recorded (Kiln Run It Again technical design, "Every launch
// leaves an ended run"): the process's identity read before anything is sent to it, the process
// tree ended when it fails, and the reason saved without a credential in it.

import type { ChildProcess } from "node:child_process";
import { endProcessTree } from "../platform/helper-process.js";
import { processStartTime } from "../platform/process-start-time.js";
import type { SessionRun } from "../state/records.js";

/** The waits a launch keeps to, and the identity read, which a test replaces to make a launch fail. */
export interface LaunchControls {
  readIdentity: (pid: number, options: { timeoutMs: number }) => Promise<string | undefined>;
  /** How long the identity read may take. */
  identityMs: number;
  /** How long a process asked to end has before it is ended outright. */
  terminateMs: number;
  /** How long after that Kiln waits for it to be gone before showing it as unresolved. */
  cleanupMs: number;
  /** How long Cursor has to show it took a prompt pasted into its editor. */
  submitMs: number;
  /** How long a session's end reads the computer's process list again when it can't be read, before its cleanup is left unconfirmed. */
  rereadMs: number;
}

export const LAUNCH_CONTROLS: LaunchControls = { readIdentity: processStartTime, identityMs: 5000, terminateMs: 5000, cleanupMs: 10_000, submitMs: 15_000, rereadMs: 30_000 };

/** The launch failed before anything was sent to the agent; its message is what Kiln found. */
export class LaunchFailed extends Error {}

/** What Kiln found of a launch a person or Kiln itself stopped before its prompt was sent. */
export const LAUNCH_STOPPED_FIRST = "Kiln ended the launch before sending anything.";

/**
 * Whether an error is the computer's own, such as a folder Kiln couldn't make or a file it couldn't
 * read, which Node marks with the system call that failed. It refuses nothing, so it fails the launch.
 */
export const localFailure = (error: unknown): boolean => error instanceof Error && typeof (error as NodeJS.ErrnoException).syscall === "string";

/** The agent, or the state of its saved conversation, refused the launch: the same launch again would be refused again. */
export class LaunchRefused extends Error {
  constructor(readonly kind: NonNullable<SessionRun["launchRefusal"]>["kind"], message: string) { super(message); }
}

/** This launch's place in its series (Kiln Run It Again, "The series"). */
export interface LaunchSeries { seriesId: string; launchTry: number }

/** Resolves once no process has this PID, or after `limitMs`, for a launched process that isn't Kiln's own child. */
export async function untilGone(pid: number, limitMs: number): Promise<void> {
  for (const deadline = Date.now() + limitMs; Date.now() < deadline; await wait(50)) {
    try { process.kill(pid, 0); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") return; }
  }
}

/**
 * The started process's identity, which Kiln needs before it sends anything: a process it can't
 * name can't be told from a later one that reuses its PID.
 *
 *   await launchedIdentity(4242, "Claude Code", LAUNCH_CONTROLS)  // "Tue Dec 22 14:03:11 2026"
 */
export async function launchedIdentity(pid: number, agentName: string, controls: LaunchControls): Promise<string> {
  let startTime: string | undefined;
  try { startTime = await controls.readIdentity(pid, { timeoutMs: controls.identityMs }); }
  catch (error) { throw new LaunchFailed(`Kiln couldn't confirm the ${agentName} process it started, so it sent nothing and ended the process. ${(error as Error).message}`); }
  if (startTime === undefined) throw new LaunchFailed(`${agentName} ended before Kiln sent it anything.`);
  return startTime;
}

/** Starts a process, or gives why the computer couldn't, whichever way Node reports it. */
export async function spawnOwned<Child extends ChildProcess>(start: () => Child): Promise<{ child: Child } | { error: NodeJS.ErrnoException }> {
  let child: Child;
  try { child = start(); } catch (error) { return { error: error as NodeJS.ErrnoException }; }
  if (child.pid !== undefined) return { child };
  return { error: await new Promise<NodeJS.ErrnoException>(resolve => { child.once("error", resolve); }) };
}

const wait = (ms: number) => new Promise<"late">(resolve => { setTimeout(() => resolve("late"), ms).unref(); });

/** Whether any process is left in the group `pid` leads or led. Windows has no process groups, so there the tree's own end answers it. */
export function processGroupGone(pid: number): boolean {
  if (process.platform === "win32") return true;
  try { process.kill(-pid, 0); return false; }
  catch (error) { return (error as NodeJS.ErrnoException).code === "ESRCH"; }
}

/**
 * Ends a launch Kiln started and owns, with everything it started: asked first, ended outright
 * after `terminateMs`, and waited on for `cleanupMs` more. `graceMs` is how long a program whose
 * input Kiln has closed has to end by itself first. Returns what is still running, or undefined
 * once nothing is.
 */
export async function endOwnedLaunch(pid: number, closed: Promise<unknown>, controls: LaunchControls, graceMs = 0): Promise<string | undefined> {
  if (await Promise.race([closed, wait(graceMs)]) !== "late" && processGroupGone(pid)) return undefined;
  void endProcessTree(pid, "SIGTERM");
  let ended = await Promise.race([closed, wait(controls.terminateMs)]) !== "late";
  if (ended && processGroupGone(pid)) return undefined;
  // The group's members are the ones this launch started: no other process joins it, and its ID isn't reused while one is left.
  void endProcessTree(pid, "SIGKILL");
  const deadline = Date.now() + controls.cleanupMs;
  if (!ended) ended = await Promise.race([closed, wait(controls.cleanupMs)]) !== "late";
  while (ended && !processGroupGone(pid) && Date.now() < deadline) await wait(50);
  return ended && processGroupGone(pid) ? undefined : unresolvedProcess(pid);
}

export const unresolvedProcess = (pid: number): string => `Process ${pid}, which Kiln started for this launch, is still running or has left processes running. Kiln starts nothing else for this step until they have ended.`;

/**
 * Calls `gone` once a launch `endOwnedLaunch` couldn't end has left nothing running: its process
 * has closed and its group is empty. The group's ID isn't reused while a member is left.
 */
export async function onceLaunchGone(pid: number, closed: Promise<unknown>, gone: () => void, everyMs = 1000): Promise<void> {
  await closed;
  while (!processGroupGone(pid)) await wait(everyMs);
  gone();
}

const LAUNCH_ERROR_LENGTH = 1000;
const SECRET_NAME = /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|COOKIE|AUTH/i;

/**
 * An error as a run saves it: one bounded text with no credential in it, neither one from the
 * environment the agent was given nor one that looks like a key.
 *
 *   launchErrorText("spawn failed: Bearer abc.def", {})  // "spawn failed: Bearer [removed]"
 */
export function launchErrorText(error: unknown, env: NodeJS.ProcessEnv): string {
  let text = error instanceof Error ? error.message : String(error);
  for (const [name, value] of Object.entries(env)) if (value && value.length >= 8 && SECRET_NAME.test(name)) text = text.replaceAll(value, "[removed]");
  text = text.replace(/\bBearer\s+\S+/gi, "Bearer [removed]").replace(/\b(?:sk|key|ghp|gho|ghs|xox[a-z])[-_][A-Za-z0-9_-]{8,}/g, "[removed]").trim();
  return text.length > LAUNCH_ERROR_LENGTH ? `${text.slice(0, LAUNCH_ERROR_LENGTH - 1)}…` : text;
}
