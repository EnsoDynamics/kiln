<script lang="ts">
  // Feedback at any time (Kiln Requirements Stages AC-NOTE-01, AC-TALK-01 to 04, AC-EARLY-03,
  // AC-FINAL-02; mockups 6, 8, 9 and 12): the draft's key statements while the refinement runs,
  // each message as waiting, sent, read or applied, and the feedback box. While Kiln works it is a
  // card of its own; at a review it is the review card's Something to change, where the early
  // review offers Stop here again. At a final review that links the technical design overview, the box takes
  // feedback on either page (AC-FINAL-03).
  import type { FeedbackView, Snapshot } from "../../../src/engine/snapshot.js";
  import { sendFeedback } from "../lib/api.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import AfterFinalFeedbackBar from "./AfterFinalFeedbackBar.svelte";

  let { snapshot, connected, refinementConfirmed = false, showAfterCard = true }: { snapshot: Snapshot; connected: boolean; refinementConfirmed?: boolean; showAfterCard?: boolean } = $props();
  const lock = instructionLock();
  const { config } = viewContext();
  const requirements = $derived(snapshot.requirements!);
  const review = $derived(requirements.review);
  let text = $state("");
  let stopAgain = $state(false);
  let afterFinal = $state<"review" | "build">("review");
  let busy = $state(false);
  let reason = $state("");
  const time = (at: string) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const stateLine = (m: FeedbackView) =>
    m.state === "applied" ? `Worked in${m.appliedAt ? ` at ${time(m.appliedAt)}` : ""}${m.appliedCommit ? `, in ${m.appliedCommit.slice(0, 7)}` : ""}`
      : m.state === "read" ? `Read by the session${m.readAt ? ` at ${time(m.readAt)}` : ""}`
      : m.state === "sent" ? "Sent to the session, not yet confirmed read"
      : "Waiting: a fresh session applies it before the next stage";
  // A page that has lost its Kiln can't say what is running to read it (Kiln Run It Again AC-LIVE-01).
  const help = $derived(!connected && !review ? "Reconnect to Kiln before sending feedback." : review
    ? review.kind === "early" ? "A fresh session works it into the PRD, its assumptions and its mockups, refreshes the review, and shows you what changed." : "A fresh session works it into the PRD, the technical design and the phase plan."
    : requirements.feedbackTo === "running_session" ? "The session running now reads it at its next opportunity. Nothing stops while you write." : "No session can take it now, so Kiln applies it in a fresh session before the next stage. Nothing stops.");
  const sendLabel = $derived(review ? review.kind === "final" && afterFinal === "build" ? "Send feedback and start the build" : "Send feedback" : "Send");
  async function send() {
    if (busy || !text.trim()) return;
    busy = true;
    try {
      const answer = await sendFeedback(config, text, review?.kind === "early"
        ? { stopAgain }
        : review?.kind === "final" && afterFinal === "build"
          ? { startBuild: true, refinementConfirmed }
          : {});
      reason = answer.ok ? "" : answer.reason;
      if (answer.ok) { text = ""; stopAgain = false; afterFinal = "review"; }
    } finally { busy = false; }
  }
</script>

{#snippet messages()}
  {#if requirements.feedback.length}
    <ul class="messages">
      {#each requirements.feedback as message (message.id)}
        <li class="message" data-feedback-state={message.state}><span class="said">You · {time(message.at)}</span><span class="text">{message.text}</span><span class="state" class:applied={message.state === "applied"}>{stateLine(message)}</span></li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet changed(heading: string, items: string[])}
  <div class="changed"><span class="lab">{heading}</span>
    {#if items.length}<ul>{#each items as item}<li>{item}</li>{/each}</ul>{:else}<p class="help">The session reported no list of changes.</p>{/if}</div>
{/snippet}

{#snippet box(label: string)}
  <label class="lab" for="feedback-box">{label}</label>
  <textarea id="feedback-box" bind:value={text} rows="4" aria-label="Your feedback" disabled={!connected || busy}></textarea>
  {#if review?.kind === "final"}
    <fieldset class="after-feedback" data-after-feedback>
      <legend>Once it's worked in</legend>
      <label class="after-opt" class:selected={afterFinal === "review"} data-after-opt="review">
        <input type="radio" name="after-final-feedback" value="review" bind:group={afterFinal} disabled={!connected || busy} />
        <span class="after-text">
          <span class="after-title">Show me this review again</span>
          <span class="after-desc">{review.overviewFile ? "Both pages refreshed" : "The review refreshed"}, with the phase plan as it then stands. Nothing builds until you press Start the build.</span>
        </span>
      </label>
      <label class="after-opt" class:selected={afterFinal === "build"} data-after-opt="build">
        <input type="radio" name="after-final-feedback" value="build" bind:group={afterFinal} disabled={!connected || busy} />
        <span class="after-text">
          <span class="after-title">Start the build</span>
          <span class="after-desc">Builds the phase plan as your feedback leaves it, on the models and settings below. If the build can't start, Kiln stops here and says why.</span>
        </span>
      </label>
      {#if afterFinal === "build" && requirements.build?.refinementConfirmation === "needed" && !refinementConfirmed}
        <p class="problem" data-refinement-hint>Tick the refinement confirmation under How Kiln will deliver it below before sending, or Kiln will stop at the final review to ask for it.</p>
      {/if}
    </fieldset>
  {/if}
  <div class="send"><span class="help">{help}</span><button type="button" class="button solid" disabled={lock.on || !connected || busy || !text.trim()} onclick={send}>{sendLabel}</button></div>
  {#if review?.kind === "early"}
    <label class="again"><input type="checkbox" bind:checked={stopAgain} disabled={!connected || busy} /><span>Stop here again once my feedback is in. Otherwise Kiln carries on to the technical design, and you see it again as the final review.</span></label>
  {/if}
  {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
{/snippet}

{#if review}
  <div class="choice" data-feedback>
    <div class="lead"><h3 id="feedback-h">Something to change</h3><span class="what">{#if review?.overviewFile}About either page. Paste the reply the stakeholder review gives you{:else}Paste the reply the review gives you{/if} with <span class="strong">Copy reply to clipboard</span>, or write it in your own words.</span></div>
    {#if review?.whatChanged}{@render changed(`What changed · as the feedback session reported it · pushed ${review.whatChanged.commit.slice(0, 7)}`, review.whatChanged.items)}{/if}
    {@render messages()}
    {@render box("Your feedback")}
  </div>
{:else}
  {#if showAfterCard && requirements.afterFinalFeedback}
    <section class="card" aria-label="After your feedback">
      <AfterFinalFeedbackBar after={requirements.afterFinalFeedback} hasOverview={requirements.afterFinalFeedbackHasOverview} needsConfirmation={requirements.afterFinalFeedbackNeedsConfirmation} {connected} standalone />
    </section>
  {/if}
  {#if requirements.whatChanged}
    <section class="card" aria-labelledby="carried-h">
      <h2 id="carried-h" class="eyebrow">What your feedback at the {requirements.whatChanged.kind} review changed · pushed <span class="mono">{requirements.whatChanged.commit.slice(0, 7)}</span></h2>
      {#if requirements.whatChanged.items.length}<ul class="items">{#each requirements.whatChanged.items as item}<li>{item}</li>{/each}</ul>{:else}<p class="help">The session reported no list of changes.</p>{/if}
    </section>
  {/if}
  <section class="card" aria-labelledby={requirements.draftNote ? "draft-h" : "feedback-h"} data-feedback>
    {#if requirements.draftNote}
      <div class="head"><h2 id="draft-h" class="eyebrow">From the PRD draft</h2><span class="quiet">Nothing is waiting on this</span></div>
      <div class="draft">
        <h3 class="serif">What we're building</h3>
        <p class="what">The few statements the whole PRD hangs on, as the draft has them. If one is wrong, saying so now is cheaper than after the refinement. The early stakeholder review replaces this when it is ready.</p>
        {#if requirements.draftNote.statements.length}<ol class="statements">{#each requirements.draftNote.statements as statement}<li>{statement}</li>{/each}</ol>{/if}
        {#if requirements.draftNote.leftOut.length}<div class="left-out"><span class="lab">Not included</span><p data-left-out>{requirements.draftNote.leftOut.join(" ")}</p></div>{/if}
      </div>
      <div class="divided">
        {@render messages()}
        <h3 id="feedback-h" class="ask">Anything off?</h3>
        {@render box("Your feedback")}
      </div>
    {:else}
      <h2 id="feedback-h" class="eyebrow">Anything off?</h2>
      {@render messages()}
      {@render box("Your feedback")}
    {/if}
  </section>
{/if}

<style>
  .head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 16px; }
  .quiet { font-size: 13px; color: var(--dim); }
  .draft { display: flex; flex-direction: column; gap: 14px; }
  .serif { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 30px; line-height: 1.1; color: var(--text); }
  .what { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.55; max-width: 620px; }
  .strong { color: var(--text); }
  .statements { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; counter-reset: statement; }
  .statements li { position: relative; padding-left: 38px; min-height: 26px; font-size: 15px; color: var(--text); line-height: 1.5; counter-increment: statement; }
  .statements li::before { content: counter(statement); position: absolute; left: 0; top: 0; width: 26px; height: 26px; border-radius: 999px; border: 1px solid var(--line-stronger); display: inline-flex; align-items: center; justify-content: center; font-family: var(--mono); font-size: 12px; color: var(--muted); box-sizing: border-box; }
  .left-out { display: flex; flex-direction: column; gap: 3px; }
  .left-out p { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.55; }
  .lab { font-size: 12.5px; color: var(--dim); }
  .divided { display: flex; flex-direction: column; gap: 12px; padding-top: 18px; border-top: 1px solid var(--line); }
  .ask { margin: 0; font-size: 15px; font-weight: 600; color: var(--text); }
  .messages { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .message { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; border-radius: 12px; background: var(--bg); border: 1px solid var(--line); }
  .said { font-size: 12.5px; color: var(--dim); }
  .text { font-size: 14.5px; color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
  .state { font-size: 12.5px; color: var(--muted); }
  .state.applied { color: var(--green); }
  textarea { width: 100%; min-height: 96px; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--field); color: var(--text); font: inherit; font-size: 14.5px; line-height: 1.5; box-sizing: border-box; resize: vertical; }
  textarea:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  textarea:disabled { opacity: 0.5; }
  .send { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
  .help { margin: 0; flex: 1 1 220px; min-width: 0; font-size: 12.5px; color: var(--dim); line-height: 1.5; }
  .again { display: flex; align-items: flex-start; gap: 10px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13.5px; color: var(--muted); line-height: 1.5; cursor: pointer; }
  .again input { flex: 0 0 auto; width: 18px; height: 18px; margin: 1px 0 0; accent-color: var(--red); }
  .after-feedback { margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .after-feedback legend { padding: 0 0 8px; font-size: 14px; font-weight: 600; color: var(--text); }
  .after-opt { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 2px 12px; align-items: start; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line); cursor: pointer; }
  .after-opt.selected { border-color: var(--line-stronger); background: rgba(237, 232, 221, 0.04); }
  .after-opt input { width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--red); }
  .after-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .after-title { font-size: 14.5px; font-weight: 600; color: var(--text); }
  .after-desc { font-size: 13px; color: var(--muted); line-height: 1.5; }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); line-height: 1.5; overflow-wrap: anywhere; }
  .choice { flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 14px; padding: 22px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); box-sizing: border-box; }
  .lead { display: flex; flex-direction: column; gap: 4px; }
  .lead h3 { margin: 0; font-size: 17px; font-weight: 600; color: var(--text); }
  .changed { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(156, 196, 154, 0.3); }
  .changed ul, .items { margin: 0; padding-left: 18px; font-size: 14px; color: var(--muted); line-height: 1.55; }
</style>
