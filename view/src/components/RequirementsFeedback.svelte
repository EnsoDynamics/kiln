<script lang="ts">
  // Feedback at any time (Kiln Requirements Stages AC-NOTE-01, AC-TALK-01 to 04, AC-EARLY-03,
  // AC-FINAL-02; mockups 6, 8, 9 and 12): the draft's key statements while the refinement runs,
  // each message as waiting, sent, read or applied, and the feedback box. They stand under the stage's
  // card, which has the field itself while the stage runs or comes next, so the box is here only when
  // that card's own field is a reply or a note (Kiln Follow Your Run UI AC-MESSAGE-01). At a review
  // the Review tab has them (AC-REVIEW-01).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { sendFeedback } from "../lib/api.js";
  import { feedbackDraft } from "../lib/live-drafts.svelte.js";
  import { feedbackLine } from "../lib/requirements.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import SentText from "./SentText.svelte";

  // `carried`: the card above has the field.
  let { snapshot, connected, carried = false }: { snapshot: Snapshot; connected: boolean; carried?: boolean } = $props();
  const lock = instructionLock();
  const { config } = viewContext();
  const requirements = $derived(snapshot.requirements!);
  // One draft wherever the field stands, so what is typed stays as the stage's card changes under it.
  const draft = $derived(feedbackDraft(config.base));
  const time = (at: string) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  // A page that has lost its Kiln can't say what is running to read it (Kiln Run It Again AC-LIVE-01).
  const help = $derived(!connected ? "Reconnect to Kiln before sending feedback." : requirements.feedbackTo === "running_session" ? "The session running now reads it at its next opportunity. Nothing stops while you write." : "No session can take it now, so Kiln applies it in a fresh session before the next stage. Nothing stops.");
  async function send() {
    if (draft.busy || !draft.text.trim()) return;
    draft.busy = true;
    try {
      const answer = await sendFeedback(config, draft.text);
      draft.reason = answer.ok ? "" : answer.reason;
      if (answer.ok) { draft.text = ""; }
    } finally { draft.busy = false; }
  }
</script>

{#snippet messages()}
  {#if requirements.feedback.length}
    <ul class="messages">
      {#each requirements.feedback as message (message.id)}
        <li class="message" data-feedback-state={message.state}><span class="said">You · {time(message.at)}</span><SentText text={message.text} /><span class="state" class:applied={message.state === "applied"}>{feedbackLine(message)}</span></li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet box(label: string)}
  <label class="lab" for="feedback-box">{label}</label>
  <textarea id="feedback-box" bind:value={draft.text} rows="2" aria-label="Your feedback" disabled={!connected || draft.busy}></textarea>
  <div class="send"><span class="help">{help}</span><button type="button" class="button solid" disabled={lock.on || !connected || draft.busy || !draft.text.trim()} onclick={send}>Send feedback</button></div>
  {#if draft.reason}<p class="problem" role="alert">{draft.reason}</p>{/if}
{/snippet}

{#if requirements.whatChanged}
  <section class="card" aria-labelledby="carried-h">
    <h2 id="carried-h" class="eyebrow">What your feedback at the {requirements.whatChanged.kind} review changed · pushed <span class="mono">{requirements.whatChanged.commit.slice(0, 7)}</span></h2>
    {#if requirements.whatChanged.items.length}<ul class="items">{#each requirements.whatChanged.items as item}<li>{item}</li>{/each}</ul>{:else}<p class="help">The session reported no list of changes.</p>{/if}
  </section>
{/if}
{#if requirements.draftNote}
  <section class="card" aria-labelledby="draft-h">
    <div class="head"><h2 id="draft-h" class="eyebrow">From the PRD draft</h2><span class="quiet">Nothing is waiting on this</span></div>
    <div class="draft">
      <h3 class="serif">What we're building</h3>
      <p class="what">The few statements the whole PRD hangs on, as the draft has them. If one is wrong, saying so now is cheaper than after the refinement. The early stakeholder review replaces this when it is ready.</p>
      {#if requirements.draftNote.statements.length}<ol class="statements">{#each requirements.draftNote.statements as statement}<li>{statement}</li>{/each}</ol>{/if}
      {#if requirements.draftNote.leftOut.length}<div class="left-out"><span class="lab">Not included</span><p data-left-out>{requirements.draftNote.leftOut.join(" ")}</p></div>{/if}
    </div>
  </section>
{/if}
{#if !carried || requirements.feedback.length}
  <section class="card" aria-labelledby="feedback-h" data-feedback>
    <h2 id="feedback-h" class="ask">Feedback on the requirements</h2>
    {@render messages()}
    {#if !carried}{@render box("Your feedback")}{/if}
  </section>
{/if}

<style>
  .head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 16px; }
  .quiet { font-size: 13px; color: var(--dim); }
  .draft { display: flex; flex-direction: column; gap: 14px; }
  .serif { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 30px; line-height: 1.1; color: var(--text); }
  .what { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.55; max-width: 620px; }
  .statements { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; counter-reset: statement; }
  .statements li { position: relative; padding-left: 38px; min-height: 26px; font-size: 15px; color: var(--text); line-height: 1.5; counter-increment: statement; overflow-wrap: anywhere; }
  .statements li::before { content: counter(statement); position: absolute; left: 0; top: 0; width: 26px; height: 26px; border-radius: 999px; border: 1px solid var(--line-stronger); display: inline-flex; align-items: center; justify-content: center; font-family: var(--mono); font-size: 12px; color: var(--muted); box-sizing: border-box; }
  .left-out { display: flex; flex-direction: column; gap: 3px; }
  .left-out p { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.55; overflow-wrap: anywhere; }
  .lab { font-size: 12.5px; color: var(--dim); }
  .ask { margin: 0; font-size: 15px; font-weight: 600; color: var(--text); }
  .messages { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .message { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; border-radius: 12px; background: var(--bg); border: 1px solid var(--line); }
  .said { font-size: 12.5px; color: var(--dim); }
  .state { font-size: 12.5px; color: var(--muted); }
  .state.applied { color: var(--green); }
  textarea { width: 100%; min-height: 96px; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--field); color: var(--text); font: inherit; font-size: 14.5px; line-height: 1.5; box-sizing: border-box; resize: vertical; }
  textarea:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  textarea:disabled { opacity: 0.5; }
  .send { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
  .help { margin: 0; flex: 1 1 220px; min-width: 0; font-size: 12.5px; color: var(--dim); line-height: 1.5; }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); line-height: 1.5; overflow-wrap: anywhere; }
  .items { margin: 0; padding-left: 18px; font-size: 14px; color: var(--muted); line-height: 1.55; overflow-wrap: anywhere; }
</style>
