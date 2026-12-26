<script lang="ts">
  // What Kiln will do once feedback sent at the final review is worked in, with one button to switch
  // before the session finishes (Kiln Requirements Stages AC-FINAL-03).
  import { switchAfterFinalFeedback } from "../lib/api.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";

  let { after, hasOverview = false, needsConfirmation = false, connected, standalone = false }: { after: "review" | "build"; hasOverview?: boolean; needsConfirmation?: boolean; connected: boolean; standalone?: boolean } = $props();
  const lock = instructionLock();
  const { config } = viewContext();
  let busy = $state(false);
  let confirmed = $state(false);
  let reason = $state("");

  async function flip() {
    if (busy) return;
    busy = true;
    try {
      const next = after === "build" ? "review" : "build";
      const answer = await switchAfterFinalFeedback(config, next, next === "build" && confirmed);
      reason = answer.ok ? "" : answer.reason;
      if (answer.ok && next === "review") confirmed = false;
    } finally {
      busy = false;
    }
  }
</script>

<div class="after-work" class:standalone data-after-feedback-working={after}>
  <div class="after-work-words">
    <span class="eyebrow">When it's in</span>
    <span class="after-work-title">{after === "build" ? "Kiln starts the build" : "Kiln shows you the final review again"}</span>
    <span class="after-work-line">{after === "build"
      ? "On the phase plan as your feedback leaves it. If the build can’t start, Kiln stops at the final review and says why."
      : `${hasOverview ? "With both pages refreshed" : "With the review refreshed"} and the phase plan as it then stands.`}</span>
    {#if needsConfirmation && after === "review"}
      <label class="confirm-inline"><input type="checkbox" bind:checked={confirmed} disabled={lock.on || !connected || busy} /><span>I confirm the documents have been through requirements refinement.</span></label>
    {:else if needsConfirmation && after === "build"}
      <span class="after-work-warn">Refinement confirmation has not been ticked, so Kiln will stop at the final review to ask for it unless confirmed.</span>
    {/if}
  </div>
  <button type="button" class="button" data-action="switch-after-feedback" disabled={lock.on || !connected || busy || (after === "review" && needsConfirmation && !confirmed)} onclick={flip}>
    {after === "build" ? "Stop at the final review instead" : "Start the build instead"}
  </button>
</div>
{#if reason}<p class="problem" role="alert">{reason}</p>{/if}

<style>
  .after-work { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; padding-top: 16px; border-top: 1px solid var(--line); }
  .after-work.standalone { padding-top: 0; border-top: 0; }
  .after-work-words { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 320px; }
  .after-work-title { font-size: 17px; font-weight: 600; color: var(--text); }
  .after-work-line { font-size: 13.5px; color: var(--muted); line-height: 1.5; }
  .after-work-warn { margin-top: 6px; font-size: 13px; color: var(--amber); line-height: 1.45; }
  .confirm-inline { display: flex; align-items: flex-start; gap: 8px; margin-top: 8px; font-size: 13px; color: var(--text); cursor: pointer; }
  .confirm-inline input { width: 16px; height: 16px; margin: 2px 0 0; accent-color: var(--amber); flex: 0 0 auto; }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); line-height: 1.5; overflow-wrap: anywhere; }
</style>
