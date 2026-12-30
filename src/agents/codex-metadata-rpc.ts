// Private, metadata-only JSONL transport. The allowlist makes starting a work turn impossible.
import { AGENT_NAMES } from "../state/agent-ids.js";
import { onJsonLines } from "../platform/json-lines.js";
import { endProcessTree, spawnPiped } from "../platform/helper-process.js";
import { refusesRequest } from "../session/codex-work-rpc.js";

type MetadataAgent = "codex" | "cursor";
const METHODS = new Set(["initialize", "model/list", "account/read", "account/rateLimits/read", "skills/list", "configRequirements/read", "config/read", "windowsSandbox/readiness"]);

/** The agent's program never gave the answer: it couldn't start, ended, lost its connection, ran out of time or reported an error of its own. It refused nothing, so the same read may be answered later. */
export class MetadataUnanswered extends Error {}

/** An error the program answered a read with: a refusal keeps its own message, and any other refused nothing. */
function answeredError(agentId: MetadataAgent, detail: unknown): Error {
  const message = (detail as { message?: unknown } | null)?.message;
  const said = typeof message === "string" && message.trim() ? message.trim() : JSON.stringify(detail);
  // Cursor CLI words a sign-in it wants in more ways than Codex, as `inspect` in cursor-catalog.ts reads them.
  if (refusesRequest(detail) || agentId === "cursor" && /sign[ -]?in|log[ -]?in|unauthenticated/i.test(said)) {
    return new Error(agentId === "cursor" ? "Grok Build refused the model catalog request. Check the active team, then press Refresh in the Accounts card." : `Codex ${JSON.stringify(detail)}`);
  }
  return new MetadataUnanswered(agentId === "cursor" ? `Cannot read the Grok Build model catalog: Grok Build answered with an error, ${said}. Press Refresh in the Accounts card or update Grok Build.` : `Codex answered with an error: ${said}`);
}

export class MetadataRpc {
  private child;
  private sequence = 0;
  private failure: Error | undefined;
  private closed = false;
  private pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  private readonly deadline;
  private readonly timer;
  private readonly abort;
  constructor(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal | undefined, timeoutMs: number, args: string[], private agentId: MetadataAgent, private methods: ReadonlySet<string>) {
    const provider = AGENT_NAMES[agentId];
    this.deadline = Date.now() + timeoutMs;
    const unstarted = () => new MetadataUnanswered(`Could not start ${provider}. Check its installation in a terminal.`);
    try { this.child = spawnPiped(executable, args, { cwd, env, stdin: "pipe" }); } catch { throw unstarted(); }
    this.timer = setTimeout(() => this.fail(new MetadataUnanswered(`${provider} metadata timed out.`)), timeoutMs);
    this.abort = () => this.fail(new Error("Kiln is stopping."));
    signal?.addEventListener("abort", this.abort, { once: true });
    if (signal?.aborted) this.abort();
    this.signal = signal;
    let bytes = 0;
    this.child.stdout.on("data", (data: Buffer) => { bytes += data.length; if (bytes > (agentId === "cursor" ? 64 : 16) * 1024 * 1024) this.fail(new Error(`${provider} metadata exceeds the bounded response size.`)); });
    onJsonLines(this.child.stdout, (line) => {
      try {
        const message = JSON.parse(line) as { id?: number; method?: string; result?: unknown; error?: unknown };
        if (message.method && message.id !== undefined) {
          this.child.stdin!.write(JSON.stringify({ id: message.id, error: { code: -32601, message: "Kiln metadata cannot answer human requests." } }) + "\n");
          this.fail(new Error(`${provider} metadata requested ${message.method}; use ${provider} in a terminal to resolve it.`));
        } else if (message.id !== undefined) {
          const pending = this.pending.get(message.id);
          this.pending.delete(message.id);
          if (message.error) pending?.reject(answeredError(agentId, message.error));
          else pending?.resolve(message.result);
        }
      } catch { this.fail(new Error(`${provider} returned malformed metadata.`)); }
    });
    // Drain stderr without exposing authentication or personal payloads in diagnostics.
    this.child.stderr.resume();
    this.child.stdin!.on("error", () => this.fail(new MetadataUnanswered(`${provider} metadata input disconnected.`)));
    this.child.stdout.on("error", () => this.fail(new MetadataUnanswered(`${provider} metadata output disconnected.`)));
    this.child.on("close", () => { this.closed = true; });
    this.child.on("error", () => this.fail(unstarted()));
    this.child.on("exit", (code) => this.fail(new MetadataUnanswered(`${provider} metadata process exited (${code}).`)));
  }
  private signal: AbortSignal | undefined;
  private fail(error: Error): void {
    this.failure ??= error;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
    void endProcessTree(this.child.pid, "SIGTERM");
  }
  async call<T>(method: string, params: unknown = {}): Promise<T> {
    if (!this.methods.has(method)) throw new Error(`Work dispatch unavailable: ${method}.`);
    if (this.failure) throw this.failure;
    if (Date.now() >= this.deadline) throw new MetadataUnanswered(`${AGENT_NAMES[this.agentId]} metadata deadline exceeded.`);
    const id = ++this.sequence;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as T), reject });
      this.child.stdin!.write(JSON.stringify({ ...(this.agentId === "cursor" ? { jsonrpc: "2.0" } : {}), id, method, params }) + "\n", (error) => { if (error) this.fail(new MetadataUnanswered(`${AGENT_NAMES[this.agentId]} metadata input disconnected.`)); });
    });
  }
  protected notifyInitialized(): void {
    this.child.stdin!.write(JSON.stringify({ method: "initialized" }) + "\n");
  }
  async close(): Promise<void> {
    clearTimeout(this.timer);
    this.signal?.removeEventListener("abort", this.abort);
    if (this.closed) return;
    const exited = new Promise<void>((resolve) => this.child.once("close", () => resolve()));
    this.child.stdin!.end();
    const terminate = setTimeout(() => void endProcessTree(this.child.pid, "SIGTERM"), 500);
    const force = setTimeout(() => void endProcessTree(this.child.pid, "SIGKILL"), 1500);
    await exited;
    clearTimeout(terminate); clearTimeout(force);
  }
}

export class CodexMetadataRpc extends MetadataRpc {
  constructor(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal?: AbortSignal, timeoutMs = 30_000, args = ["app-server", "--listen", "stdio://"]) {
    super(executable, cwd, env, signal, timeoutMs, args, "codex", METHODS);
  }
  async initialize(): Promise<void> {
    await this.call("initialize", { clientInfo: { name: "kiln", version: "1.0.0" }, capabilities: { experimentalApi: true } });
    this.notifyInitialized();
  }
}
