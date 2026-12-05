<script lang="ts">
  import RequirementsFeedback from "../components/RequirementsFeedback.svelte";
  import BusyStatus from "../components/BusyStatus.svelte";
  import BillingPanels from "../components/BillingPanels.svelte";
  // Paused (docs/design/mockups/kiln-screen-paused.html): Kiln holds between phases until Start
  // (PRD AC-VIEW-03), with the next phase named, the account to switch before it (AC-WATCH-08),
  // and the settings to change first (AC-VIEW-08). Before the pull request it says "the pull
  // request" (technical design, "Paused before the pull request").
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AccountPanels from "../components/AccountPanels.svelte";
  import { activityAgent, billingHolds } from "../lib/agents.js";
  import DisconnectedBanner from "../components/DisconnectedBanner.svelte";
  import Icon from "../components/Icon.svelte";
  import KilnPanel from "../components/KilnPanel.svelte";
  import PhasePlan from "../components/PhasePlan.svelte";
  import SettingsPanel from "../components/SettingsPanel.svelte";
  import StateHeader from "../components/StateHeader.svelte";
  import { start } from "../lib/api.js";
  import { capitalized, nextPhase, pausedAfter, pausedStages, phaseName, PR_ID, rowAuditName } from "../lib/progress.js";
  import { stagePosition } from "../lib/requirements.js";
  import { clockTime } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";

  let { snapshot, connected, now, lastSeenAt }: { snapshot: Snapshot; connected: boolean; now: number; lastSeenAt: number | undefined } = $props();
  const { config } = viewContext();
  const after = $derived(pausedAfter(snapshot));
  const next = $derived(snapshot.restartReview ? (snapshot.activities ?? snapshot.phases).find(row => row.id === snapshot.restartReview!.activityKey) : nextPhase(snapshot));
  const nextIsPr = $derived(next?.id === PR_ID);
  // On a run still in its requirements the rows are stages, named by title and never as phases (Kiln Requirements Stages AC-STAGE-03).
  const stages = $derived(pausedStages(snapshot));
  const stageNext = $derived(stages ? (snapshot.restartReview ? stagePosition(snapshot, snapshot.restartReview.activityKey)?.row.title : undefined) ?? stages.next?.title ?? "the next requirements stage" : undefined);
  const nextName = $derived(stageNext ?? (next ? phaseName(next.id, snapshot) : ""));
  // Start launches the next activity on its own agent (Kiln Phase Model Tiers AC-AGENTS-04).
  const nextAgent = $derived(activityAgent(snapshot, next?.id));
  let pressing = $state(false);
  let reason = $state<string | undefined>(undefined);

  async function pressStart() {
    pressing = true;
    const answer = await start(config, false);
    pressing = false;
    reason = answer.ok ? undefined : answer.reason;
  }
</script>

<main class="page-main">
  <StateHeader {snapshot} {connected} now={connected ? now : (lastSeenAt ?? now)} />
  {#if !connected && lastSeenAt !== undefined}<DisconnectedBanner {lastSeenAt} {now} />{/if}
  <section class="held" aria-labelledby="now-h">
    <div class="words">
      <span class="eyebrow">{snapshot.restartReview ? "Ready to resume" : stages?.after ? `Paused after ${stages.after.title}` : after ? `Paused after ${phaseName(after.id, snapshot)}` : "Paused"}</span>
      <h2 id="now-h">{#if stageNext}Next: {stageNext}{:else if nextIsPr}Next: the pull request{:else if next?.kind === "preflight"}Next: the preflight{:else if next?.plannedActivity && next.fixing?.batch}Next: {rowAuditName(next).sentence}{:else if next}Next: {nextName}, {next.title}{/if}</h2>
      <p>{snapshot.restartReview ? snapshot.restartReview.action === "resume" ? "Resume the interrupted conversation with its saved history." : snapshot.restartReview.action === "wait" ? "Resume automatic usage recovery for the saved conversation." : "Review the phase plan, then resume when you’re ready." : stages ? stages.after ? `${stages.after.title} finished. Paused before the next stage.` : "Paused before the next stage." : after ? `${capitalized(phaseName(after.id, snapshot))} finished. Paused before the next activity.` : "Paused before the next activity."}</p>
      <p>
        {#if stages?.after?.doneAt}{stages.after.title} finished with its commit and push at {clockTime(stages.after.doneAt, new Date(now), { afterWord: true })}.{/if}
        {#if after?.doneAt}{capitalized(phaseName(after.id, snapshot))}, {after.title}, finished with its commit and push at {clockTime(after.doneAt, new Date(now), { afterWord: true })}.{/if}
        Nothing is running.
        {#if snapshot.restartReview && snapshot.restartReview.action !== "start"}The saved conversation keeps its original model and effort. Setting changes apply to later new sessions.
        {:else}Change the model or effort first if you want; they apply to {nextIsPr ? "the pull request" : nextName}.{/if}
      </p>
      {#if reason}<span class="message">{reason}</span>{/if}
    </div>
    <button type="button" class="button solid start" class:busy={pressing} aria-busy={pressing} disabled={!connected || pressing || !!snapshot.exit?.holds || billingHolds(snapshot, nextAgent.agentId)} onclick={pressStart}><Icon name="arrow" size={15} strokeWidth={1.8} />{snapshot.restartReview ? "Resume Kiln" : nextIsPr ? "Start the pull request" : `Start ${nextName}`}</button>
    {#if pressing}<div class="busy-row"><BusyStatus text={`Launching ${nextAgent.agent} for ${snapshot.restartReview || !nextName ? "the next session" : nextIsPr ? "the pull request" : nextName}.`} /></div>{/if}
  </section>
  <div class="columns-main">
    <div class="column-wide"><PhasePlan {snapshot} {connected} {now} /></div>
    <div class="column-side">
      {#if connected}<AccountPanels {snapshot} paused {now} />{/if}
      <SettingsPanel {snapshot} {connected} />
      <KilnPanel {connected} text="Kiln is waiting in your terminal. Keep it open; Ctrl+C there closes Kiln, and kiln run picks up where it left off." />
      <BillingPanels {snapshot} {connected} />
    </div>
  </div>
  <!-- Feedback is taken here too (Kiln Requirements Stages AC-TALK-02). -->
  {#if snapshot.requirements && !snapshot.requirements.beforePrd}<RequirementsFeedback {snapshot} connected={connected} />{/if}
</main>

<style>
  .held { padding: 24px 28px; border-radius: 18px; background: var(--deep); border: 1px solid var(--line-stronger); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px 28px; }
  .words { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 1 1 420px; }
  h2 { margin: 0; font-size: 20px; font-weight: 600; color: var(--text); }
  p { margin: 0; font-size: 14.5px; color: var(--muted); line-height: 1.55; }
  .message { font-size: 12.5px; color: var(--amber); }
  /* The busy line takes a row of its own under the button, right-aligned beneath it. */
  .busy-row { flex-basis: 100%; display: flex; justify-content: flex-end; }
  .start { min-height: 48px; padding: 0 24px; font-size: 15px; }
</style>
