<script lang="ts">
  // Resume at a stop, with or without a reply: on the work's card, and under its session's output when
  // that card isn't on the page (Kiln Follow Your Run UI AC-STOP-01, AC-MESSAGE-01). What is typed is
  // kept with the stop, so it is still there on the other page.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { activityAgent, shortAgentName } from "../lib/agents.js";
  import { feedbackOf, type PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import type { StopActions } from "../lib/stop-actions.svelte.js";
  import { atLimitLine } from "../lib/usage-limit.js";
  import BusyStatus from "./BusyStatus.svelte";

  // `snapshot` as this work sees it, so `needsYou` is its own stop.
  let { snapshot, found, page, actions, connected, now }: { snapshot: Snapshot; found: NonNullable<WorkCardView["stop"]>; page: PhaseRecoveryPage; actions: StopActions; connected: boolean; now: number } = $props();
  const stop = $derived(snapshot.needsYou!);
  // What Resume launches on; the session that ran is `stop.agent`.
  const next = $derived(activityAgent(snapshot, stop.phaseId));
  const agent = $derived(stop.agent ?? next.agent);
  const said = $derived(shortAgentName(stop.newSession ? next.agent : agent));
  const typed = $derived(!!page.draft.trim());
  const resuming = $derived(page.pending === "resume" || page.pending === "reply");
  const atLimit = $derived(stop.limit ? atLimitLine(stop.limit, new Date(now)) : undefined);
  const feedback = $derived(feedbackOf(page, found, "resume", "reply"));
</script>

<div class="reply" data-stop-reply>
  <textarea class="field" rows="1" maxlength="4000" aria-label="Your reply to {said}" placeholder="Reply to {said}, if you want to" bind:value={page.draft} disabled={!connected}></textarea>
  {#if typed || stop.newSession}<p class="quiet">{stop.newSession ? `${typed ? "Your reply" : "Resume"} goes to a new ${said} session on this activity’s model, since it never got a response.` : `Your reply goes to the same ${said} session, with its full history.`}</p>{/if}
  {#if page.unsent && page.draft && !page.pending}<p class="problem">Your reply has not been sent.</p>{/if}
  <div class="row"><button type="button" class="button solid" class:busy={resuming} aria-busy={resuming} disabled={actions.resumeBlocked} data-resume onclick={actions.resume}>{typed ? "Send and resume" : "Resume"}</button>
    {#if atLimit}<span class="problem">{atLimit}</span>{/if}</div>
  {#if resuming}<BusyStatus text={stop.newSession ? `Checking the work, then starting a new ${next.agent} session.` : `Checking the work, then reopening the ${agent} conversation.`} />{/if}
  {#if feedback}<p class="problem" role="status">{feedback}</p>{/if}
</div>

<style>
  .reply { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .field { width: 100%; box-sizing: border-box; min-height: 44px; max-height: 320px; padding: 10px 16px; border-radius: 22px; border: 1px solid var(--line-stronger); background: var(--field); color: var(--text); font: inherit; font-size: 14px; line-height: 22px; resize: none; field-sizing: content; }
  .field::placeholder { color: var(--dim); opacity: 1; }
  .field:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .quiet, .problem { margin: 0; font-size: 13px; line-height: 1.55; color: var(--dim); overflow-wrap: anywhere; }
  .problem { color: var(--amber); }
</style>
