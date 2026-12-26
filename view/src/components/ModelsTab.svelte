<script lang="ts">
  // The Models tab (Kiln Follow Your Run UI AC-MODELS-01 to 05, AC-DEFAULTS-01 to 03): every model
  // this PRD uses, changed where it stands and saved as it is changed for this PRD only, with the
  // line saying how it stands against the person's defaults, and the way to those. A models file
  // that can't be read says why, with the one way back it allows. The Folder missing page has it inside
  // its setup panel. `children` is what the page says about the agents before a start.
  import type { Snippet } from "svelte";
  import type { ModelsTabView } from "../../../src/engine/models-tab.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { SettingsChange } from "../../../src/models/settings-change.js";
  import { saveModelDefaults, saveModelsAsDefaults, useModelDefaults, type ModelDefaultsAnswer } from "../lib/api.js";
  import { modelDefaultsSaves } from "../lib/model-defaults-saves.js";
  import { withCursorModels } from "../lib/models.js";
  import { modelDefaultsPath, routedClick } from "../lib/router.svelte.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import { stillSaved } from "../lib/tab-line.js";
  import ModelsTable from "./ModelsTable.svelte";
  import TabLine from "./TabLine.svelte";

  let { snapshot, connected, framed = true, children }: { snapshot: Snapshot; connected: boolean; /** False inside another card, as on the Folder missing page. */ framed?: boolean; children?: Snippet } = $props();
  const { config, router } = viewContext();
  const lock = instructionLock();
  /** The tab as the last save left it, until the next snapshot carries it. */
  let answered = $state.raw<ModelsTabView | undefined>(undefined);
  $effect.pre(() => { void snapshot.modelsTab; answered = undefined; });
  const tab = $derived(answered ?? snapshot.modelsTab);
  const agents = $derived(withCursorModels(tab.agents, snapshot.agents));
  /** The files as the person's own press on Save as my defaults left them: any later change ends its line. */
  let savedAs = $state<string | undefined>(undefined);
  $effect(() => { if (savedAs !== undefined && !stillSaved(tab, savedAs === tab.revision)) savedAs = undefined; });
  let pressing = $state(false);
  let problem = $state<string | undefined>(undefined);
  const defaults = $derived(modelDefaultsPath(config.base));

  function took(answer: ModelDefaultsAnswer): { ok: true } | { ok: false; reason: string } {
    if (answer.modelsTab) answered = answer.modelsTab;
    return answer.ok ? { ok: true } : { ok: false, reason: answer.reason };
  }
  async function save(change: SettingsChange) {
    problem = undefined; savedAs = undefined;
    return took(await saveModelDefaults(config, "this_prd", change));
  }
  /** Behind any change still being saved, so the press is for the tab as those left it. */
  async function press(request: (revision: string) => Promise<ModelDefaultsAnswer>): Promise<boolean> {
    if (pressing) return false;
    pressing = true; problem = undefined; savedAs = undefined;
    try {
      const answer = await modelDefaultsSaves.queue(async () => { const sent = await request(tab.revision); return { sent, result: took(sent) }; });
      if (!answer.result.ok) problem = answer.result.reason;
      return answer.result.ok;
    } finally { pressing = false; }
  }
  async function keep() { if (await press(revision => saveModelsAsDefaults(config, revision))) savedAs = tab.revision; }
  const goBack = () => press(revision => useModelDefaults(config, revision));
</script>

<section id="models-sheet" class:card={framed} class:inset={!framed} aria-label="Models for this PRD" data-models-tab>
  <fieldset disabled={!connected || lock.on}>
    {#if tab.table}
      <TabLine tab="models" standing={tab} justSaved={stillSaved(tab, savedAs === tab.revision)} underway={snapshot.feature.state !== "not_started"} busy={pressing} {problem} onsave={keep} onback={goBack}>{@render open()}</TabLine>
    {:else}<div class="alone">{@render open()}</div>{/if}
    {#if tab.unreadable}
      <div class="unreadable" role="alert" data-unreadable={tab.unreadable.source}>
        <p>{tab.unreadable.reason}</p>
        {#if tab.unreadable.source === "prd" && tab.unreadable.canReplace}
          <button type="button" class="button small" disabled={pressing} onclick={goBack}>Go back to my defaults</button>
          {#if problem && !tab.table}<p>{problem}</p>{/if}
        {:else if tab.unreadable.canReplace}<p>To put Kiln’s own in their place, open Model defaults and press Restore Kiln’s defaults.</p>{/if}
      </div>
    {/if}
    {#if tab.table}<ModelsTable table={tab.table} {agents} starts={tab.starts} {snapshot} {save} planned />{/if}
  </fieldset>
  {@render children?.()}
</section>

{#snippet open()}<a href={defaults} data-open-defaults onclick={(event) => routedClick(event, router, defaults)}>Open Model defaults</a>{/snippet}

<style>
  .card { gap: 14px; padding: 4px 20px 20px; }
  .inset { min-width: 0; }
  fieldset { display: flex; flex-direction: column; gap: 14px; margin: 0; padding: 0; border: 0; min-width: 0; }
  .alone a { display: inline-flex; align-items: center; min-height: 44px; }
  a { color: var(--muted); font-size: 13.5px; font-weight: 500; text-underline-offset: 3px; }
  a:hover { color: var(--text); }
  .unreadable { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 14px 16px; border: 1px solid var(--amber-border); border-radius: 12px; font-size: 13.5px; line-height: 1.55; color: var(--amber); overflow-wrap: anywhere; }
  .unreadable p { margin: 0; }
  @media (max-width: 640px) { .card { padding: 2px 14px 16px; } }
</style>
