// Codex-native presentation only. Provider history, never these lines, decides workspace checks.
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";
import { optionalStepOf, type OptionalStep } from "../state/optional-steps.js";
import { simpleCommands, runsGitCommit, runsGitLanding, runsGitPush } from "./bash-command.js";
import { AgentActivity, namedAction, within, type LineAction, type NamedAction } from "./agent-activity.js";
import type { CodexMessage } from "./codex-work-rpc.js";
import type { OutputLine, OutputSource, PartialText } from "./session-output.js";
import type { SessionRecord, StepName } from "../state/records.js";

const SKILLS: Record<string, StepName> = { "implement-from-requirements": "Build", "deliverable-review": "Deliverable review", "test-hardening": "Test hardening", "refactor-pass": "Refactor pass" };
export const CODEX_CHILD_OUTPUT_NOTICE = "Subagent live output may be unavailable. Available saved child messages are loaded after the turn; this display is not complete conversation evidence.";

/** The real path of a file a command names, `~` expanded and resolved from the command's folder; the resolved path when it can't be read. */
function realPathOf(path: string, cwd: string): string {
  const expanded = path === "~" ? homedir() : path.startsWith("~/") ? resolve(homedir(), path.slice(2)) : path;
  const resolved = resolve(cwd, expanded);
  try { return realpathSync(resolved); } catch { return resolved; }
}

/** The command inside the shell Codex wraps it in, `bash -lc "npm test"` being `npm test`. */
function insideShell(command: string): string {
  const [shell, more] = simpleCommands(command);
  return shell && !more && shell.length === 3 && ["sh", "bash", "zsh"].includes(basename(shell[0]!)) && ["-c", "-lc"].includes(shell[1]!) ? shell[2]! : command;
}

/** What a Codex item does and to what, from the item as Codex gives it. */
function codexAction(item: Record<string, unknown>, folder: string | undefined): NamedAction {
  const type = String(item.type);
  const text = (value: unknown) => typeof value === "string" ? value : "";
  if (type === "commandExecution") return namedAction(type, { command: insideShell(text(item.command)) });
  if (type === "fileChange") {
    const paths = Array.isArray(item.changes) ? item.changes.flatMap(change => typeof change?.path === "string" ? [change.path as string] : []) : [];
    return { ...namedAction(type, {}), target: paths.map(path => folder ? within(folder, path) : path).join(", ") };
  }
  if (type === "mcpToolCall" || type === "dynamicToolCall") return { verb: text(item.tool) || type, target: text(item.server) || text(item.namespace) };
  if (type === "webSearch") return namedAction(type, { query: text(item.query) });
  return namedAction(type, { description: text(item.prompt).split("\n")[0] || text(item.agentPath) || text(item.tool) });
}

/** What an action that isn't a command gave back: a tool's answer or its error, or the change it made to each file. */
function codexResult(item: Record<string, unknown>): { text: string; failed: boolean } {
  const said = (value: unknown) => value && typeof value === "object" ? Object.values(value).flatMap(one => typeof (one as { message?: unknown } | null)?.message === "string" ? [(one as { message: string }).message] : []) : [];
  const texts = (value: unknown) => Array.isArray(value) ? value.flatMap(one => typeof one?.text === "string" ? [one.text as string] : []) : [];
  const result = item.result as { content?: unknown; structuredContent?: unknown } | null | undefined;
  const error = item.error as { message?: unknown } | null | undefined;
  const diffs = Array.isArray(item.changes) ? item.changes.flatMap(change => typeof change?.diff === "string" ? [change.diff as string] : []) : [];
  const content = texts(result?.content);
  const structured = !content.length && result?.structuredContent !== undefined && result.structuredContent !== null ? [JSON.stringify(result.structuredContent)] : [];
  // A search's words can arrive only once it is done, after the line that names it.
  const searched = item.type === "webSearch" && typeof item.query === "string" ? [item.query] : [];
  return { text: [...(typeof error?.message === "string" ? [error.message] : []), ...content, ...structured, ...texts(item.contentItems), ...diffs, ...searched, ...said(item.agentsStates)].join("\n"), failed: item.status === "failed" || item.status === "declined" || item.success === false };
}

export class CodexOutputReader {
  private readonly seen = new Set<string>();
  /** What the agent said last and is running, for the session's card. */
  readonly activity: AgentActivity;
  /** The action that started each child thread, so its lines fold under it. */
  private readonly startedBy = new Map<string, string>();
  /**
   * `askedToSkip`: the optional steps the phase was asked to skip. A skipped review starts only when
   * a child thread reads that skill's file, its reviewer; the parent's read starts nothing and is not
   * the last skill seen (Kiln Optional Implementation Steps, "Seeing a Step Run Anyway").
   * `mergesBack`: the phase's last step is its merge back, as SessionOutputReader has it.
   */
  constructor(readonly record: SessionRecord, private lineCount: number, previous: OutputLine[] = [], private readonly askedToSkip: readonly OptionalStep[] = [], private readonly mergesBack = false, private readonly folder?: string) {
    this.activity = new AgentActivity(previous);
    for (const line of previous) if (line.itemId) this.seen.add(`${line.threadId}:${line.turnId}:${line.itemId}:${line.source}`);
  }
  line(source: OutputSource, text: string, at: string, fields: Partial<OutputLine> = {}): OutputLine {
    return { line: ++this.lineCount, at, source, text, agentId: "codex", timestampSource: "arrival", ...fields };
  }
  start(name: StepName, at: string): void {
    if (!this.record.steps.some(step => step.name === name)) this.record.steps.push({ name, startedAt: at });
  }
  read(message: CodexMessage, at: string, timestampSource: "arrival" | "turn" | "recovery" = "arrival"): { lines: OutputLine[]; partial?: PartialText } {
    const read = this.linesOf(message, at, timestampSource);
    for (const line of read.lines) {
      this.activity.read(line);
      // Most items print nothing of their own, so their completion ends them.
      if (message.method === "item/completed" && line.source !== "subagent" && line.actionId !== undefined) this.activity.finish(line.actionId, at);
    }
    if (message.method === "turn/completed" && message.params?.threadId === this.record.conversation?.threadId) this.activity.endTurn();
    return read;
  }
  private linesOf(message: CodexMessage, at: string, timestampSource: "arrival" | "turn" | "recovery"): { lines: OutputLine[]; partial?: PartialText } {
    const p = message.params ?? {};
    const threadId = typeof p.threadId === "string" ? p.threadId : undefined;
    const turnId = typeof p.turnId === "string" ? p.turnId : undefined;
    const child = threadId !== undefined && threadId !== this.record.conversation?.threadId;
    const source: OutputSource = child ? "subagent" : "codex";
    if (message.method === "item/agentMessage/delta" && typeof p.delta === "string") return { lines: [], partial: { source, text: p.delta, ...(threadId ? { threadId } : {}), ...(typeof p.itemId === "string" ? { itemId: p.itemId } : {}) } };
    const item = p.item as Record<string, unknown> | undefined;
    const lines: OutputLine[] = [];
    // A child's line belongs to the parent's action that started the child.
    const under = ({ verb, target }: LineAction): LineAction => ({ ...(verb === undefined ? {} : { verb }), ...(target === undefined ? {} : { target }), ...(startedBy === undefined ? {} : { actionId: startedBy }) });
    const startedBy = child ? this.startedBy.get(threadId) : undefined;
    const add = (label: OutputSource, text: string, id?: string, action: LineAction = {}) => {
      const key = `${threadId}:${turnId}:${id}:${label}`;
      if (id && this.seen.has(key)) return;
      if (id) this.seen.add(key);
      lines.push(this.line(label, text, at, { ...(threadId ? { threadId } : {}), ...(turnId ? { turnId } : {}), ...(id ? { itemId: id } : {}), ...(child && this.record.conversation?.threadId ? { parentThreadId: this.record.conversation.threadId } : {}), timestampSource, ...(child ? under(action) : action) }));
    };
    if (message.id !== undefined && message.method) add("stderr", `Codex request ${message.method}: ${JSON.stringify(p)}`, `request-${message.id}`);
    if (message.method === "error") add("stderr", JSON.stringify(p));
    if (message.method === "guardianWarning") add("stderr", String(p.message ?? "Codex automatic review warning"));
    if (message.method === "item/autoApprovalReview/completed") add("tool", `Automatic review: ${JSON.stringify(p.review)}`, `review-${String(p.reviewId)}`);
    if (!item || !["item/started", "item/completed"].includes(message.method ?? "")) return { lines };
    const id = typeof item.id === "string" ? item.id : undefined;
    const complete = message.method === "item/completed";
    // An action's id is its item's within the turn, which is all Codex promises of one.
    const actionId = id === undefined ? undefined : `${turnId ?? ""}/${id}`;
    const belongs: LineAction = actionId === undefined ? {} : { actionId };
    const starts: LineAction = { ...belongs, ...codexAction(item, this.folder) };
    if (item.type === "agentMessage" && complete && typeof item.text === "string" && item.text) add(source, item.text, id);
    else if (item.type === "commandExecution") {
      const command = typeof item.command === "string" ? item.command : "Command input unavailable";
      const newCommand = !id || !this.seen.has(`${threadId}:${turnId}:${id}-start:${child ? "subagent" : "tool"}`);
      add(child ? "subagent" : "tool", command, id && `${id}-start`, starts);
      // A child's sign keeps the time Codex recorded on its command when the history gives it (AC-SHOW-02).
      const commandAt = timestampSource !== "arrival" && typeof item.startedAtMs === "number" ? new Date(item.startedAtMs).toISOString() : at;
      if (newCommand) this.command(command, typeof item.cwd === "string" ? item.cwd : undefined, child ? commandAt : at, child);
      if (complete) add(child ? "subagent" : item.exitCode === 0 ? "out" : "stderr", `${String(item.aggregatedOutput ?? "")}\nCommand ${String(item.status)}; exit ${String(item.exitCode ?? "unknown")}`, id, belongs);
    } else if (["fileChange", "mcpToolCall", "dynamicToolCall", "collabAgentToolCall", "subAgentActivity", "webSearch"].includes(String(item.type))) {
      if (!child && actionId !== undefined) for (const thread of [...Array.isArray(item.receiverThreadIds) ? item.receiverThreadIds : [], item.agentThreadId]) {
        if (typeof thread === "string" && !this.startedBy.has(thread)) this.startedBy.set(thread, actionId);
      }
      // The first line of an action names it, whichever of the two Codex sent.
      const label = child ? "subagent" : "tool";
      const saved = (stage: "start" | "complete") => this.seen.has(`${threadId}:${turnId}:${id}-${stage}:${label}`);
      // A session saved before a completion was read as the action's result has it as a line of its own.
      const before = complete && id !== undefined && saved("complete");
      if (!complete || !id || !saved("start")) add(label, `${String(item.type)}: ${JSON.stringify(item)}`, id && `${id}-${complete ? "complete" : "start"}`, starts);
      if (complete && !before) {
        const { text, failed } = codexResult(item);
        if (!child) add(failed ? "stderr" : "out", text, id && `${id}-result`, belongs);
        else if (text) add("subagent", text, id && `${id}-result`, belongs);
      }
    }
    return { lines };
  }
  private command(command: string, cwd: string | undefined, at: string, child = false): void {
    // Only direct literal reads of a resolved installed skill count; a mention in prose,
    // a grep, or an echoed command cannot advance a step. Nested shells remain unobserved.
    let decoded = command;
    let commands = simpleCommands(command);
    if (commands.length === 1) {
      const shell = commands[0]!;
      if (["sh", "bash", "zsh"].includes(basename(shell[0] ?? "")) && ["-c", "-lc"].includes(shell[1] ?? "") && shell.length === 3) { decoded = shell[2]!; commands = simpleCommands(decoded); }
    }
    for (const words of commands) {
      if (!["cat", "head", "sed"].includes(words[0] ?? "")) continue;
      const path = words.at(-1);
      if (!path || !cwd) continue;
      // A skill's file is matched by real path: sessions reach it through links and `~` paths too.
      const read = realPathOf(path, cwd);
      const skill = this.record.codex?.launchIntent.skills.find(skill => read === skill.path || read === realPathOf(skill.path, cwd));
      const step = skill && SKILLS[skill.name.slice(skill.name.lastIndexOf(":") + 1)];
      if (!step) continue;
      const optional = optionalStepOf(step);
      const awaitsSign = (step === "Deliverable review" || step === "Test hardening") && optional !== undefined && this.askedToSkip.includes(optional);
      // A child's read is the reviewer's sign, counted only for a review the phase was asked to skip; a parent's read of that review starts nothing.
      if (child !== awaitsSign) continue;
      this.start(step, at); this.record.lastSkill = { name: basename(resolve(skill.path, "..")), at };
    }
    if (child) return;
    if (runsGitCommit(decoded)) this.start("Commit", at);
    if (runsGitPush(decoded) || this.mergesBack && this.record.steps.some(step => step.name === "Commit") && runsGitLanding(decoded)) this.start("Push", at);
  }
}
