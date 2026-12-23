<script lang="ts">
  // The button over a run's cards that names how many phases build at once and opens the Settings
  // tab's own choice in place (Kiln Follow Your Run UI AC-PARALLEL-01), from the first requirements
  // stage until the build is over. Both write the one setting, so a change in one shows in the other.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { atOnceWords } from "../lib/phases-at-once.js";
  import { SettingsSaves } from "../lib/settings-saves.svelte.js";
  import { viewContext } from "../lib/view-context.js";
  import Icon from "./Icon.svelte";
  import PhasesAtOnce from "./PhasesAtOnce.svelte";

  let { snapshot, connected }: { snapshot: Snapshot; connected: boolean } = $props();
  const saves = new SettingsSaves(viewContext().config, () => snapshot);
  const uid = $props.id();
  let open = $state(false);
</script>

<div class="line"><button type="button" class="button small" aria-expanded={open} aria-controls="{uid}-modes" data-at-once-button onclick={() => (open = !open)}>{atOnceWords(saves.value("phases_at_once") as number)}<span class="caret" class:up={open}><Icon name="chevron" size={12} strokeWidth={2} /></span></button></div>
{#if open}
  <section class="card" id="{uid}-modes" aria-labelledby="{uid}-name" data-at-once-choice>
    <h2 id="{uid}-name">How many phases to build at once</h2>
    <fieldset disabled={!connected}><PhasesAtOnce {snapshot} {saves} /></fieldset>
  </section>
{/if}

<style>
  .line { display: flex; justify-content: flex-end; }
  .button { gap: 8px; }
  .caret { display: inline-flex; transform: rotate(90deg); }
  .caret.up { transform: rotate(-90deg); }
  .card { gap: 8px; padding: 18px 20px 12px; }
  h2 { margin: 0; font-size: 16px; font-weight: 600; color: var(--text); }
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
</style>
