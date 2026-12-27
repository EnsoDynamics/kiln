// Whether a run that exited was cut off by a sleep (technical design, "Interruptions, sleep and
// resume"). Kiln decides this from its own record, never from what the session said: a sleep
// recorded on the run, and no model response on that run after the latest such sleep was
// detected. Both facts belong to the one run, never to the session as a whole.

import type { SessionRecord, SessionRun } from "../state/records.js";
import { withoutQuotaNotice } from "./antigravity-quota.js";
import { UNREAD_QUESTION } from "./session-question.js";
import type { StreamEvent } from "./session-output.js";

/** One line of `events.jsonl`: the event exactly as received, stamped with its arrival. */
export interface SavedEvent {
  at: string;
  event: StreamEvent;
}

/**
 * A model response: an `assistant` event, top level or subagent, whose model isn't
 * `<synthetic>` (Claude Code writes synthetic assistant messages for API errors it gives up on).
 * A tool result, a system event (an API retry included) or a partial delta doesn't count: a tool
 * finishes after wake whether or not the network is back, and retries mean the session hasn't
 * got through yet.
 */
export function isModelResponse(event: StreamEvent): boolean {
  return event.type === "assistant" && event.message?.model !== "<synthetic>";
}

/** Claude Code's own notice that a usage limit is used up. Kiln's own words say that, so it is never shown as something the agent said. */
export const isLimitNotice = (event: StreamEvent): boolean => event.type === "assistant" && !isModelResponse(event) && event.error === "rate_limit";

/**
 * The sleep that cut a run off, if one did: a sleep recorded on the run, with no model response
 * arriving after the latest such sleep was detected. Arrival stamps and `detectedAt` are both
 * Kiln's own clock.
 *
 *   sleepInterruption(record.sleeps, 0, ["2026-10-17T18:40:02.000Z"])
 *   // { at: "2026-10-17T18:41:00.000Z" } when a sleep detected at 18:43 is on run 0
 */
export function sleepInterruption(sleeps: SessionRecord["sleeps"], runIndex: number, modelResponseTimes: string[]): { at: string } | undefined {
  const onRun = sleeps.filter((sleep) => sleep.run === runIndex);
  if (onRun.length === 0) return undefined;
  const latest = onRun.reduce((a, b) => (b.detectedAt > a.detectedAt ? b : a));
  // A run that got a model response after waking survived the sleep; its later exit ended on its own.
  if (modelResponseTimes.some((at) => at > latest.detectedAt)) return undefined;
  return { at: latest.at };
}

/** Results whose text is Kiln's own account of what ended a run that had its prompt. */
const KILN_WORDED = new Set(["cursor_stop", "antigravity_stop"]);

/**
 * The agent's own last message in a run: never Kiln's sentence for why the run ended, which its output
 * has, nor Claude Code's own text for a used-up limit or an API error (a run it gave up on ends with
 * that text as a result that is both a success and an error), nor Antigravity CLI's error for its turn
 * (Kiln Run It Again AC-PAGE-01 and AC-AGAIN-01, Kiln Follow Your Run UI AC-NOW-01).
 *
 *   agentMessage({ result: { subtype: "response", isError: false, text: "Which table?" } })                      // "Which table?"
 *   agentMessage({ result: { subtype: "cursor_stop", isError: true, text: "Cursor exited before reporting…" } })  // undefined
 */
export function agentMessage(run: Pick<SessionRun, "result" | "limitRefusal" | "codex" | "cursor" | "antigravity"> | undefined): string | undefined {
  const { result } = run ?? {};
  if (!run || !result) return undefined;
  // Antigravity's quota message is nothing the agent said once the run is a usage-limit stop: Kiln's own words say it.
  const own = (text: string) => run.antigravity && run.limitRefusal ? withoutQuotaNotice(text) : text;
  if (KILN_WORDED.has(result.subtype)) return result.agentText?.trim() && own(result.agentText).trim() ? own(result.agentText) : undefined;
  if (!result.text?.trim()) return undefined;
  if ((run.limitRefusal || result.subtype === "success") && result.isError && !run.codex && !run.cursor && !run.antigravity) return undefined;
  if (run.antigravity && (result.isError && result.text === run.antigravity.turnError || result.text === UNREAD_QUESTION)) return undefined;
  return own(result.text).trim() ? own(result.text) : undefined;
}
