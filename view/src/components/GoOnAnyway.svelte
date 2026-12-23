<script lang="ts">
  // Going on without a fix (Kiln Follow Your Run UI AC-WAIVE-01, AC-WAIVE-02): a quiet choice beside
  // Check again that asks once, saying exactly what will happen, before anything is passed over. When
  // the check it runs finds something else, the question is drawn again from what it found.
  import { tick } from "svelte";
  import type { ItemChange, MarkCompleteOffer } from "../../../src/engine/waivers.js";
  import { changedNote } from "../lib/waivers.js";
  import BusyStatus from "./BusyStatus.svelte";

  // `lead`: it is the way on, and stands first, as where only Kiln's own record is out of date.
  let { offer, pending, disabled, changes, problem, lead = false, onconfirm, oncancel }: { offer: Extract<MarkCompleteOffer, { offered: true }>; pending: boolean; disabled: boolean; changes?: readonly ItemChange[] | undefined; problem?: string | undefined; lead?: boolean; onconfirm: () => void; oncancel?: () => void } = $props();
  const uid = $props.id();
  let asking = $state(false);
  let box: HTMLElement | undefined = $state();
  let link: HTMLButtonElement | undefined = $state();
  // The check it was asked about has run again, and nothing went on: the new question answers for itself.
  const asked = $derived(asking || pending || !!changes);
  async function ask() { asking = true; await tick(); box?.focus(); }
  async function cancel() { asking = false; oncancel?.(); await tick(); link?.focus(); }
</script>

{#if asked}
  <div class="question" role="alertdialog" aria-labelledby="{uid}-title" aria-describedby="{uid}-says" tabindex="-1" bind:this={box} data-going-on onkeydown={(event) => { if (event.key === "Escape" && !pending) { event.stopPropagation(); void cancel(); } }}>
    <h3 id="{uid}-title">{offer.heading}</h3>
    <div id="{uid}-says">
      {#if changes?.length}<p class="changed" role="status">{changedNote(changes)}</p>{:else if changes}<p class="changed" role="status">The result has changed since you were asked. Nothing was passed over.</p>{/if}
      {#each offer.sentence as sentence, index (index)}<p>{sentence}</p>{/each}
    </div>
    <div class="buttons">
      <button type="button" class="button yes" class:busy={pending} aria-busy={pending} {disabled} data-going-on-yes onclick={onconfirm}>{pending ? "Checking…" : offer.confirm}</button>
      <button type="button" class="button" disabled={pending} onclick={cancel}>Cancel</button>
    </div>
    {#if pending}<BusyStatus text="Checking once more, then going on." />{/if}
  </div>
{:else if lead}<button type="button" class="button solid" bind:this={link} {disabled} data-go-on onclick={ask}>{offer.label}</button>
{:else}<button type="button" class="link" bind:this={link} {disabled} data-go-on onclick={ask}>{offer.label}</button>{/if}
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}

<style>
  .link { align-self: flex-start; padding: 4px 0; border: 0; background: none; font: inherit; font-size: 14px; color: var(--muted); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; text-align: left; }
  .link:hover { color: var(--text); }
  .link:disabled { opacity: 0.45; cursor: not-allowed; }
  .solid { align-self: flex-start; }
  /* Beside Check again the question takes the line under it. */
  .question, .problem { flex: 1 1 100%; }
  .question { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--amber-border); min-width: 0; }
  .question:focus-visible { outline: 2px solid var(--amber); outline-offset: 2px; }
  h3 { margin: 0; font-size: 15px; line-height: 1.4; font-weight: 600; color: var(--text); }
  .question > div { display: flex; flex-direction: column; gap: 6px; }
  p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
  .changed, .problem { color: var(--amber); }
  .question > .buttons { flex-flow: row wrap; gap: 8px; margin-top: 4px; }
  .yes { min-height: 40px; border-color: var(--amber-border); color: var(--amber); white-space: normal; }
</style>
