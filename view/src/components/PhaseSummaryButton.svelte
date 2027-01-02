<script lang="ts">
  // Opens and closes a phase's Summary, beside the phase's name on its card and its plan row (Kiln Follow Your Run UI AC-PLAN-05).
  import type { PhaseSummary } from "../lib/phase-summary.svelte.js";
  import Icon from "./Icon.svelte";

  // Opening one asks Kiln, so while the connection is lost it can only be closed.
  let { summary, phase, controls, connected }: { summary: PhaseSummary; phase: string; controls: string; connected: boolean } = $props();
</script>

<button type="button" class="summary" aria-label={`Summary of phase ${phase}`} aria-expanded={summary.open} aria-controls={summary.open ? controls : undefined} data-phase-summary={phase} disabled={!connected && !summary.open} onclick={() => void summary.toggle()}>Summary<span class="chev" class:open={summary.open}><Icon name="chevron" size={12} /></span></button>

<style>
  .summary { display: inline-flex; align-items: center; gap: 5px; min-height: 44px; margin: -12px 0; padding: 0; border: 0; background: none; font-size: 13.5px; font-weight: 500; line-height: 1.35; color: var(--muted); white-space: nowrap; vertical-align: baseline; cursor: pointer; }
  .summary:hover:not(:disabled) { color: var(--text); }
  .summary:disabled { opacity: 0.5; cursor: default; }
  .chev { display: inline-flex; transform: rotate(90deg); transition: transform 0.15s; }
  .chev.open { transform: rotate(-90deg); }
  @media (prefers-reduced-motion: reduce) { .chev { transition: none; } }
</style>
