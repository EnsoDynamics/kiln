<script lang="ts">
  // What a phase delivers, in its document's own words, and the way to the whole document
  // (Kiln Follow Your Run UI AC-PLAN-05). A document without a summary says so and still opens.
  import DocumentText from "./DocumentText.svelte";
  import { viewContext } from "../lib/view-context.js";
  import type { PhaseSummary } from "../lib/phase-summary.svelte.js";

  let { summary, id }: { summary: PhaseSummary; id: string } = $props();
  const found = $derived(summary.document);
  const { documentPanel } = viewContext();
</script>

<div class="text" {id} data-phase-summary-text aria-live="polite">
  {#if found}
    {#if found.summary}<DocumentText markdown={found.summary} />{:else}<p>This phase’s document has no summary.</p>{/if}
    <button type="button" class="read" onclick={() => documentPanel?.show(found)}>Read the phase document</button>
  {:else}<p>{summary.problem ?? "Reading the phase’s document…"}</p>{/if}
</div>

<style>
  .text { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; max-width: 820px; min-width: 0; font-size: 14.5px; line-height: 1.6; color: var(--muted); overflow-wrap: anywhere; }
  p { margin: 0; }
  .read { min-height: 44px; margin: -6px 0; padding: 0; border: 0; background: none; color: var(--muted); font-size: 13.5px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .read:hover { color: var(--text); }
</style>
