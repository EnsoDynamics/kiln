<script lang="ts">
  // Auto merge when done (Kiln After Delivery AC-MERGE-10; the Kiln Auto Merge When Done prototype): a switch in
  // the run's settings, changeable until the pull request opens (MERGE-004). Switching it on asks first, naming the
  // base branch and that its CI/CD may deploy once the merge lands; switching it off asks nothing. While it is on, a
  // line names the merge model: the Merge row's first choice and its first fallback. `choice` draws the plain
  // checkbox Start the build and Documents found show, with no confirmation, as Allow early merges does there.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { ChoiceView } from "../../../src/engine/activity-models.js";
  import { changeSettings } from "../lib/api.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import { choiceLine } from "../lib/models.js";

  let { snapshot, connected, choice = false }: { snapshot: Snapshot; connected: boolean; choice?: boolean } = $props();
  const lock = instructionLock();
  const { config } = viewContext();
  const uid = $props.id();
  const view = $derived(snapshot.settings.autoMerge);
  let confirming = $state(false);
  let saving = $state(false);
  let reason = $state<string | undefined>(undefined);
  const on = $derived(view?.on ?? false);
  const several = $derived(snapshot.feature.multiRepository);
  const base = $derived(snapshot.settings.baseBranch);
  const help = $derived(on ? several ? "Kiln merges each pull request into its base branch once every phase is done." : `Kiln merges the pull request into ${base} once every phase is done.` : "Kiln stops at PR ready for your review.");
  // The Merge row's first choice and its first fallback, as Model defaults route them.
  const modelLine = $derived.by(() => {
    const model = view?.mergeModel;
    if (!model) return undefined;
    const first: ChoiceView | undefined = model.choices?.find(one => one.slot === 0)?.choice ?? model.choice;
    const fallback: ChoiceView | undefined = model.choices?.find(one => one.slot === 1)?.choice ?? model.fallbacks?.[0]?.choice;
    return first ? `Merge model: ${choiceLine(first)}${fallback ? `, falling back to ${choiceLine(fallback)}` : ""}` : undefined;
  });

  async function save(enabled: boolean) {
    saving = true;
    const answer = await changeSettings(config, { autoMerge: enabled });
    reason = answer.ok ? undefined : answer.reason;
    saving = false;
    confirming = false;
  }
  function toggle(event: Event & { currentTarget: HTMLInputElement }) {
    if (choice || on) { void save(event.currentTarget.checked); return; }
    // Switching on asks first; the box stays unticked until it is confirmed.
    event.currentTarget.checked = false;
    confirming = true;
  }
</script>

{#if view}
  <div class="auto" class:choice role="group" aria-labelledby="{uid}-h" data-auto-merge>
    <div class="row">
      <div class="words">
        <span class={choice ? "name" : "label"} id="{uid}-h">Auto merge when done</span><span class="help">{help}</span>
        {#if on && modelLine}<span class="model" data-merge-model-line>{modelLine}</span>{/if}
        {#if !view.canChange && view.reason}<span class="help">{view.reason}</span>{/if}
      </div>
      <label class="switch"><input type="checkbox" checked={on} disabled={lock.on || !connected || saving || confirming || !view.canChange} aria-label="Auto merge when done" onchange={toggle} />{on ? "On" : "Off"}</label>
    </div>
    {#if confirming}
      <div class="confirm" role="alertdialog" aria-labelledby="{uid}-confirm">
        {#if several && view.bases}
          <span class="ask" id="{uid}-confirm">Merge into these branches as soon as every phase is done?</span>
          <div class="list">{#each view.bases as row (row.label)}<span><span class="mono strong">{row.label}</span> <span class="dim">into</span> <span class="mono strong">{row.baseBranch}</span></span>{/each}</div>
          <span class="say">When the pull requests open, Kiln starts the merge session without waiting for you. It brings each base branch in, resolves conflicts, waits for the required checks and merges. Their CI/CD may deploy once a merge lands.</span>
        {:else}
          <span class="ask" id="{uid}-confirm">Merge into {base} as soon as every phase is done?</span>
          <span class="say">When the pull request opens, Kiln starts the merge session without waiting for you. It brings <span class="mono">{base}</span> in, resolves conflicts, waits for the required checks and merges. CI/CD on <span class="mono">{base}</span> may deploy once it lands.</span>
        {/if}
        <div class="actions"><button type="button" class="button solid small" disabled={lock.on || !connected || saving} onclick={() => save(true)}>Auto merge when done</button><button type="button" class="button small quiet" disabled={saving} onclick={() => (confirming = false)}>Cancel</button></div>
      </div>
    {/if}
    {#if reason}<span class="message" role="alert">{reason}</span>{/if}
  </div>
{/if}

<style>
  .auto { display: flex; flex-direction: column; gap: 12px; }
  .row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .words { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .label { font-size: 12.5px; color: var(--dim); }
  .name { font-size: 14.5px; color: var(--text); }
  .help { font-size: 13px; color: var(--dim); line-height: 1.5; }
  .model { font-size: 12.5px; color: var(--muted); line-height: 1.5; }
  .choice .model { font-size: 13px; }
  .message { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
  .switch { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); cursor: pointer; flex: 0 0 auto; }
  .switch input { width: 18px; height: 18px; margin: 0; accent-color: var(--red); }
  .mono { font-family: var(--mono); font-size: 12.5px; }
  .confirm { display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 14px; border: 1px solid var(--amber-border); background: rgba(224, 180, 92, 0.06); }
  .ask { font-size: 14.5px; font-weight: 600; color: var(--text); }
  .say { font-size: 13px; color: var(--muted); line-height: 1.5; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .list { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
  .strong { color: var(--text); }
  .dim { color: var(--dim); }
  .quiet { border-color: transparent; color: var(--muted); }
</style>
