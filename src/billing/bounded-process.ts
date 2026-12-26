import { endProcessTree, spawnPiped, type PipedChild } from "../platform/helper-process.js";
type BoundedReadOptions = { cwd: string; env: NodeJS.ProcessEnv; signal?: AbortSignal; timeoutMs?: number; resultLimit?: number; outputLimit?: number; allowNonzero?: boolean };
type BoundedReadResult = { stdout?: string; diagnostic?: string; exitCode?: number };
/** Reads that failed in a way a second attempt can cure: a busy machine's timeout, a failed spawn or exit. */
const RETRIED = ["inspection_timeout", "inspection_read_failed", "inspection_spawn_failed"];
/**
 * `boundedRead`, tried once more when the first attempt failed in a way a second can cure. Each attempt
 * gets `timeoutMs`, or with `deadline` (epoch ms) what is left of it, and a second attempt is made only
 * while at least `minimumMs` of it is left; a cancelled or oversized read isn't retried.
 *
 *   await boundedReadRetried("claude", ["--version"], { cwd, env, timeoutMs: 5000 })  // { stdout: "2.1.311 (Claude Code)\n", exitCode: 0 }
 *   await boundedReadRetried(process.execPath, [worker], { cwd, env, deadline: started + 30_000 })
 */
export async function boundedReadRetried(executable: string, args: string[], options: BoundedReadOptions & { deadline?: number; minimumMs?: number }): Promise<BoundedReadResult> {
  const { deadline, minimumMs = 1001, ...read } = options;
  const budget = () => deadline === undefined ? read.timeoutMs : deadline - Date.now();
  const first = await boundedRead(executable, args, { ...read, timeoutMs: Math.max(minimumMs, budget() ?? 30_000) });
  const retry = !!first.diagnostic && RETRIED.includes(first.diagnostic) && !read.signal?.aborted && (budget() ?? minimumMs) >= minimumMs;
  return retry ? boundedRead(executable, args, { ...read, timeoutMs: budget() ?? 30_000 }) : first;
}
/** Secret-bearing output is bounded while reading and discarded completely on failure. No stderr escapes. */
export function boundedRead(executable: string, args: string[], options: BoundedReadOptions): Promise<BoundedReadResult> {
  if (options.signal?.aborted) return Promise.resolve({ diagnostic: "inspection_cancelled" });
  return new Promise(resolve => {
    let child: PipedChild;
    try { child = spawnPiped(executable, args, { cwd: options.cwd, env: options.env, stdin: "ignore" }); }
    catch { resolve({ diagnostic: "inspection_spawn_failed" }); return; }
    const chunks: Buffer[] = []; let total = 0; let resultSize = 0; let exitCode: number | undefined; let failure: string | undefined; let settled = false; let killTimer: NodeJS.Timeout | undefined;
    const finish = () => {
      if (settled) return; settled = true;
      clearTimeout(timer); clearTimeout(killTimer); options.signal?.removeEventListener("abort", abort);
      resolve(failure ? { diagnostic: failure } : { stdout: Buffer.concat(chunks).toString("utf8"), ...(exitCode !== undefined ? { exitCode } : {}) });
    };
    const terminate = (code: string) => {
      if (failure) return; failure = code; chunks.length = 0;
      void endProcessTree(child.pid, "SIGTERM");
      killTimer = setTimeout(() => { void endProcessTree(child.pid, "SIGKILL").then(finish); }, 1000);
    };
    const abort = () => terminate("inspection_cancelled");
    // A blocked event loop runs a due timer before the I/O that arrived meanwhile, so the deadline is
    // judged after that I/O (setImmediate runs after the poll phase): a child that exited in time is
    // never judged timed out, and its pipes get one more second to close, past `timeoutMs`; a
    // descendant still holding them open then ends the read as timed out.
    const judge = (exitedBefore: boolean) => setImmediate(() => {
      if (settled || failure) return;
      const exited = child.exitCode !== null || child.signalCode !== null;
      if (exited && !exitedBefore) timer = setTimeout(() => judge(true), 1000);
      else terminate("inspection_timeout");
    });
    // Reserve one second for forced tree cleanup within the deadline of a child still running.
    let timer = setTimeout(() => judge(false), Math.max(1, (options.timeoutMs ?? 30_000) - 1000));
    options.signal?.addEventListener("abort", abort, { once: true });
    const consume = (chunk: Buffer, stdout: boolean) => {
      total += chunk.length; if (stdout) resultSize += chunk.length;
      if (total > (options.outputLimit ?? 4 * 1024 * 1024)) terminate("inspection_output_limit");
      else if (resultSize > (options.resultLimit ?? 2 * 1024 * 1024)) terminate("inventory_result_limit");
      else if (!failure && stdout) chunks.push(chunk);
    };
    child.stdout.on("data", chunk => consume(chunk as Buffer, true));
    child.stderr.on("data", chunk => consume(chunk as Buffer, false));
    child.on("error", () => { failure = "inspection_spawn_failed"; finish(); });
    child.on("close", code => {
      exitCode = code ?? undefined;
      if (!failure && code !== 0 && !options.allowNonzero) failure = "inspection_read_failed";
      // Kill the group even if its leader exited with pipe-inheriting children.
      void endProcessTree(child.pid, "SIGKILL").then(finish);
    });
    if (options.signal?.aborted) abort();
  });
}
