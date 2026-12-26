<script lang="ts">
  // The message field of a piece of work, on its card and under its session's output, or the line that
  // says why it can't be messaged (Kiln Follow Your Run UI AC-MESSAGE-01). A phase's or an audit's goes
  // to the session running now, and says whether the agent received it. A requirements stage's is
  // feedback, whether or not a session is running, and keeps its text apart from any reply. At a review it
  // goes with a choice of what comes once it is in (AC-REVIEW-02).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { messageInputProblem, messageReceiptLabel } from "../../../src/live/target.js";
  import { shortAgentName } from "../lib/agents.js";
  import { sendFeedback } from "../lib/api.js";
  import { afterFeedbackChoices, feedbackOptions, sendWords } from "../lib/feedback-choice.js";
  import { afterFeedback, feedbackDraft, liveDraft, settleMessage, submitMessage } from "../lib/live-drafts.svelte.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import Segments from "./Segments.svelte";

  // `agent`: the one this work runs on, or will. `snapshot` as this work sees it, so `liveControl` is its own.
  let { snapshot, message, agent: works, connected }: { snapshot: Snapshot; message: WorkCardView["message"]; agent: string | undefined; connected: boolean } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  const uid = $props.id();
  const view = $derived(snapshot.liveControl);
  const agent = $derived(works ? shortAgentName(works) : view ? view.agent ?? "Claude" : "the agent");
  const feedback = $derived(feedbackDraft(config.base));
  const kind = $derived(message.choice);
  const after = $derived(kind && afterFeedback(feedback, kind));
  const live = $derived(view ? liveDraft(view.target) : undefined);
  const last = $derived(view?.messages?.at(-1));
  $effect(() => { if (view && !message.feedback) settleMessage(view); });

  const typed = $derived(message.feedback ? feedback.text : live?.text ?? "");
  const problem = $derived(typed.trim() ? messageInputProblem(typed, !!message.feedback) : undefined);
  const busy = $derived(message.feedback ? feedback.busy : !!live && (live.submitting || !!live.instructionId));
  // Feedback waits for the run to be read again; a session still working is told things meanwhile.
  const held = $derived(message.feedback ? lock.on : lock.held);
  const takes = $derived(connected && !held && !busy && !problem && !!typed.trim() && (!!message.feedback || message.available));
  const hint = $derived(!message.feedback ? undefined
    : kind ? "Kiln works it in with a fresh session."
    : snapshot.requirements?.feedbackTo !== "running_session" ? "Kiln applies it in a fresh session before the next stage. Nothing stops."
    : typed.length > 4000 && !problem ? "Too long to send to this session: a fresh session applies it before the next stage." : "The session running now reads it at its next opportunity. Nothing stops.");

  async function send() {
    if (!takes) return;
    if (!message.feedback) return submitMessage(config, view!);
    feedback.busy = true;
    const answer = await sendFeedback(config, feedback.text, kind && after ? feedbackOptions(kind, after, feedback.refined) : {});
    feedback.busy = false;
    feedback.reason = answer.ok ? "" : answer.reason;
    if (answer.ok) { feedback.text = ""; feedback.picked = undefined; }
  }
  /** One line when empty, and as tall as what is typed or pasted. */
  function grows(area: HTMLTextAreaElement, _text: string) {
    const fit = () => { area.style.height = "auto"; area.style.height = `${Math.min(area.scrollHeight + 2, 320)}px`; };
    fit();
    return { update: fit };
  }
</script>

{#if message.feedback}
  <div class="message" data-message-field="feedback">
    <div class="row"><textarea class="field" rows="1" aria-label="Your feedback" placeholder="Tell {agent} something" bind:value={feedback.text} use:grows={feedback.text} disabled={!connected || held || busy}></textarea>
      <button type="button" class="button" disabled={!takes} onclick={send}>{kind && after ? sendWords(kind, after) : "Send"}</button></div>
    {#if kind && after}<div class="once" data-after-feedback><span class="quiet">Once it’s in</span><Segments label="Once it’s in" options={afterFeedbackChoices(kind)} value={after} disabled={!connected || held || busy} onpick={(value) => (feedback.picked = { kind, after: value })} /></div>{/if}
    {#if kind === "final" && after === "on" && snapshot.requirements?.build?.refinementConfirmation === "needed" && !feedback.refined}<p class="quiet">Confirm the refinement on the start card too, or Kiln stops at this review again to ask.</p>{/if}
    {#if hint}<p class="quiet">{hint}</p>{/if}
    {#if feedback.reason}<p class="problem" role="alert">{feedback.reason}</p>{/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  </div>
{:else if live && (message.available || busy || typed)}
  <div class="message" data-message-field="live">
    <div class="row"><textarea id="{uid}-message" class="field" rows="1" autocomplete="off" aria-label="Message {agent}" placeholder="Tell {agent} something" bind:value={live.text} use:grows={live.text} disabled={!connected || held || busy} onkeydown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); void send(); } }}></textarea>
      <button type="button" class="button" disabled={!takes} onclick={send}>Send</button></div>
    {#if !message.available && !busy}<p class="quiet">{message.reason}</p>{/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    {#if live.feedback}<p class="quiet" role="status">{live.feedback}</p>
    {:else if last}<p class="quiet" role="status" data-message-receipt={last.delivery}>Your last message: {messageReceiptLabel(last.delivery, view?.agent)}</p>{/if}
    {#if live.instructionId && !live.submitting}<button type="button" class="button small check" disabled={!connected || held} onclick={() => submitMessage(config, view!, true)}>Check submission</button>{/if}
  </div>
{:else if message.reason}<p class="quiet" data-message-field="none">{message.reason}</p>{/if}

<style>
  .message { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 1 1 260px; }
  .once { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; min-width: 0; }
  .row { display: flex; align-items: flex-end; gap: 8px; min-width: 0; }
  .field { flex: 1 1 auto; width: 100%; min-width: 0; min-height: 44px; padding: 0 16px; border-radius: 22px; border: 1px solid var(--line-stronger); background: var(--field); color: var(--text); font: inherit; font-size: 14px; box-sizing: border-box; }
  textarea.field { padding: 10px 16px; line-height: 22px; resize: none; overflow-y: auto; display: block; }
  .field::placeholder { color: var(--dim); opacity: 1; }
  .field:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .field:disabled { opacity: 0.5; }
  .quiet, .problem { margin: 0; font-size: 13px; line-height: 1.5; color: var(--dim); overflow-wrap: anywhere; }
  .problem { color: var(--amber); }
  .check { align-self: flex-start; }
</style>
