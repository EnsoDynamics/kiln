<script lang="ts">
  import { PREFLIGHT_LIVE_REASON } from "../../../src/engine/preflight.js";
  // Running (docs/design/mockups/kiln-screen-running.html): the current phase at the top, the
  // phase plan, the Accounts card, the settings, Pause Kiln and the Kiln panel (PRD
  // AC-WATCH-01 to 08, AC-VIEW-03). Once the view has lost Kiln it becomes the Disconnected
  // screen (kiln-screen-disconnected.html), and a Needs you stop seen while disconnected shows
  // this layout with no current-phase panel (UI-006; technical design, "Connection"), as does a
  // wait for usage, its phase labeled last known (live-session control AC-LIVE-02).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AccountsCard from "../components/AccountsCard.svelte";
  import AfterFinalFeedbackBar from "../components/AfterFinalFeedbackBar.svelte";
  import CurrentPhase from "../components/CurrentPhase.svelte";
  import DisconnectedBanner from "../components/DisconnectedBanner.svelte";
  import KilnPanel from "../components/KilnPanel.svelte";
  import PausePanel from "../components/PausePanel.svelte";
  import PhasePlan from "../components/PhasePlan.svelte";
  import RequirementsFeedback from "../components/RequirementsFeedback.svelte";
  import SettingsPanel from "../components/SettingsPanel.svelte";
  import StateHeader from "../components/StateHeader.svelte";
  import { phaseName, PR_ID } from "../lib/progress.js";
  import { activityKeyKind } from "../../../src/state/activity-keys.js";

  let { snapshot, connected, now, lastSeenAt }: { snapshot: Snapshot; connected: boolean; now: number; lastSeenAt: number | undefined } = $props();
  const isPr = $derived(snapshot.current?.phaseId === PR_ID);
  // The preflight has no live controls and no pause (build preflight "The Preflight Stop").
  const isPreflight = $derived(activityKeyKind(snapshot.current?.phaseId ?? "") === "preflight");
  const phaseInView = $derived(snapshot.needsYou?.phaseId ?? snapshot.waiting?.phaseId ?? snapshot.current?.phaseId);
  const kilnText = $derived(`Kiln is running in your terminal. Keep it open: Ctrl+C there interrupts ${isPr ? "the pull-request session" : snapshot.current?.phaseId.startsWith("req-") ? "the current stage" : "the current phase"}, and kiln run picks up where it left off.`);
  // While disconnected, times stop at the moment Kiln was last seen.
  const shownNow = $derived(connected ? now : (lastSeenAt ?? now));
</script>

<main class="page-main">
  <StateHeader {snapshot} {connected} now={shownNow} />
  {#if !connected && lastSeenAt !== undefined}
    <DisconnectedBanner {lastSeenAt} phaseClause={phaseInView === undefined ? undefined : phaseName(phaseInView, snapshot)} {now} />
  {/if}
  {#if snapshot.current}<CurrentPhase {snapshot} {connected} now={shownNow} />
  {:else if snapshot.requirements?.afterFinalFeedback}<section class="card" aria-label="After your feedback"><AfterFinalFeedbackBar after={snapshot.requirements.afterFinalFeedback} hasOverview={snapshot.requirements.afterFinalFeedbackHasOverview} needsConfirmation={snapshot.requirements.afterFinalFeedbackNeedsConfirmation} {connected} standalone /></section>{/if}
  {#if snapshot.current && isPr}
    <section class="card"><p>Live messages and Pause now are unavailable during final delivery. Live controls support Claude, Cursor and Antigravity CLI phases and audits.</p></section>
  {:else if snapshot.current && isPreflight}
    <section class="card"><p>{PREFLIGHT_LIVE_REASON}</p></section>
  {/if}
  <div class="columns-main">
    <div class="column-wide">{#if snapshot.requirements}<RequirementsFeedback {snapshot} {connected} showAfterCard={false} />{/if}<PhasePlan {snapshot} {connected} now={shownNow} /></div>
    <div class="column-side">
      <AccountsCard {snapshot} {connected} now={shownNow} />
      <SettingsPanel {snapshot} {connected} />
      {#if connected && snapshot.current && !isPr && !isPreflight}<PausePanel {snapshot} />{/if}
      <KilnPanel {connected} text={kilnText} />
    </div>
  </div>
</main>
