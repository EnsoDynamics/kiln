<script lang="ts">
  // The Review tab (Kiln Follow Your Run UI AC-REVIEW-01, AC-REVIEW-02; technical design "The Review
  // Tab"): the review's pages and what is still open in them, something to change with what comes
  // once it is in, and the command that talks it through in a terminal. While feedback is worked in,
  // or a review is made again, the session's own card stands over them, with what was sent.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { shortAgentName } from "../lib/agents.js";
  import { resumeNow, sendFeedback, switchAfterFinalFeedback, type CommandAnswer } from "../lib/api.js";
  import { plural } from "../lib/documents-found.js";
  import { feedbackDraft } from "../lib/live-drafts.svelte.js";
  import { feedbackLine } from "../lib/requirements.js";
  import { clockTime } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import MessageField from "./MessageField.svelte";
  import RunCards from "./RunCards.svelte";
  import Segments from "./Segments.svelte";
  import TerminalWays from "./TerminalWays.svelte";

  let { snapshot, connected, now, refined }: { snapshot: Snapshot; connected: boolean; now: number; /** The start card's refinement confirmation, which goes with feedback that leads to the build. */ refined: boolean } = $props();
  const { config } = viewContext();
  const requirements = $derived(snapshot.requirements!);
  const review = $derived(requirements.review);
  const pages = $derived(requirements.reviewPages);
  const kind = $derived(review?.kind ?? requirements.atReview!);
  const early = $derived(kind === "early");
  const working = $derived(!review);
  const nowDate = $derived(new Date(now));
  const time = (at: string) => clockTime(at, nowDate, { afterWord: true });
  const feedbackIn = $derived(review?.whatChanged);
  const heading = $derived(`Your ${kind} review${feedbackIn ? ", with your feedback in" : working ? "" : " is ready"}`);
  const when = $derived(pages && (working ? `As of ${time(pages.refreshedAt ?? pages.readySince)}` : pages.refreshedAt ? `Refreshed at ${time(pages.refreshedAt)}` : `Ready since ${time(pages.readySince)}`));
  const unwritten = $derived(requirements.build?.noPhasePlan === true);

  // What was sent and isn't in yet, with everything the session working now has.
  const sent = $derived(requirements.feedback.filter(one => one.state !== "applied" || working && !!pages && one.at >= (pages.refreshedAt ?? pages.readySince)));
  const then = $derived(requirements.refreshing !== "feedback" ? undefined : requirements.returnsToReview ? "Then you see this review again." : early ? "Then the technical design starts." : "Then the build starts.");

  const draft = $derived(feedbackDraft(config.base));
  // An early review goes on unless asked to come back; the final one comes back unless asked to go on.
  let picked = $state<"again" | "on" | undefined>(undefined);
  const after = $derived(picked ?? (early ? "on" : "again"));
  const sendWords = $derived(after === "again" ? "Send feedback" : early ? "Send, then go on" : "Send, then build");
  let busy = $state(false);
  let reason = $state("");
  async function act(action: () => Promise<CommandAnswer>) {
    if (busy) return;
    busy = true;
    try { const answer = await action(); reason = answer.ok ? "" : answer.reason; }
    finally { busy = false; }
  }
  async function send() {
    if (draft.busy || !draft.text.trim()) return;
    draft.busy = true;
    try {
      const answer = await sendFeedback(config, draft.text, early ? { stopAgain: after === "again" } : after === "on" ? { startBuild: true, refinementConfirmed: refined } : {});
      draft.reason = answer.ok ? "" : answer.reason;
      if (answer.ok) { draft.text = ""; picked = undefined; }
    } finally { draft.busy = false; }
  }

  // While Kiln works on these documents a session of the person's own would write over it.
  const card = $derived(working ? snapshot.work?.[0] : undefined);
  // A feedback session that is paused or stopped has a note or a reply on its card, and what comes after the feedback takes none, so more feedback has its field here (AC-MESSAGE-01).
  const more = $derived(working && (card?.kind === "feedback" ? card.state === "paused" || card.state === "needs_you" : requirements.refreshing === "feedback" && !card?.message.feedback));
  const away = $derived(!connected ? `Reconnect to see this command.`
    : card?.state === "running" || card?.state === "pausing" ? `${card.strip.agent ? shortAgentName(card.strip.agent) : "The agent"} is working on these documents now. The command shows here again once Kiln waits for you.`
    : card?.state === "paused" || card?.state === "needs_you" || card?.state === "waiting" ? "The command to carry this session on is on its card, above. The one for the review shows here again once Kiln waits for you."
    : "Kiln works on these documents next. The command shows here again once Kiln waits for you.");
</script>

{#snippet opensTab()}<svg class="opens-tab" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h4v4"></path><path d="M13 3 7 9"></path><path d="M11 9.5V13H3V5h3.5"></path></svg>{/snippet}

{#if working}<RunCards {snapshot} {config} {connected} {now} inReview />{/if}

{#if pages}
  <section class="card" aria-labelledby="rev-h" data-review={kind}>
    <div class="top"><h2 id="rev-h">{heading}</h2><span class="quiet">{when}</span></div>
    <div class="pages">
      <div class="page" data-page="review"><span class="eyebrow">What will be built</span><h3>Stakeholder review</h3>
        <span class="what">The requirements in plain language, with every assumption still open.</span>
        <strong>{pages.openAssumptions ? plural(pages.openAssumptions, "open assumption", "open assumptions") : "No open assumptions"}</strong>
        <a class="button" href={config.base + "/stakeholder-review"} target="_blank" rel="noopener" data-open-review>Open the review{@render opensTab()}</a></div>
      {#if pages.overview}<div class="page" data-page="overview"><span class="eyebrow">How it will be built</span><h3>Technical design overview</h3>
        <span class="what">How the new work runs, where its data lives and the choices that are costly to change later.</span>
        <a class="button" href={config.base + "/technical-design-overview"} target="_blank" rel="noopener" data-open-overview>Open the overview{@render opensTab()}</a></div>{/if}
    </div>
    {#if early}<p class="quiet">It comes before the technical design, and you see it again at the end as the final review.</p>{/if}
  </section>
{/if}

<section class="card change" aria-label={working ? "Your feedback" : "Something to change?"} data-feedback>
  <!-- Feedback and its choices need Kiln; the pages and a command's copy don't. -->
  {#if sent.length || review}<fieldset disabled={!connected}>
    {#if sent.length}
      <div class="sent" role="status" data-after-feedback-working={requirements.returnsToReview ? "review" : "build"}>
        <h2>Your feedback</h2>
        <ul>{#each sent as message (message.id)}<li data-feedback-state={message.state}><span class="quiet">You · {time(message.at)}</span><span class="text">{message.text}</span><span class="quiet">{feedbackLine(message)}</span></li>{/each}</ul>
        {#if more}<MessageField {snapshot} message={{ available: true, feedback: true }} agent={card?.kind === "feedback" ? card.strip.agent : undefined} {connected} />{/if}
        {#if then}<div class="then"><span>{then}</span>{#if !early && !requirements.returnsToReview}<button type="button" class="link" data-action="switch-after-feedback" disabled={busy} onclick={() => act(() => switchAfterFinalFeedback(config, "review"))}>Show me the review instead</button>{/if}</div>{/if}
      </div>
    {/if}
    {#if review}
      <h2>Something to change?</h2>
      {#if feedbackIn}
        <div class="in" data-feedback-in><strong>Your feedback is in</strong>
          {#if feedbackIn.items.length}<ul>{#each feedbackIn.items as item}<li>{item}</li>{/each}</ul>{:else}<p>The session reported no list of changes.</p>{/if}</div>
      {/if}
      <textarea bind:value={draft.text} rows="4" aria-label="Your feedback" placeholder="Paste the reply the review gives you, or write it in your own words" disabled={draft.busy}></textarea>
      <div class="send">
        <div class="once" data-after-feedback><span class="quiet">Once it’s in</span><Segments label="Once it’s in" options={[{ value: "again", name: "Show me this review again" }, { value: "on", name: early ? "Go on to the technical design" : "Go on to the build" }]} value={after} disabled={draft.busy} onpick={(value) => (picked = value as "again" | "on")} /></div>
        <button type="button" class="button" data-action="send-feedback" disabled={draft.busy || !draft.text.trim()} onclick={send}>{sendWords}</button>
      </div>
      {#if !early && after === "on" && requirements.build?.refinementConfirmation === "needed" && !refined}<p class="quiet">Confirm the refinement beside this too, or Kiln stops at this review again to ask.</p>{/if}
      {#if draft.reason}<p class="problem" role="alert">{draft.reason}</p>{/if}
    {/if}
  </fieldset>{/if}
  <div class="talk" data-own-session>
    <h3>{unwritten ? "Write the phase plan in a terminal" : "Or talk it through in a terminal"}</h3>
    {#if review}
      {#if unwritten}<p class="quiet">The requirements finished without a phase plan, and Kiln builds only from phase documents. One phase document is enough for work that fits one session.</p>{/if}
      <TerminalWays answer={review.terminal} plain headed />
      <div class="recheck"><button type="button" class="button" data-resume disabled={!connected || busy || review.resumeAvailable === false} onclick={() => act(() => resumeNow(config))}>Recheck the documents</button><span class="quiet">Commit your changes first.</span></div>
    {:else}<p class="quiet" data-command-away>{away}</p>{/if}
    {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
  </div>
</section>

<style>
  h2 { margin: 0; font-size: 17px; line-height: 1.4; font-weight: 600; color: var(--text); }
  h3 { margin: 0; font-size: 17px; font-weight: 600; color: var(--text); }
  p { margin: 0; }
  .top { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
  .top h2 { font-size: 21px; }
  .quiet { font-size: 13px; line-height: 1.5; color: var(--dim); overflow-wrap: anywhere; }
  .pages { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 12px; }
  .page { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; min-width: 0; box-sizing: border-box; padding: 18px 20px; border-radius: 12px; border: 1px solid var(--line-strong); background: var(--deep); font-size: 14px; line-height: 1.5; }
  .page .eyebrow { font-size: 11px; }
  .what { color: var(--muted); }
  .page strong { font-weight: 600; }
  .page .button { margin-top: auto; }
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; display: flex; flex-direction: column; gap: 14px; }
  .change { gap: 14px; }
  .sent { display: flex; flex-direction: column; gap: 12px; }
  .sent ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .sent li { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-strong); }
  .text { font-size: 14.5px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
  .then { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; font-size: 14px; color: var(--muted); }
  .link { padding: 0; min-height: 32px; border: 0; background: none; color: var(--muted); font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:hover:not(:disabled) { color: var(--text); }
  .in { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-strong); font-size: 14px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  .in strong { font-weight: 600; color: var(--green); }
  .in ul { margin: 0; padding-left: 18px; }
  textarea { width: 100%; min-height: 84px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-stronger); background: var(--deep); color: var(--text); font: inherit; font-size: 14.5px; line-height: 1.5; box-sizing: border-box; resize: vertical; }
  textarea:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .send { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
  .once { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; min-width: 0; }
  .problem { font-size: 13.5px; line-height: 1.5; color: var(--amber); overflow-wrap: anywhere; }
  .talk { display: flex; flex-direction: column; gap: 10px; padding-top: 14px; border-top: 1px solid var(--line); }
  .talk:first-child { padding-top: 0; border-top: 0; }
  .talk h3 { font-size: 13.5px; font-weight: 500; }
  .recheck { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  @media (max-width: 640px) { textarea { font-size: 16px; } }
</style>
