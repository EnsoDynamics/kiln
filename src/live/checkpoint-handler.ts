import { readFileSync } from "node:fs";
import { recordHookFailure, recordStop, settlementFacts, settleSeenResults, withGate } from "./gate.js";
import { operationLabel } from "./operation-label.js";
import { hookInputProblem } from "./hook-contract.js";
const checkpointText = () => readFileSync(new URL("../../prompts/takeover-checkpoint.txt", import.meta.url), "utf8").trim();
/**
 * Claude Code hands every tool result to the hook, so a `PostToolBatch` that read three screenshots
 * is a few MiB. Input past this bound is still read to the end, then handled as input Kiln doesn't
 * recognise: the tool proceeds without a hold and still fails closed with one.
 */
const HOOK_INPUT_LIMIT = 64 * 1024 * 1024;

/** Handle one serialized event against its durable gate. No state carries over to the next call. */
export async function runCheckpoint(directory: string | undefined, input: AsyncIterable<Buffer> | Iterable<Buffer>) {
  let hookEvent: string | undefined;
  try {
    if (!directory) throw new Error("Missing attempt gate.");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of input) { size += chunk.length; if (size <= HOOK_INPUT_LIMIT) chunks.push(chunk); }
    let event: unknown;
    if (size <= HOOK_INPUT_LIMIT) try { event = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { event = undefined; }
    chunks.length = 0;
    const oversized = size > HOOK_INPUT_LIMIT ? `hook input was larger than ${HOOK_INPUT_LIMIT / 1024 / 1024} MiB` : undefined;
    if (event && typeof event === "object" && typeof (event as Record<string, unknown>).hook_event_name === "string") hookEvent = (event as Record<string, unknown>).hook_event_name as string;
    const answer = await withGate(directory, state => {
      const fields = (event && typeof event === "object" ? event : {}) as Record<string, unknown>;
      // A conversation Kiln can identify that isn't this attempt's is refused, whatever its form.
      if (typeof fields.session_id === "string" && fields.session_id !== state.target.providerSessionId) throw new Error("Hook conversation does not match its attempt.");
      const now = new Date().toISOString(); state.observedAt = now;
      // Input Kiln doesn't recognise turns takeover off (the engine reads the gate). Without a hold
      // the tool proceeds, so the run keeps working; with one, it still fails closed and denies.
      const problem = oversized ?? hookInputProblem(event, state);
      if (problem) {
        if (!state.contract) { state.contract = { state: "unrecognised", detail: problem, at: now }; settleSeenResults(state); }
        if (state.held) { recordStop(state, "deny", now); return { failure: `Kiln checkpoint unavailable: ${problem}` }; }
        return { output: {} };
      }
      const kind = fields.hook_event_name;
      const id = fields.tool_use_id as string;
      if (kind === "PreToolUse") {
        if (state.held) { recordStop(state, "deny", now); return { output: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: checkpointText() } } }; }
        // The label is for display only: a missing or unexpected tool_input gives the bare tool name.
        state.operations[id] ??= { name: fields.tool_name as string, admittedAt: now, label: operationLabel(fields.tool_name as string, fields.tool_input), ...(typeof fields.agent_id === "string" ? { agentId: fields.agent_id } : {}), ...(typeof fields.parent_tool_use_id === "string" ? { parentId: fields.parent_tool_use_id } : {}) };
      }
      if (kind === "PostToolUse" || kind === "PostToolUseFailure") {
        state.operations[id]!.hookSettled = true;
        // Only what settlement reads is kept: a whole tool result, such as an image, would grow the gate every hook rewrites.
        const facts = settlementFacts(fields.tool_response);
        if (facts) state.operations[id]!.response = facts; else delete state.operations[id]!.response;
        // Subagent contexts may not forward ordinary tool results to the parent.
        // The post hook carries its completed response and is durable evidence in that context.
        if (typeof fields.agent_id === "string") state.operations[id]!.settled = true;
      }
      if (kind === "PostToolBatch" && state.held) {
        state.checkpoint = now; recordStop(state, "yield", now);
        return { output: { continue: false, stopReason: checkpointText() } };
      }
      return { output: {} };
    });
    if ("failure" in answer) return fail(answer.failure);
    return { status: 0, stdout: `${JSON.stringify(answer.output)}\n`, stderr: "" };
  } catch (e) {
    return fail(`Kiln checkpoint unavailable: ${(e as Error).message}`);
  }

  /** Claude Code shows the reason only in its own transcript; the attempt's record lets Kiln say why the session stopped. */
  function fail(reason: string) {
    if (directory) recordHookFailure(directory, { at: new Date().toISOString(), ...(hookEvent ? { event: hookEvent } : {}), reason });
    return { status: 2, stdout: "", stderr: `${reason}\n` };
  }
}
