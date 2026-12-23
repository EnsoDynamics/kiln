<script lang="ts">
  // The one thing a run is doing, with its pause controls: the running card, why a preflight or the
  // pull request session has no live controls, and the pause panel (Kiln Pause Now AC-PAUSE-01). The
  // run page shows it above the tabs, and the start page on its Review tab while a review's feedback is
  // worked in.
  import { PREFLIGHT_LIVE_REASON } from "../../../src/engine/preflight.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { activityKeyKind } from "../../../src/state/activity-keys.js";
  import { PR_ID } from "../lib/progress.js";
  import AfterFinalFeedbackBar from "./AfterFinalFeedbackBar.svelte";
  import CurrentPhase from "./CurrentPhase.svelte";
  import PausePanel from "./PausePanel.svelte";
  import RunPausePanel from "./RunPausePanel.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const current = $derived(snapshot.current);
  const isPr = $derived(current?.phaseId === PR_ID);
  const isPreflight = $derived(activityKeyKind(current?.phaseId ?? "") === "preflight");
</script>

{#if current}
  <div id="work-{current.phaseId}" class="work"><CurrentPhase {snapshot} {connected} {now} /></div>
  {#if isPr}<section class="card"><p>Live messages and Pause now are unavailable during final delivery. Live controls support Claude, Cursor and Antigravity CLI phases and audits.</p></section>
  {:else if isPreflight}<section class="card"><p>{PREFLIGHT_LIVE_REASON}</p></section>{/if}
{:else if snapshot.requirements?.afterFinalFeedback && !snapshot.requirements.atReview}
  <section class="card" aria-label="After your feedback"><AfterFinalFeedbackBar after={snapshot.requirements.afterFinalFeedback} hasOverview={snapshot.requirements.afterFinalFeedbackHasOverview} needsConfirmation={snapshot.requirements.afterFinalFeedbackNeedsConfirmation} {connected} standalone /></section>
{/if}
{#if snapshot.pause.run || snapshot.pause.runOffer}<RunPausePanel {snapshot} {connected} />
{:else if current && !isPr && !isPreflight}<PausePanel {snapshot} {connected} />{/if}

<style>
  .work { min-width: 0; scroll-margin-top: 16px; }
</style>
