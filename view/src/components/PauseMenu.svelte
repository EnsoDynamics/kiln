<script lang="ts">
  // Pause, and the two choices it opens (Kiln Follow Your Run UI AC-PAUSE-01): now, or after what is in
  // progress, each with a line that says what it does or, for a session Kiln can't stop at once, what
  // happens instead. Pressing one acts at once.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { MESSAGE_FIRST, Pausing } from "../lib/pausing.svelte.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import Icon from "./Icon.svelte";

  // `down`: opens under the button, as it does over the cards.
  let { snapshot, connected, label, down = false }: { snapshot: Snapshot; connected: boolean; label: string; down?: boolean } = $props();
  const lock = instructionLock();
  const pausing = new Pausing(viewContext().config, () => snapshot);
  const words = $derived(snapshot.pause.words!);
  const uid = $props.id();
  let open = $state(false);
  let root: HTMLDivElement | undefined = $state();
  const why = (choice: { available: boolean; reason?: string }) => choice.available ? undefined : choice.reason;
  async function choose(act: () => Promise<void>) {
    await act();
    if (!pausing.reason) open = false;
  }
</script>

<svelte:window onpointerdown={(event) => { if (open && !root?.contains(event.target as Node)) open = false; }} onkeydown={(event) => { if (event.key === "Escape") open = false; }} />

<div class="at" bind:this={root}>
  <button type="button" class="button" aria-expanded={open} aria-controls="{uid}-menu" disabled={!connected || lock.held} data-pause onclick={() => (open = !open)}><Icon name="pause" size={14} />{label}</button>
  {#if open}
    <div class="menu" class:down id="{uid}-menu" role="group" aria-label={label} data-pause-menu>
      <button type="button" class="choice" disabled={!connected || lock.held || pausing.pressing || pausing.messageFirst || !words.now.available} data-pause-choice="now" onclick={() => choose(pausing.now)}><strong>{words.now.label}</strong><span>{words.now.line}</span>{#if pausing.messageFirst}<span>{MESSAGE_FIRST}</span>{:else if why(words.now)}<span>{why(words.now)}</span>{/if}</button>
      <button type="button" class="choice" disabled={!connected || lock.held || pausing.pressing || !words.after.available} data-pause-choice="after" onclick={() => choose(pausing.after)}><strong>{words.after.label}</strong><span>{words.after.line}</span>{#if why(words.after)}<span>{why(words.after)}</span>{/if}</button>
      {#if pausing.reason}<p role="alert">{pausing.reason}</p>{/if}
    </div>
  {/if}
</div>

<style>
  /* Placed from the row the button stands in, so it ends where that row does. */
  .menu { position: absolute; right: 0; bottom: calc(100% + 8px); z-index: 3; width: 320px; padding: 8px; box-sizing: border-box; border-radius: 14px; background: #24221d; border: 1px solid var(--line-stronger); display: flex; flex-direction: column; gap: 2px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5); }
  .menu.down { top: calc(100% + 8px); bottom: auto; }
  .choice { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 0; border-radius: 10px; background: none; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
  .choice:hover:not(:disabled) { background: rgba(237, 232, 221, 0.08); }
  .choice:disabled { cursor: not-allowed; }
  .choice:disabled strong { color: var(--dim); }
  strong { font-size: 14px; font-weight: 600; }
  .choice span { font-size: 13px; line-height: 1.45; color: var(--muted); }
  p { margin: 0; padding: 6px 12px; font-size: 13px; color: var(--amber); }
  /* On a phone the menu takes the width of the row it opens from. */
  @media (max-width: 640px) { .menu { left: 0; right: 0; width: auto; } }
</style>
