<script lang="ts">
  // The Models card on every page of a run that shows how models are picked (Kiln Accounts and
  // Usage AC-MODELS-01, AC-MODELS-02, AC-NAME-01; mockups 1 to 4 and 10 E and F): Documents found,
  // the requirements stages' pages, the run's settings while Kiln works or is paused, the Models
  // card of Needs you, a wait and a phase handed back, and the Folder missing setup panel. Two
  // labelled settings, Using and Fallbacks, a line when the PRD has its own settings, and one button,
  // Change models, which opens Model defaults for this PRD. It has no control of its own: how
  // models are picked, and the one model, are changed on Model defaults alone. `note`, under the
  // button, is the run's settings' line that a started phase keeps its model.
  // Where the host already heads its section Models (Needs you's card), the card draws no heading
  // of its own (`heading` false); in the run's settings its labels follow the settings' (`settings`).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { modelDefaultsPath, routedClick } from "../lib/router.svelte.js";
  import { fallbacksSetting, usingSetting, type CardSetting } from "../lib/models.js";
  import { viewContext } from "../lib/view-context.js";
  import Icon from "./Icon.svelte";

  let { snapshot, heading = true, settings = false, note }: { snapshot: Snapshot; heading?: boolean; settings?: boolean; note?: string | undefined } = $props();
  const { config, router } = viewContext();
  const uid = $props.id();
  const models = $derived(snapshot.settings.models);
  const defaults = $derived(modelDefaultsPath(config.base));
  const using = $derived(usingSetting(models));
  const fallbacks = $derived(fallbacksSetting(models, snapshot.accounts.entries));
</script>

{#snippet setting(label: string, shown: CardSetting, problem?: string)}
  <div class="kv"><span class="label k">{label}</span><span class="v"><span>{shown.value}</span>{#if shown.sub}<span class="sub">{shown.sub}</span>{/if}{#if problem}<span class="sub problem">{problem}</span>{/if}</span></div>
{/snippet}

<div class="models-card" class:settings data-models-card data-models-mode={models.mode} role="group" aria-labelledby={heading ? `${uid}-models-h` : undefined} aria-label={heading ? undefined : "Models"}>
  {#if heading}<span class="label heading" id="{uid}-models-h">Models</span>{/if}
  {@render setting("Using", using, models.mode === "one_model" ? models.oneModel.problem : undefined)}
  {@render setting("Fallbacks", fallbacks)}
  {#if models.source === "prd"}<span class="own" data-own-settings>This PRD has its own settings.</span>{/if}
  <a class="button change" href={defaults} onclick={(event) => routedClick(event, router, defaults)}>Change models<Icon name="arrow" size={14} /></a>
  {#if note}<span class="note">{note}</span>{/if}
</div>

<style>
  .models-card { display: flex; flex-direction: column; gap: 10px; }
  .heading { font-size: 13px; font-weight: 500; color: var(--muted); }
  .settings .heading { font-size: 12.5px; font-weight: 400; color: var(--dim); }
  .kv { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 0 12px; align-items: baseline; }
  .k { font-size: 12.5px; color: var(--dim); }
  .v { display: flex; flex-direction: column; gap: 2px; font-size: 14.5px; line-height: 1.45; color: var(--text); min-width: 0; }
  .sub { font-size: 12.5px; color: var(--muted); }
  .problem { color: var(--amber); }
  .own { font-size: 12.5px; color: var(--dim); line-height: 1.5; }
  .change { align-self: stretch; margin-top: 4px; font-size: 14px; background: rgba(237, 232, 221, 0.06); }
  .change:hover { border-color: var(--text); }
  .note { font-size: 12.5px; color: var(--dim); line-height: 1.5; }
</style>
