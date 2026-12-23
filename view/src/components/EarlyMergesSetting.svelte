<script lang="ts">
  // The settings' Allow early merges after Start (Kiln Development Deployments AC-PERMIT-04; the Kiln Run
  // Settings and Early Merges prototype): a switch, changeable at any point in the run. Switching it on asks
  // first, naming each repository with its base branch and that their CI/CD may deploy as soon as a merge
  // lands; switching it off asks nothing. A change waiting for the next session says so. Beneath it, the
  // collapsed "What Kiln does in each repository" list carries the statement of what Kiln may do (Kiln After
  // Delivery AC-MERGE-08, multi-repo AC-PRS-04). `choice` draws the requirements' Start the build version:
  // a plain checkbox, as on Documents found, with no confirmation and no list. `children` is drawn between the
  // switch and the list: Auto merge when done, which the list's merge line follows (Kiln After Delivery AC-MERGE-10).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { repositoryLines } from "../../../src/engine/authority-statement.js";
  import { changeSettings } from "../lib/api.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import { mergeAgent } from "../lib/agents.js";
  import Icon from "./Icon.svelte";
  import type { Snippet } from "svelte";

  let { snapshot, connected, working = false, choice = false, children }: { snapshot: Snapshot; connected: boolean; working?: boolean; choice?: boolean; children?: Snippet } = $props();
  const lock = instructionLock();
  const { config } = viewContext();
  const uid = $props.id();
  const view = $derived(snapshot.settings.earlyMerges);
  let confirming = $state(false);
  let saving = $state(false);
  let reason = $state<string | undefined>(undefined);
  const on = $derived(view?.on ?? false);
  const help = $derived(on ? "Kiln may merge into each base branch when a phase needs a deployment to check its work." : "Kiln keeps all work on the feature branch for review.");
  const pendingLine = $derived(view?.pending ? (on ? "Starts with the next session." : "Off from the next session. Merges already made stay merged.") : undefined);
  // A repository set up after early merges were allowed isn't covered until the switch is turned on again (AUTH-003).
  const uncovered = $derived(on && view && !view.pending ? view.targets.filter(one => !view.covered.some(row => row.repository === one.repository && row.baseBranch === one.baseBranch)) : []);
  const several = $derived(snapshot.feature.multiRepository);
  const lines = $derived(repositoryLines(mergeAgent(snapshot), on, several, snapshot.settings.autoMerge?.on === true));

  async function save(enabled: boolean) {
    saving = true;
    const answer = await changeSettings(config, { earlyMerges: enabled });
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

{#snippet branches()}
  {#each view?.targets ?? [] as row (`${row.repository} ${row.baseBranch}`)}<span><span class="mono strong">{row.label}</span> <span class="dim">into</span> <span class="mono strong">{row.baseBranch}</span></span>{/each}
{/snippet}

{#if view}
  {#if choice}
    <div class="early choice" data-early-merges>
      <div class="row">
        <div class="words"><span class="name" id="{uid}-h">Allow early merges</span><span class="help">{help}</span></div>
        <label class="switch"><input type="checkbox" checked={on} disabled={lock.on || !connected || saving} aria-labelledby="{uid}-h" onchange={toggle} />{on ? "On" : "Off"}</label>
      </div>
      {#if on}<div class="covers"><span>Covers each repository’s base branch:</span>{@render branches()}<span class="dim">Their CI/CD may deploy as soon as a merge lands.</span></div>{/if}
      {#if reason}<span class="message" role="alert">{reason}</span>{/if}
    </div>
  {:else}
    <div class="early" role="group" aria-labelledby="{uid}-h" data-early-merges>
      <div class="row">
        <div class="words">
          <span class="label" id="{uid}-h">Allow early merges</span><span class="help">{help}</span>
          {#if pendingLine}<span class="pending">{pendingLine}</span>{/if}
          {#each uncovered as row (`${row.repository} ${row.baseBranch}`)}<span class="pending">{row.label} into {row.baseBranch} isn’t covered. Switch off and on again to cover it.</span>{/each}
        </div>
        <label class="switch"><input type="checkbox" checked={on} disabled={lock.on || !connected || saving || confirming} aria-label="Allow early merges" onchange={toggle} />{on ? "On" : "Off"}</label>
      </div>
      {#if confirming}
        <div class="confirm" role="alertdialog" aria-labelledby="{uid}-confirm">
          <span class="ask" id="{uid}-confirm">Let Kiln merge into {view.targets.length === 1 ? "this branch" : "these branches"} before the PRD finishes?</span>
          <div class="list">{@render branches()}</div>
          <span class="say">Their CI/CD may deploy as soon as a merge lands. Required checks and reviews still apply.{working ? " The session working now carries on without it; the next one can merge." : ""}</span>
          <div class="actions"><button type="button" class="button solid small" disabled={lock.on || !connected || saving} onclick={() => save(true)}>Allow early merges</button><button type="button" class="button small quiet" disabled={saving} onclick={() => (confirming = false)}>Cancel</button></div>
        </div>
      {/if}
      {#if reason}<span class="message" role="alert">{reason}</span>{/if}
      {@render children?.()}
      <details class="does">
        <summary><span class="chev"><Icon name="chevron" size={12} /></span>What Kiln does in {several ? "each repository" : "this repository"}</summary>
        <ul>{#each lines as line (line.text)}<li><span class="mark" class:yes={line.allowed}><Icon name={line.allowed ? "check" : "cross"} size={14} /></span><span>{line.text}</span></li>{/each}</ul>
      </details>
    </div>
  {/if}
{/if}

<style>
  .early { display: flex; flex-direction: column; gap: 12px; }
  .row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .words { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .label { font-size: 12.5px; color: var(--dim); }
  .name { font-size: 14.5px; color: var(--text); }
  .help { font-size: 13px; color: var(--dim); line-height: 1.5; }
  .pending { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
  .message { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
  .switch { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); cursor: pointer; flex: 0 0 auto; }
  .switch input { width: 18px; height: 18px; margin: 0; accent-color: var(--red); }
  .covers, .list { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted); }
  .covers { gap: 6px; }
  .mono { font-family: var(--mono); font-size: 12.5px; }
  .strong { color: var(--text); }
  .dim { color: var(--dim); }
  .confirm { display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 14px; border: 1px solid var(--amber-border); background: rgba(224, 180, 92, 0.06); }
  .ask { font-size: 14.5px; font-weight: 600; color: var(--text); }
  .say { font-size: 13px; color: var(--muted); line-height: 1.5; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .quiet { border-color: transparent; color: var(--muted); }
  .does > summary { list-style: none; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; min-height: 32px; font-size: 13px; color: var(--muted); }
  .does > summary::-webkit-details-marker { display: none; }
  .chev { display: inline-flex; transition: transform 0.15s; }
  .does[open] .chev { transform: rotate(90deg); }
  .does ul { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 7px; font-size: 13px; color: var(--muted); line-height: 1.5; }
  .does li { display: grid; grid-template-columns: 14px minmax(0, 1fr); gap: 10px; align-items: start; }
  .mark { margin-top: 3px; color: var(--dim); }
  .mark.yes { color: var(--green); }
</style>
