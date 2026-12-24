// Turns a session's stream-json events into Kiln's output lines and progress steps
// (technical design, "Output and progress"). Everything here is derived from the saved events,
// so it can be rebuilt from `events.jsonl`; nothing is interpreted beyond what the table gives.

import { STEP_NAMES, stepLabel, type StepName, type StepStart } from "../state/records.js";
import { runsGitCommit, runsGitLanding, runsGitPush } from "./bash-command.js";
import { toolMainInput } from "./tool-main-input.js";
import { isModelResponse } from "./run-verdict.js";
import { AgentActivity, namedAction, type LineAction } from "./agent-activity.js";
import { optionalStepOf, type OptionalStep } from "../state/optional-steps.js";

/**
 * The records a stop page's excerpt is cut from: the last ten, and before them the session's last
 * message when none of the ten is one, so the excerpt says what the session was doing and not
 * only what its last tool printed.
 *
 *   stopExcerpt(lines) // [{ source: "claude", text: "Now capturing the screens…" }, …the last ten records]
 */
export function stopExcerpt(lines: OutputLine[]): OutputLine[] {
  const tail = lines.slice(-10);
  const isMessage = (line: OutputLine) => (line.source === "claude" || line.source === "codex" || line.source === "cursor" || line.source === "antigravity") && line.text.trim() !== "";
  if (tail.some(isMessage)) return tail;
  const message = lines.slice(0, -10).findLast(isMessage);
  return message ? [message, ...tail] : tail;
}

export type OutputSource = "claude" | "codex" | "cursor" | "antigravity" | "tool" | "out" | "skill" | "reviewer" | "subagent" | "stderr" | "exit";

export interface OutputLine {
  line: number;
  at: string;
  source: OutputSource;
  text: string;
  agentId?: "claude_code" | "codex";
  threadId?: string;
  turnId?: string;
  itemId?: string;
  parentThreadId?: string;
  role?: string;
  timestampSource?: "arrival" | "turn" | "recovery";
  /** The action this line starts, or belongs to: what it printed, or what the subagent it started did. */
  actionId?: string;
  /** On the line that starts an action: what it does and to what, `Run` and `npm test`. */
  verb?: string;
  target?: string;
}

/** A piece of text a session is writing, before its finished line arrives. */
export interface PartialText {
  source: "claude" | "codex" | "reviewer" | "subagent";
  text: string;
  threadId?: string;
  itemId?: string;
}

/** A stream-json event as Claude Code writes it; only the fields Kiln reads are typed. */
export interface StreamEvent {
  type?: string;
  subtype?: string;
  session_id?: string;
  parent_tool_use_id?: string | null;
  model?: string;
  permissionMode?: string;
  claude_code_version?: string;
  message?: { model?: string; content?: unknown };
  result?: string;
  is_error?: boolean;
  tool_name?: string;
  [key: string]: unknown;
}

interface ContentBlock {
  type?: string;
  text?: string;
  name?: string;
  id?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
}

const STEP_SKILLS: Record<string, StepName> = {
  "implement-from-requirements": "Build",
  "deliverable-review": "Deliverable review",
  "test-hardening": "Test hardening",
  "refactor-pass": "Refactor pass",
};

/**
 * The sign that a review step runs in full (Kiln Optional Implementation Steps, "Seeing a Step Run
 * Anyway"): its reviewer subagent is sent to that skill's own file. Opening the skill for other work
 * sends none there.
 */
const REVIEW_SIGNS: Partial<Record<StepName, RegExp>> = {
  "Deliverable review": /deliverable-review[\\/]SKILL\.md/,
  "Test hardening": /test-hardening[\\/]SKILL\.md/,
};

/** A Skill name matches on the part after its last colon: `enso-method:refactor-pass` is `refactor-pass`. */
export function bareSkillName(name: string): string {
  return name.slice(name.lastIndexOf(":") + 1);
}

/** The current step: the highest started step in plan order. */
export function currentStep(steps: StepStart[]): StepName | undefined {
  let current: StepName | undefined;
  for (const name of STEP_NAMES) if (steps.some((step) => step.name === name)) current = name;
  return current;
}

/** Every step with its state, in order and by the name it is shown by: started steps below the current one are finished. `mergesBack`: the phase works on a branch of its own. */
export function stepStates(steps: StepStart[], agentId?: string, mergesBack = false): { name: string; state: "finished" | "current" | "unreached" | "observed" | "unobserved"; startedAt?: string }[] {
  const current = currentStep(steps);
  const currentIndex = current === undefined ? -1 : STEP_NAMES.indexOf(current);
  return STEP_NAMES.map((stored, index) => {
    const name = stepLabel(stored, mergesBack);
    const start = steps.find((step) => step.name === stored);
    if (agentId === "codex") return { name, state: start ? "observed" as const : "unobserved" as const, ...(start ? { startedAt: start.startedAt } : {}) };
    if (!start) return { name, state: "unreached" as const };
    return { name, state: index === currentIndex ? ("current" as const) : ("finished" as const), startedAt: start.startedAt };
  });
}

/**
 * Reads one session's events in arrival order. Feed it every saved event of the session, all
 * runs together, and it gives each event's output lines, numbered per session.
 *
 *   const reader = new SessionOutputReader();
 *   const lines = reader.readEvent(event, at);
 *   reader.steps  // the progress steps seen so far
 */
export class SessionOutputReader {
  steps: StepStart[] = [];
  lastSkill: { name: string; at: string } | undefined;
  lineCount = 0;
  /** Top-level Agent calls made during Deliverable review, so their subagent's lines are the reviewer's. */
  private readonly reviewerCalls = new Set<string>();
  /** Reviewer calls with no tool_result yet. */
  private readonly openReviewerCalls = new Set<string>();
  private readonly skillCalls = new Set<string>();
  /** When each `git commit` was seen, for Test & commit's start at a push (Kiln Phase Progress Steps AC-PROG-01). */
  private readonly commitTimes: string[] = [];
  /** The test-hardening skill was called, whether or not its step started: a commit after it starts Test & commit (AC-PROG-01). */
  private testHardeningCalled = false;
  /** What the agent said last and is running, for the session's card. */
  activity = new AgentActivity();

  /**
   * `phaseSteps` false keeps the first-commit rule for sessions that aren't implementation phases,
   * such as audits, whose Commit and Push lines record what they saw (Kiln Phase Progress Steps, Out of Scope).
   */
  /**
   * `askedToSkip`: the optional steps the phase was asked to skip. A skipped review's skill opening
   * starts nothing; only its reviewer being sent to the skill's file does (Kiln Optional
   * Implementation Steps AC-SHOW-02, AC-SHOW-05).
   *
   * `mergesBack`: the phase works on a branch of its own, so its last step is its merge back, which
   * starts at the first rebase, merge, pull or push after its Commit (Kiln Parallel Phases).
   *
   * `folder`: where the session works, so a path inside it is shown from there.
   */
  constructor(startLine = 0, private readonly options: { phaseSteps?: boolean; askedToSkip?: readonly OptionalStep[]; mergesBack?: boolean; folder?: string } = {}) {
    this.lineCount = startLine;
  }

  /** True while Deliverable review is the current step and a reviewer it started hasn't finished. */
  get reviewerWorking(): boolean {
    return currentStep(this.steps) === "Deliverable review" && this.openReviewerCalls.size > 0;
  }

  /**
   * Restores the commits an earlier run of the session made, from its saved output lines, so a
   * push in this run can start Test & commit back at them (Kiln Phase Progress Steps AC-PROG-01).
   *
   *   reader.restoreCommits(savedLines)  // each top-level `Bash git commit …` line's time
   */
  restoreCommits(lines: OutputLine[]): void {
    for (const line of lines) {
      if (line.source === "tool" && line.text.startsWith("Bash ") && runsGitCommit(line.text.slice(5))) this.commitTimes.push(line.at);
      if (line.source === "skill" && bareSkillName(line.text.replace(/^Skill /, "")) === "test-hardening") this.testHardeningCalled = true;
    }
  }

  readEvent(event: StreamEvent, at: string): OutputLine[] {
    // A new run starts with init, and a turn ends with its result: a call still open then never returns.
    if ((event.type === "system" && event.subtype === "init") || event.type === "result") this.activity.endTurn();
    const lines = this.linesOf(event, at);
    for (const line of lines) this.activity.read(line);
    return lines;
  }

  private linesOf(event: StreamEvent, at: string): OutputLine[] {
    const lines: OutputLine[] = [];
    const add = (source: OutputSource, text: string, action: LineAction = {}) => lines.push({ line: ++this.lineCount, at, source, text, ...action });
    const parent = event.parent_tool_use_id ?? undefined;

    if (event.type === "permission_denied" || (event.type === "system" && event.subtype === "permission_denied")) {
      add("tool", `denied ${String(event.tool_name ?? event.tool ?? "")}`.trim());
      return lines;
    }
    if (event.type === "assistant") {
      for (const block of contentBlocks(event)) {
        if (parent !== undefined) {
          const source = this.reviewerCalls.has(parent) ? "reviewer" : "subagent";
          const under = { actionId: parent };
          if (block.type === "text" && block.text) add(source, block.text, under);
          else if (block.type === "tool_use" && block.name === "SubagentHandback") add(source, String(block.input?.message ?? ""), under);
          else if (block.type === "tool_use") add(source, toolLineText(block), { ...under, ...this.named(block) });
          continue;
        }
        if (block.type === "text" && block.text) add(isModelResponse(event) ? "claude" : "stderr", block.text); // Claude Code's own notices, a used-up limit's and an API error's, are nothing the agent said (Kiln Follow Your Run UI AC-NOW-01).
        else if (block.type === "tool_use") this.readTopLevelToolCall(block, at, add);
      }
      return lines;
    }
    if (event.type === "user" && parent === undefined) {
      for (const block of contentBlocks(event)) {
        if (block.type !== "tool_result") continue;
        if (block.tool_use_id !== undefined) {
          this.openReviewerCalls.delete(block.tool_use_id);
          if (this.skillCalls.has(block.tool_use_id)) continue;
        }
        add(block.is_error ? "stderr" : "out", toolResultText(block.content), block.tool_use_id === undefined ? {} : { actionId: block.tool_use_id });
      }
    }
    return lines;
  }

  /**
   * The text a partial-message delta adds, labeled as its finished line will be: a text delta
   * only; tool input, thinking and every other delta give none.
   */
  partialText(event: StreamEvent): PartialText | undefined {
    const inner = event.event as { type?: string; delta?: { type?: string; text?: unknown } } | undefined;
    if (inner?.type !== "content_block_delta" || inner.delta?.type !== "text_delta" || typeof inner.delta.text !== "string" || inner.delta.text === "") return undefined;
    const parent = event.parent_tool_use_id ?? undefined;
    const source = parent === undefined ? "claude" : this.reviewerCalls.has(parent) ? "reviewer" : "subagent";
    return { source, text: inner.delta.text };
  }

  stderrLines(text: string, at: string): OutputLine[] {
    return text
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "")
      .map((line) => ({ line: ++this.lineCount, at, source: "stderr" as const, text: line }));
  }

  /** A line Kiln writes itself, such as `Couldn't start claude in …`. */
  kilnLine(source: OutputSource, text: string, at: string): OutputLine {
    return { line: ++this.lineCount, at, source, text };
  }

  exitLine(exitCode: number | null, signal: string | null, at: string): OutputLine {
    const text = exitCode !== null ? `Process exited with code ${exitCode}` : `Process ended by ${signal ?? "an unknown signal"}`;
    return { line: ++this.lineCount, at, source: "exit", text };
  }

  private readTopLevelToolCall(block: ContentBlock, at: string, add: (source: OutputSource, text: string, action?: LineAction) => void): void {
    const name = block.name ?? "";
    const action: LineAction = { ...(block.id ? { actionId: block.id } : {}), ...this.named(block) };
    if (name === "Skill") {
      const skill = String(block.input?.skill ?? "");
      if (block.id) this.skillCalls.add(block.id);
      add("skill", `Skill ${skill}`, action);
      if (bareSkillName(skill) === "test-hardening") this.testHardeningCalled = true;
      const step = STEP_SKILLS[bareSkillName(skill)];
      // In a phase asked to skip a review, its skill opening starts nothing and is not the last skill seen (AC-SHOW-05).
      if (step && this.awaitsSign(step)) return;
      this.lastSkill = { name: bareSkillName(skill), at };
      if (step) this.startStep(step, at);
      return;
    }
    if (name === "Agent" || name === "Task") {
      // A reviewer sent to a skipped review's own skill file is that review run anyway; it starts before the call is judged, so the reviewer's lines are tagged as the reviewer's.
      const prompt = `${String(block.input?.prompt ?? "")}\n${String(block.input?.description ?? "")}`;
      for (const [step, sign] of Object.entries(REVIEW_SIGNS) as [StepName, RegExp][]) {
        if (!this.awaitsSign(step) || this.started(step) || !sign.test(prompt)) continue;
        this.startStep(step, at);
        this.lastSkill = { name: step === "Deliverable review" ? "deliverable-review" : "test-hardening", at };
      }
      if (block.id && currentStep(this.steps) === "Deliverable review") {
        this.reviewerCalls.add(block.id);
        this.openReviewerCalls.add(block.id);
      }
    }
    if (name === "Bash") {
      const command = String(block.input?.command ?? "");
      if (runsGitCommit(command)) this.sawCommit(at);
      if (runsGitPush(command)) this.sawPush(at);
      else if (this.options.mergesBack && this.started("Commit") && runsGitLanding(command)) this.startStep("Push", at);
    }
    add("tool", toolLineText(block), action);
  }

  private named(block: ContentBlock): LineAction {
    return namedAction(block.name ?? "tool", block.input, this.options.folder);
  }

  /**
   * A commit starts Test & commit only once Test hardening has started: earlier commits are work
   * in progress and belong to the step they were made in (Kiln Phase Progress Steps AC-PROG-01).
   */
  private sawCommit(at: string): void {
    this.commitTimes.push(at);
    if (this.options.phaseSteps === false || this.started("Test hardening") || this.testHardeningCalled) this.startStep("Commit", at);
  }

  /**
   * A push starts Push once Test & commit has started. Where it hasn't, it starts back at the
   * first commit after the last of Build, Deliverable review and Test hardening that started, or
   * else at the latest commit, so a session that hardened without the skill still reaches it.
   */
  private sawPush(at: string): void {
    if (!this.started("Commit")) {
      const after = this.steps.filter((step) => step.name === "Build" || step.name === "Deliverable review" || step.name === "Test hardening").map((step) => step.startedAt).sort().at(-1);
      const first = this.commitTimes.find((time) => after === undefined || time >= after) ?? this.commitTimes.at(-1);
      if (first !== undefined) this.startStep("Commit", first);
    }
    if (this.started("Commit")) this.startStep("Push", at);
  }

  /** A review step the phase was asked to skip, which only its reviewer sign starts. */
  private awaitsSign(step: StepName): boolean {
    const optional = optionalStepOf(step);
    return REVIEW_SIGNS[step] !== undefined && optional !== undefined && (this.options.askedToSkip ?? []).includes(optional);
  }

  private started(name: StepName): boolean {
    return this.steps.some((step) => step.name === name);
  }

  /**
   * Steps stay in the order they started: Test & commit can start back at an earlier commit. Steps
   * whose lines were read in the same millisecond keep plan order.
   */
  private startStep(name: StepName, at: string): void {
    if (this.started(name)) return;
    this.steps.push({ name, startedAt: at });
    this.steps.sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : STEP_NAMES.indexOf(a.name) - STEP_NAMES.indexOf(b.name)));
  }
}

function contentBlocks(event: StreamEvent): ContentBlock[] {
  const content = event.message?.content;
  return Array.isArray(content) ? (content as ContentBlock[]) : [];
}

/** A tool call's line: the tool name and its main input, `Bash git status`, `Read src/returns/models.py`. */
export function toolLineText(block: { name?: string; input?: Record<string, unknown> }): string {
  const main = toolMainInput(block.input);
  return main ? `${block.name ?? "tool"} ${main}` : (block.name ?? "tool");
}

/** Preserve tool output for the viewer; only strip the exit-code wrapper and outer blank lines. */
export function toolResultText(content: unknown): string {
  let text: string;
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    text = content
      .flatMap((part: { type?: string; text?: string }) => (part.type === "text" && typeof part.text === "string" ? [part.text] : []))
      .join("\n");
  } else text = "";
  const lines = text.split(/\r?\n/);
  if (/^Exit code -?\d+\s*$/.test(lines[0] ?? "")) lines.shift();
  const first = lines.findIndex((line) => line.trim() !== "");
  if (first === -1) return "";
  const last = lines.findLastIndex((line) => line.trim() !== "");
  return lines.slice(first, last + 1).join("\n");
}

/** True for an event that only feeds the live view and isn't saved: a partial-message delta. */
export function isPartialDelta(event: StreamEvent): boolean {
  return event.type === "stream_event";
}
