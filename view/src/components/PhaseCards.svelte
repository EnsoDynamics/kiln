<script lang="ts">
  // The run's page while phases run side by side (Kiln Parallel Phases AC-PAGE-01): one card for each
  // piece of work in progress, side by side: compact, with Pause over them all (Kiln Follow Your Run UI
  // AC-NOW-02). A card acts on its own phase: a press inside it points the page's one-phase actions at
  // that phase, and its link opens that phase's session page.
  import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { focusPhase } from "../lib/api.js";
  import { phaseSnapshot } from "../lib/phases-in-progress.js";
  import { viewContext } from "../lib/view-context.js";
  import ProgressCard from "./ProgressCard.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config } = viewContext();
  // One card for each piece of work in progress, in plan order after a preflight (AC-PAGE-01).
  const rows = $derived(snapshot.activities ?? snapshot.phases);
  const place = (card: WorkCardView) => { if (card.kind === "preflight") return -1; const at = rows.findIndex(row => row.id === card.key); return at < 0 ? Number.MAX_SAFE_INTEGER : at; };
  const work = $derived([...(snapshot.work ?? [])].sort((a, b) => place(a) - place(b)));
  const entryOf = (card: WorkCardView) => snapshot.inProgress?.find(entry => entry.phaseId === card.key);
  /** A Pause now of its own, not the run's, whose Cancel is on its card; the run's pause stands above the cards. */
  const pausingOnItsOwn = (entry: PhaseInProgressView) => !snapshot.pause.run || snapshot.pause.run.rows.some(row => row.activityKey === entry.phaseId && row.kind === "on_its_own");
</script>

<div class="cards">
  {#each work as card (card.key)}
    {@const entry = entryOf(card)}
    <!-- A press anywhere in a card acts on that card's phase. -->
    <div class="card-slot" data-phase-card={card.key} id="work-{card.key}" data-card-state={entry?.launchHeldByBilling && entry.state === "working" ? "billing_held" : card.state} onclickcapture={() => entry && focusPhase(config, entry.key)} role="presentation">
      <ProgressCard snapshot={entry ? phaseSnapshot(snapshot, entry) : snapshot} {card} bringingIn={entry?.bringingIn} {connected} {now} compact={work.length > 1} ownPause={!!entry && pausingOnItsOwn(entry)} />
    </div>
  {/each}
</div>

<style>
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 16px; }
  .card-slot { min-width: 0; display: flex; flex-direction: column; scroll-margin-top: 16px; }
  .card-slot > :global(section) { flex: 1; }
</style>
