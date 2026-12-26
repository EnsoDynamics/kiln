<script lang="ts">
  // The line over a run's cards (Kiln Follow Your Run UI AC-PARALLEL-02): how much is in progress and
  // what comes next, beside the button that names how many phases build at once and opens the Settings
  // tab's own choice in place (AC-PARALLEL-01), and Pause the run while phases run at once (AC-NOW-02).
  // Both write the one setting, so a change in one shows in the other.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { atOnceWords } from "../lib/phases-at-once.js";
  import { pauseOffered } from "../lib/phases-in-progress.js";
  import { SettingsSaves } from "../lib/settings-saves.svelte.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import Icon from "./Icon.svelte";
  import PauseMenu from "./PauseMenu.svelte";
  import PhasesAtOnce from "./PhasesAtOnce.svelte";

  let { snapshot, connected }: { snapshot: Snapshot; connected: boolean } = $props();
  const lock = instructionLock();
  const saves = new SettingsSaves(viewContext().config, () => snapshot);
  const uid = $props.id();
  let open = $state(false);
  const buildAhead = $derived(snapshot.feature.state !== "complete" && snapshot.settingsRows.rows.some(row => row.key === "phases_at_once" && row.canChange));
  // A pause of the whole run stands here; a card alone has Pause on it.
  const pauses = $derived((snapshot.work?.length ?? 0) > 1 && pauseOffered(snapshot));
</script>

{#if snapshot.workHeading || buildAhead}
  <div class="line">
    {#if snapshot.workHeading}<div class="words" data-work-heading><h2>{snapshot.workHeading.heading}</h2>{#if snapshot.workHeading.next}<p>{connected ? "" : "Last known: "}{snapshot.workHeading.next}</p>{/if}</div>{/if}
    <div class="buttons">
      {#if buildAhead}<button type="button" class="button" aria-expanded={open} aria-controls="{uid}-modes" data-at-once-button onclick={() => (open = !open)}>{atOnceWords(saves.value("phases_at_once") as number)}<span class="caret" class:up={open}><Icon name="chevron" size={12} strokeWidth={2} /></span></button>{/if}
      {#if pauses}<PauseMenu {snapshot} {connected} label="Pause the run" down />{/if}
    </div>
  </div>
  {#if open && buildAhead}
    <section class="card" id="{uid}-modes" aria-labelledby="{uid}-name" data-at-once-choice>
      <h2 id="{uid}-name">How many phases to build at once</h2>
      <fieldset disabled={!connected || lock.on}><PhasesAtOnce {snapshot} {saves} /></fieldset>
    </section>
  {/if}
{/if}

<style>
  .line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
  .words { min-width: 0; overflow-wrap: anywhere; }
  .words h2 { font-size: 20px; line-height: 1.4; }
  .words p { margin: 0; font-size: 14px; line-height: 1.5; color: var(--muted); }
  .buttons { position: relative; margin-left: auto; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
  .caret { display: inline-flex; transform: rotate(90deg); }
  .caret.up { transform: rotate(-90deg); }
  .card { gap: 8px; padding: 18px 20px 12px; }
  h2 { margin: 0; font-size: 16px; font-weight: 600; color: var(--text); }
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
  @media (max-width: 640px) { .buttons { flex: 1 1 100%; margin-left: 0; justify-content: flex-start; } }
</style>
