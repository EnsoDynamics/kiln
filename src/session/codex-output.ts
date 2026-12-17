// Codex-native presentation only. Provider history, never these lines, decides workspace checks.
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";
import { optionalStepOf, type OptionalStep } from "../state/optional-steps.js";
import { simpleCommands, runsGitCommit, runsGitLanding, runsGitPush } from "./bash-command.js";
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

export class CodexOutputReader {
  private readonly seen = new Set<string>();
  /**
   * `askedToSkip`: the optional steps the phase was asked to skip. A skipped review starts only when
   * a child thread reads that skill's file, its reviewer; the parent's read starts nothing and is not
   * the last skill seen (Kiln Optional Implementation Steps, "Seeing a Step Run Anyway").
   * `mergesBack`: the phase's last step is its merge back, as SessionOutputReader has it.
   */
  constructor(readonly record: SessionRecord, private lineCount: number, previous: OutputLine[] = [], private readonly askedToSkip: readonly OptionalStep[] = [], private readonly mergesBack = false) {
    for (const line of previous) if (line.itemId) this.seen.add(`${line.threadId}:${line.turnId}:${line.itemId}:${line.source}`);
  }
  line(source: OutputSource, text: string, at: string, fields: Partial<OutputLine> = {}): OutputLine {
    return { line: ++this.lineCount, at, source, text, agentId: "codex", timestampSource: "arrival", ...fields };
  }
  start(name: StepName, at: string): void {
    if (!this.record.steps.some(step => step.name === name)) this.record.steps.push({ name, startedAt: at });
  }
  read(message: CodexMessage, at: string, timestampSource: "arrival" | "turn" | "recovery" = "arrival"): { lines: OutputLine[]; partial?: PartialText } {
    const p = message.params ?? {};
    const threadId = typeof p.threadId === "string" ? p.threadId : undefined;
    const turnId = typeof p.turnId === "string" ? p.turnId : undefined;
    const child = threadId !== undefined && threadId !== this.record.conversation?.threadId;
    const source: OutputSource = child ? "subagent" : "codex";
    if (message.method === "item/agentMessage/delta" && typeof p.delta === "string") return { lines: [], partial: { source, text: p.delta, ...(threadId ? { threadId } : {}), ...(typeof p.itemId === "string" ? { itemId: p.itemId } : {}) } };
    const item = p.item as Record<string, unknown> | undefined;
    const lines: OutputLine[] = [];
    const add = (label: OutputSource, text: string, id?: string) => {
      const key = `${threadId}:${turnId}:${id}:${label}`;
      if (id && this.seen.has(key)) return;
      if (id) this.seen.add(key);
      lines.push(this.line(label, text, at, { ...(threadId ? { threadId } : {}), ...(turnId ? { turnId } : {}), ...(id ? { itemId: id } : {}), ...(child && this.record.conversation?.threadId ? { parentThreadId: this.record.conversation.threadId } : {}), timestampSource }));
    };
    if (message.id !== undefined && message.method) add("stderr", `Codex request ${message.method}: ${JSON.stringify(p)}`, `request-${message.id}`);
    if (message.method === "error") add("stderr", JSON.stringify(p));
    if (message.method === "guardianWarning") add("stderr", String(p.message ?? "Codex automatic review warning"));
    if (message.method === "item/autoApprovalReview/completed") add("tool", `Automatic review: ${JSON.stringify(p.review)}`, `review-${String(p.reviewId)}`);
    if (!item || !["item/started", "item/completed"].includes(message.method ?? "")) return { lines };
    const id = typeof item.id === "string" ? item.id : undefined;
    const complete = message.method === "item/completed";
    if (item.type === "agentMessage" && complete && typeof item.text === "string" && item.text) add(source, item.text, id);
    else if (item.type === "commandExecution") {
      const command = typeof item.command === "string" ? item.command : "Command input unavailable";
      const newCommand = !id || !this.seen.has(`${threadId}:${turnId}:${id}-start:${child ? "subagent" : "tool"}`);
      add(child ? "subagent" : "tool", command, id && `${id}-start`);
      // A child's sign keeps the time Codex recorded on its command when the history gives it (AC-SHOW-02).
      const commandAt = timestampSource !== "arrival" && typeof item.startedAtMs === "number" ? new Date(item.startedAtMs).toISOString() : at;
      if (newCommand) this.command(command, typeof item.cwd === "string" ? item.cwd : undefined, child ? commandAt : at, child);
      if (complete) add(child ? "subagent" : item.exitCode === 0 ? "out" : "stderr", `${String(item.aggregatedOutput ?? "")}\nCommand ${String(item.status)}; exit ${String(item.exitCode ?? "unknown")}`, id);
    } else if (["fileChange", "mcpToolCall", "dynamicToolCall", "collabAgentToolCall", "subAgentActivity"].includes(String(item.type))) {
      add(child ? "subagent" : "tool", `${String(item.type)}: ${JSON.stringify(item)}`, id && `${id}-${complete ? "complete" : "start"}`);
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
