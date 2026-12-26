// Runs the `agy` commands behind an Antigravity CLI reading (Kiln Antigravity CLI technical design,
// "One reading"). Kiln reaches Antigravity only by running the installed `agy` program (AC-RUN-04):
// none of these commands runs a model, so a reading uses none of the account's allowance, and none
// opens Antigravity's credential files or keychain entry. What the output means is
// `antigravity-models.ts`'s.

import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { endProcessTree, runHelper, spawnPiped, type PipedChild } from "../platform/helper-process.js";
import { compareVersionOutput } from "./tooling-minimums.js";
import { accountKindOf, ANTIGRAVITY_MINIMUM, commandReply, ANTIGRAVITY_NOT_SIGNED_IN, antigravityLimits, antigravityModels, parseConfig, parseModelList, parseSignIn, parseSkills, parseUsage, signInOf, tooOldProblem, type AccountKind, type AgyConfig, type AntigravityLimit } from "./antigravity-models.js";
import type { ModelEntry } from "../account/model-list.js";

export * from "./antigravity-models.js";

/** What the plan read gives: the plan's name and tier, from an ACP session opened and closed with no prompt. */
export interface PlanRead { name?: string; tier?: string }

/** A step's ceiling, so a reading never waits on a stuck `agy`. */
const STEP_TIMEOUT_MS = 60_000;

/** Everything one reading gives (technical design, "One reading"). */
export interface AntigravityReading {
  at: string;
  startedAt: string;
  installed: boolean;
  version?: string;
  /** Below the supported version. */
  tooOld?: boolean;
  signedOut?: boolean;
  /** A step failed; `problem` says which. */
  failed?: boolean;
  problem?: string;
  models?: ModelEntry[];
  email?: string;
  authMethod?: string;
  plan?: string;
  tier?: string;
  /** The plan read answered: with no `tier`, the account has none. Absent when the read wasn't taken or failed. */
  tierRead?: true;
  accountKind?: AccountKind;
  config?: AgyConfig;
  limits?: AntigravityLimit[];
  /** The usage report couldn't be read; the limits read Unknown. */
  usageProblem?: string;
}

/**
 * Each `agy -p` command whose reply wasn't that command's, so `agy` may have run it as a prompt,
 * with the version that did it (technical design, "One reading"). Kiln doesn't run that command
 * again until the installed version changes, and what it gives reads as unknown.
 */
const promptedCommands = new Map<string, string>();

/**
 * Runs `agy -p /<name> --output-format json …` unless that version already answered it as
 * something other than the command; its stdout when it came back as the command, else undefined.
 */
async function runCommand(executable: string, version: string | undefined, name: string, args: string[], run: (args: string[]) => Promise<{ exitCode: number | null; stdout: string }>): Promise<string | undefined> {
  const key = `${executable}\0${name}`;
  if (promptedCommands.has(key) && promptedCommands.get(key) === (version ?? "")) return undefined;
  const result = await run(["-p", `/${name}`, "--output-format", "json", ...args]);
  if (result.exitCode !== 0) return undefined;
  if (!commandReply(result.stdout, name)) { promptedCommands.set(key, version ?? ""); return undefined; }
  promptedCommands.delete(key);
  return result.stdout;
}

/** A failed reading's sentence for a step. */
const stepFailed = (step: string) => `Kiln couldn't read Antigravity CLI's ${step}. Press Refresh in the Accounts card.`;

/**
 * One reading, steps 1 to 5 of the technical design's "One reading", stopping at the first that
 * settles it. None sends a prompt. The `/config` log and the private folder for the plan read are
 * deleted before it returns. `env` must already carry `ANTIGRAVITY_ENV`.
 */
export async function readAntigravity(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<AntigravityReading> {
  const startedAt = new Date().toISOString();
  const done = (reading: Omit<AntigravityReading, "at" | "startedAt">): AntigravityReading => ({ ...reading, startedAt, at: new Date().toISOString() });
  const run = (args: string[]) => runHelper(executable, args, { cwd, env, signal, timeoutMs: STEP_TIMEOUT_MS });
  const version = await run(["--version"]);
  if (version.exitCode === null && /ENOENT|not found/i.test(version.failure ?? "")) return done({ installed: false });
  const read = compareToMinimumVersion(version.exitCode === 0 ? version.stdout : undefined);
  if (read.state === "below_minimum") return done({ installed: true, version: read.version!, tooOld: true, problem: tooOldProblem(read.version!) });
  const listed = await run(["models"]);
  if (/sign in|not logged in|log in/i.test(`${listed.stdout}\n${listed.stderr}`) && (listed.exitCode !== 0 || parseModelList(listed.stdout).length === 0)) return done({ installed: true, ...(read.version ? { version: read.version } : {}), signedOut: true, problem: ANTIGRAVITY_NOT_SIGNED_IN });
  if (listed.exitCode !== 0) return done({ installed: true, failed: true, problem: stepFailed("model list") });
  const models = parseModelList(listed.stdout);
  const folder = mkdtempSync(join(tmpdir(), "kiln-agy-"));
  try {
    const configReply = await runCommand(executable, read.version, "config", ["--log-file", join(folder, "config.log")], run);
    const config = configReply === undefined ? undefined : parseConfig(configReply);
    let log = "";
    try { log = readFileSync(join(folder, "config.log"), "utf8"); } catch { /* no log: identity stays unknown */ }
    const signIn = parseSignIn(log);
    const usageRun = await run(["usage", "--json"]);
    const groups = usageRun.exitCode === 0 ? parseUsage(usageRun.stdout) : undefined;
    const metered = !!groups?.some(group => group.group && group.buckets.length > 0);
    // A Google sign-in's plan tier says whether it is personal. A Cloud sign-in with a project is read too:
    // a license tier there is Gemini Enterprise, which Kiln doesn't use, and none is a Cloud project (AC-BILL-01).
    const signedIn = signInOf(signIn.authMethod, config);
    const plan = signedIn === "google" || signedIn === "cloud" && config?.project ? await readPlan(executable, cwd, env, signal) : undefined;
    const kind = accountKindOf({ authMethod: signIn.authMethod, email: signIn.email, tier: plan?.tier, tierRead: plan !== undefined, metered, config, env });
    const separate = kind === "api_key" || kind === "cloud_project";
    const entries = antigravityModels(models, separate ? null : groups);
    return done({
      installed: true, ...(read.version ? { version: read.version } : {}), models: entries,
      ...(signIn.email ? { email: signIn.email } : {}), ...(signIn.authMethod ? { authMethod: signIn.authMethod } : {}),
      ...(plan?.name ? { plan: plan.name } : {}), ...(plan?.tier ? { tier: plan.tier } : {}), ...(plan ? { tierRead: true as const } : {}),
      accountKind: kind, ...(config ? { config } : {}),
      ...(separate ? {} : groups ? { limits: antigravityLimits(groups, entries) } : { usageProblem: stepFailed("usage report") }),
      ...(config ? {} : { problem: stepFailed("settings") }),
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const compareToMinimumVersion = (output: string | undefined) => compareVersionOutput(ANTIGRAVITY_MINIMUM, output);

/**
 * Step 5: the plan's name and tier from `session/new`'s `_meta.antigravity.tier`, in an ACP session
 * opened in a private folder and closed with no prompt sent, so nothing is written to the person's
 * own Antigravity folder. Undefined when it can't be read, a refused `session/new` included: only a
 * session that opened says the account has no tier.
 */
export async function readPlan(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<PlanRead | undefined> {
  if (signal.aborted) return undefined;
  const folder = mkdtempSync(join(tmpdir(), "kiln-agy-plan-"));
  let child: PipedChild;
  try { child = spawnPiped(executable, ["acp", "--gemini-dir", folder], { cwd, env, stdin: "pipe" }); }
  catch { rmSync(folder, { recursive: true, force: true }); return undefined; }
  const pending = new Map<number, (reply: { result?: unknown; error?: unknown }) => void>();
  let next = 0;
  const send = (message: object) => child.stdin!.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const call = (method: string, params: object) => new Promise<{ result?: unknown; error?: unknown }>(resolve => { const id = ++next; pending.set(id, resolve); send({ id, method, params }); });
  const lines = createInterface({ input: child.stdout });
  lines.on("line", line => {
    let message: { id?: number; method?: string; result?: unknown; error?: unknown };
    try { message = JSON.parse(line); } catch { return; }
    if (message.id !== undefined && message.method === undefined) { pending.get(message.id)?.(message); pending.delete(message.id); }
    // Any request from the program is answered as unsupported, so nothing holds the session open.
    else if (message.id !== undefined) send({ id: message.id, error: { code: -32601, message: "unsupported" } });
  });
  child.stderr.resume();
  const stop = () => { child.stdin!.end(); void endProcessTree(child.pid, "SIGTERM"); };
  const timeout = new Promise<undefined>(resolve => { const timer = setTimeout(() => resolve(undefined), STEP_TIMEOUT_MS); timer.unref(); signal.addEventListener("abort", () => { clearTimeout(timer); resolve(undefined); }, { once: true }); });
  const exited = new Promise<undefined>(resolve => child.on("close", () => resolve(undefined)));
  child.on("error", () => { /* the read gives nothing */ });
  // An `agy` that exits early closes its input; the write fails and the read gives nothing.
  child.stdin!.on("error", () => { /* the read gives nothing */ });
  try {
    const work = (async () => {
      await call("initialize", { protocolVersion: 1, clientCapabilities: {} });
      const opened = await call("session/new", { cwd, mcpServers: [] });
      const result = opened.result as { sessionId?: string; _meta?: { antigravity?: { tier?: { name?: unknown; id?: unknown } } } } | undefined;
      if (!result || typeof result !== "object") return undefined;
      const tier = result._meta?.antigravity?.tier;
      // A tier Kiln can't read the id of is no answer: the account has a tier, and which one is unknown.
      if (tier && typeof tier.id !== "string") return undefined;
      return { ...(typeof tier?.name === "string" ? { name: tier.name } : {}), ...(typeof tier?.id === "string" ? { tier: tier.id } : {}) } as PlanRead;
    })();
    return await Promise.race([work, timeout, exited]);
  } catch {
    return undefined;
  } finally {
    lines.close();
    stop();
    // The program writes into its folder while it shuts down (seen on agy 1.5.32), so the folder is
    // removed once it has exited. A folder that still can't be removed is left for the startup sweep
    // below: the reading has its answer, and a leftover folder must never fail it.
    await Promise.race([exited, new Promise(resolve => setTimeout(resolve, PLAN_EXIT_WAIT_MS).unref())]);
    try { rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* removed at the next startup */ }
  }
}

/** How long a plan read waits for `agy acp` to exit before removing its folder. */
const PLAN_EXIT_WAIT_MS = 5000;

/**
 * Kiln's own leftovers from a reading a crash cut short, removed at startup (technical design,
 * "One reading"). A folder younger than an hour may belong to another Kiln's reading in flight, so it stays.
 */
export function removeLeftoverReadings(now = Date.now()): void {
  try {
    for (const name of readdirSync(tmpdir())) {
      if (!/^kiln-agy-/.test(name)) continue;
      const path = join(tmpdir(), name);
      if (now - statSync(path).mtimeMs > 60 * 60_000) rmSync(path, { recursive: true, force: true });
    }
  } catch { /* nothing to remove */ }
}

/**
 * The skills Antigravity loads in a folder, from `agy -p "/skills" --output-format json`, by name
 * with each one's path. Undefined when the list can't be read, or when this version of `agy` didn't
 * answer `/skills` as the command.
 */
export async function readSkills(executable: string, version: string | undefined, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<{ name: string; path: string }[] | undefined> {
  const reply = await runCommand(executable, version, "skills", [], args => runHelper(executable, args, { cwd, env, signal, timeoutMs: STEP_TIMEOUT_MS }));
  return reply === undefined ? undefined : parseSkills(reply);
}


