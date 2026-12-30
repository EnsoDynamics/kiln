import { feedbackProblem } from "../requirements/stages.js";
/** Exact attempt identity shared by browser, journal and provider gate. */
export interface LiveTarget {
  executionId: string; activityId: string; activityKey: string;
  sessionId: string; providerSessionId: string; attemptId: string;
}
export function validLiveTarget(raw: unknown): raw is LiveTarget {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const keys = ["executionId", "activityId", "activityKey", "sessionId", "providerSessionId", "attemptId"];
  return Object.keys(raw).length === keys.length && keys.every(k => typeof (raw as Record<string, unknown>)[k] === "string" && !!(raw as Record<string, string>)[k] && (raw as Record<string, string>)[k]!.length < 256);
}
export const sameLiveTarget = (a: LiveTarget | undefined, b: LiveTarget | undefined): boolean => !!a && !!b && Object.keys(a).every(k => a[k as keyof LiveTarget] === b[k as keyof LiveTarget]);
export interface TakeoverHold {
  kind?: "delivery_recovery";
  target: LiveTarget; operationId: string; instructionId: string; requestedAt: string;
  state: "pending" | "released"; latestActivityAt?: string; observedAt: string; reason: string; handBackOperationId?: string;
  /** Set while the hold's attempt has ended and its saved conversation can't be reopened (run restart AC-CARRY-06): the hold then ends by a carry-on. */
  history?: import("../engine/reopen-check.js").ReopenCheck;
  /** The carry-on ownership check's obstacle while `history` is set, or absent when it passes. */
  carryOnObstacle?: string;
  /** Pause now (Kiln Pause Now, "When Paused begins"): first observed release, or the attempt ended with a conversation that can't be reopened. Never cleared while the hold lasts. */
  releasedAt?: string;
  /** Anything other than ordinary waiting, from the latest reconciliation reading (Kiln Pause Now, "The Pause Now State"). */
  obstacle?: { code: string; reason: string };
}
/** The agent as the live controls name it: "Message Cursor", "Exit Claude". */
export type LiveAgent = "Claude" | "Grok Build" | "Antigravity";
export const liveAgentName = (agentId: string | undefined): LiveAgent => agentId === "cursor" ? "Grok Build" : agentId === "antigravity" ? "Antigravity" : "Claude";
export interface LiveView {
  /** Whose conversation the target is. Absent from a snapshot saved by an earlier Kiln, which reads as Claude. */
  agent?: LiveAgent;
  target: LiveTarget; label: string; observedAt: string; available: boolean; reason: string;
  /** What a pause does on an attempt Kiln can't stop part way: takes hold once the session ends by itself, or never does, and `reason` says why. */
  pauses?: "at_end" | "never";
  /** `feedback`: during the requirements a message goes in as feedback (Kiln Requirements Stages AC-STAGE-04). */
  input?: { available: boolean; reason: string; pending: number; feedback?: true };
  messages?: MessageSummary[];
  reviewRequired?: string[];
  takeover?: TakeoverHold;
  pauseNow?: import("./pause-now.js").PauseNowView;
}

export function canonicalLiveTarget(target: LiveTarget): LiveTarget {
  return { executionId: target.executionId, activityId: target.activityId, activityKey: target.activityKey, sessionId: target.sessionId, providerSessionId: target.providerSessionId, attemptId: target.attemptId };
}

/** Immutable text and correlated evidence live in the authoritative journal receipt. */
export interface LiveMessage {
  text: string; uuid: string;
  /** Whose conversation the message went to. Absent on a Claude message. Older journals named Grok Build "Cursor". */
  agent?: LiveAgent | "Cursor";
  /**
   * Accepted and not yet written: an earlier message to this Antigravity session hasn't read
   * Received, so this one waits in Kiln, reading Submitting (Kiln Antigravity CLI, "Send a message").
   */
  waiting?: true;
  delivery: "submitting" | "submitted" | "received" | "not_sent" | "uncertain";
  writeStartedAt?: string; writeCompletedAt?: string; writeSettledAt?: string;
  receivedAt?: string; resultAt?: string; reviewedAt?: string; resolvedBy?: string;
  evidence?: { eventUuid?: string; uuids: string[]; at: string; result: boolean }[];
}
/** `waiting`: accepted and waiting in Kiln behind an earlier message to an Antigravity session; nothing is being written. */
export interface MessageSummary { id: string; instructionId: string; acceptedAt: string; delivery: LiveMessage["delivery"]; reviewedAt?: string; waiting?: true }
/** A Message Claude message's problem: feedback's rules while the run's requirements are open, up to 32 KiB, otherwise the live message's (Kiln Requirements Stages AC-TALK-01). */
export function messageInputProblem(text: unknown, requirementsOpen: boolean): string | undefined {
  return requirementsOpen ? feedbackProblem(text) : messageProblem(text);
}
export function messageProblem(text: unknown): string | undefined {
  if (typeof text !== "string" || !text.trim()) return "Enter a nonempty plain text message.";
  if (text.length > 4000) return "The message exceeds 4,000 UTF-16 code units; nothing was truncated.";
  if (text.includes("\0") || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text)) return "Messages cannot contain NUL or malformed Unicode.";
  return undefined;
}
/**
 * The message contract (technical design, Live message recognition): receipts are read from
 * `user_message_uuid` and `user_message_uuids` on `assistant` and `result` events. A missing
 * UUID is normal; one present in another form makes the contract unrecognised. Returns the
 * notice detail, naming the field and never a value.
 */
export function messageContractProblem(event: Record<string, unknown>): string | undefined {
  if (event.type !== "assistant" && event.type !== "result") return undefined;
  if (event.user_message_uuid != null && typeof event.user_message_uuid !== "string") return "user_message_uuid was not a message ID";
  if (event.user_message_uuids != null && !(Array.isArray(event.user_message_uuids) && event.user_message_uuids.every(uuid => typeof uuid === "string"))) return "user_message_uuids was not a list of message IDs";
  return undefined;
}
export function consumedUuids(event: Record<string, unknown>): string[] {
  if (event.type !== "assistant" && event.type !== "result") return [];
  const values = [...(typeof event.user_message_uuid === "string" ? [event.user_message_uuid] : []), ...(Array.isArray(event.user_message_uuids) ? event.user_message_uuids : [])];
  return [...new Set(values.filter((v): v is string => typeof v === "string"))];
}

export const messageReceiptLabel = (delivery: LiveMessage["delivery"], agent: LiveAgent | "Cursor" = "Claude"): string => ({ submitting: "Submitting", submitted: "Sent to session — not confirmed read", received: `Received by ${agent === "Cursor" ? "Grok Build" : agent}`, not_sent: "Not sent", uncertain: "Delivery uncertain" })[delivery];
