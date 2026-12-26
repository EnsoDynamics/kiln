// What a person has typed to a running session or as feedback, and the one submission of a message
// (Kiln Follow Your Run UI AC-MESSAGE-01). It is page memory: it stays when a card moves, changes size
// or changes state, and as the run and session pages take turns.

import { untrack } from "svelte";
import type { Receipt } from "../../../src/control/commands.js";
import { messageInputProblem, type LiveTarget, type LiveView } from "../../../src/live/target.js";
import type { PageConfig } from "./api.js";
import { afterFeedbackDefault, type AfterFeedback, type ReviewKind } from "./feedback-choice.js";

/** One attempt's message. Its submission belongs to that exact attempt; text not sent yet moves on to the work's next one. */
class LiveDraft {
  text = $state("");
  submitting = $state(false);
  instructionId = $state<string>();
  submittedText = $state<string>();
  feedback = $state<string>();
}
const drafts = new Map<string, LiveDraft>();
const latest = new Map<string, LiveDraft>();
export function liveDraft(target: LiveTarget): LiveDraft {
  const key = JSON.stringify([target.executionId, target.activityId, target.activityKey, target.sessionId, target.providerSessionId, target.attemptId]);
  const work = JSON.stringify([target.executionId, target.activityKey]);
  let draft = drafts.get(key);
  if (!draft) {
    draft = new LiveDraft();
    const before = latest.get(work);
    draft.text = untrack(() => before && !before.instructionId ? before.text : "");
    drafts.set(key, draft);
    latest.set(work, draft);
  }
  return draft;
}

class FeedbackDraft {
  text = $state("");
  /** What was picked to come once it is in, for the review it was picked at. */
  picked = $state<{ kind: ReviewKind; after: AfterFeedback }>();
  /** The start card's refinement confirmation, for as long as the start page is open. */
  refined = $state(false);
  busy = $state(false);
  reason = $state("");
}
const feedback = new Map<string, FeedbackDraft>();
/** The one feedback field of a PRD, wherever it stands: a stage's card, under it, or its session page. */
export function feedbackDraft(base: string): FeedbackDraft {
  let draft = feedback.get(base);
  if (!draft) { draft = new FeedbackDraft(); feedback.set(base, draft); }
  return draft;
}

/** What comes once feedback at this review is in, as picked or as the review starts out. */
export const afterFeedback = (draft: FeedbackDraft, kind: ReviewKind): AfterFeedback => draft.picked?.kind === kind ? draft.picked.after : afterFeedbackDefault(kind);

/** Whether a message to this session, or its outcome, is still open: Pause now waits for it. */
export const messageOpen = (view: LiveView | undefined): boolean =>
  !!view && (liveDraft(view.target).submitting || !!liveDraft(view.target).instructionId || !!view.messages?.some(one => one.delivery === "submitting" && !one.waiting));

/** Closes a submission once its receipt says it is settled, or that it waits in Kiln behind an earlier one (Kiln Antigravity CLI, "Send a message"). */
export function settleMessage(view: LiveView): void {
  const draft = liveDraft(view.target);
  const receipt = view.messages?.find(one => one.instructionId === draft.instructionId);
  if (receipt && (receipt.delivery !== "submitting" || receipt.waiting)) close(draft, receipt.delivery === "submitted" || receipt.delivery === "received" || !!receipt.waiting);
}

/** Ends a submission; text that was taken leaves the field, and any other stays to be sent again. */
function close(draft: LiveDraft, taken: boolean): void {
  if (taken && draft.text === draft.submittedText) draft.text = "";
  if (taken) draft.feedback = undefined;
  draft.instructionId = undefined;
  draft.submittedText = undefined;
}

/** Sends the typed message, or with `check` asks how the one already sent ended. */
export async function submitMessage(config: PageConfig, view: LiveView, check = false): Promise<void> {
  const draft = liveDraft(view.target);
  const agent = view.agent ?? "Claude";
  if (draft.submitting || !check && (!view.input?.available || messageInputProblem(draft.text, !!view.input.feedback))) return;
  draft.submitting = true;
  draft.instructionId ??= crypto.randomUUID();
  draft.submittedText ??= draft.text;
  draft.feedback = "Submitting — no delivery claim yet.";
  try {
    const response = await fetch(check ? `/api/live/instructions/${encodeURIComponent(draft.instructionId)}` : "/api/live/message", {
      method: check ? "GET" : "POST", headers: { "X-Kiln-Token": config.token, "Content-Type": "application/json" },
      ...(!check ? { body: JSON.stringify({ instructionId: draft.instructionId, target: view.target, text: draft.submittedText }) } : {}), signal: AbortSignal.timeout(5000),
    });
    const answer = await response.json() as { ok?: boolean; outcome?: string; receipt?: Receipt; reason?: string };
    const message = answer.receipt?.message;
    if (message) {
      const taken = message.delivery === "submitted" || message.delivery === "received" || !!message.waiting;
      if (message.delivery !== "submitting" || message.waiting) close(draft, taken);
      draft.feedback = message.waiting ? `Accepted. Kiln sends it once ${agent} has received your earlier message.` : message.delivery === "submitting" ? "Submitting — delivery is still pending." : message.delivery === "not_sent" ? "Not sent. Your exact text is retained." : message.delivery === "uncertain" ? "Delivery uncertain. Review this message in the conversation before explicit hand-back." : undefined;
    } else if (!check && response.status < 500) {
      draft.feedback = `Not sent: ${answer.reason ?? "This instruction was refused."} Your text is retained.`;
      close(draft, false);
    } else draft.feedback = `Submission outcome unknown. Check this same instruction before sending again. ${answer.reason ?? ""}`;
  } catch { draft.feedback = "Submission outcome unknown. Reconnect and check this same instruction before sending again. Your message is retained."; }
  finally { draft.submitting = false; }
}
