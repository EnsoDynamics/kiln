<script lang="ts">
  // Pause on a session's page (Kiln Follow Your Run UI AC-SESSION-02, AC-PAUSE-02): stopping this work
  // now, alone when other phases run beside it, with which of them carry on and which wait; or pausing
  // once what runs is done. Then where the pause that was chosen stands, and for paused work its Resume.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { activityAgent, billingHolds } from "../lib/agents.js";
  import { canBePaused } from "../lib/phases-in-progress.js";
  import { resumePaused, type PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import { MESSAGE_FIRST, Pausing } from "../lib/pausing.svelte.js";
  import { capitalized, phaseName } from "../lib/progress.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import PauseBand from "./PauseBand.svelte";

  // `snapshot` as this work sees it. `page`: what was typed for it, once it is paused.
  let { snapshot, card, page, connected }: { snapshot: Snapshot; card: WorkCardView; page: PhaseRecoveryPage; connected: boolean } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  const alone = $derived(!!card.pauseAlone);
  const pausing = new Pausing(config, () => snapshot, () => alone);
  const words = $derived(snapshot.pause.words);
  const now = $derived(card.pauseAlone ?? words?.now);
  const codex = $derived(card.strip.agent === "Codex");
  const name = $derived(phaseName(card.key, snapshot));
  // The run's own pause stands above one phase's; a pause of this phase alone is in the band of its own.
  const ofRun = $derived(!!snapshot.pause.run);
  const stop = $derived(snapshot.needsYou);
  const resuming = $derived(page.pending === "resume" || page.pending === "reply");
  const blocked = $derived(!connected || lock.on || !!page.pending || !!stop?.checking || !stop?.phaseRecovery || billingHolds(snapshot, activityAgent(snapshot, card.key).agentId, card.key));
</script>

{#if card.state === "paused"}
  <section class="card side held" data-session-paused><p class="lead">{capitalized(name)} is paused. Nothing is running on it.</p>
    {#if stop}<button type="button" class="button solid" class:busy={resuming} aria-busy={resuming} disabled={blocked} onclick={() => resumePaused(config, page, stop!.phaseRecovery!.target, () => snapshot.needsYou?.phaseRecovery?.target)}>Resume {name}</button>{/if}
    {#if page.feedback}<p role="status">{page.feedback}</p>{/if}</section>
{:else if card.state === "running" || card.state === "pausing"}
  {#if card.state === "pausing" && alone && !ofRun}<PauseBand {snapshot} {connected} alone />{/if}
  <PauseBand {snapshot} {connected} offers={false} />
  {#if card.state === "running" && canBePaused(card) && now && words && !(ofRun && !alone)}
    <section class="card side" aria-labelledby="session-pause-h" data-session-pause>
      <h2 id="session-pause-h" class="eyebrow">Pause</h2>
      {#if codex}<p>{now.line}</p>
      {:else if snapshot.pause.run?.phase !== "pausing"}<div class="choice"><button type="button" class="button" disabled={!connected || lock.held || pausing.pressing || pausing.messageFirst || !now.available} data-pause-choice="now" onclick={pausing.now}>Pause now</button><p>{now.line}</p>{#if pausing.messageFirst}<p>{MESSAGE_FIRST}</p>{:else if !now.available && now.reason}<p>{now.reason}</p>{/if}</div>{/if}
      {#if !snapshot.pause.pending && !snapshot.pause.run}<div class="choice"><button type="button" class="button" disabled={!connected || lock.held || pausing.pressing || !words.after.available} data-pause-choice="after" onclick={pausing.after}>{words.after.label}</button><p>{words.after.line}</p>{#if !words.after.available && words.after.reason}<p>{words.after.reason}</p>{/if}</div>{/if}
      {#if pausing.reason}<p class="lead" role="alert">{pausing.reason}</p>{/if}
    </section>
  {/if}
{/if}

<style>
  .side { gap: 14px; padding: 20px 22px; }
  .held { gap: 10px; border-color: var(--amber-border); }
  .choice { display: flex; flex-direction: column; gap: 6px; }
  .choice .button { justify-content: center; }
  p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--dim); overflow-wrap: anywhere; }
  .lead { font-size: 14.5px; color: var(--amber); }
</style>
