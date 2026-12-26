<script lang="ts">
  // What a piece of work runs on and for how long (Kiln Follow Your Run UI AC-NOW-01), on its card and,
  // with the time it started, on its session's page (AC-SESSION-01).
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { capitalized } from "../lib/progress.js";
  import { clockTime, shortDuration, timingAt } from "../lib/time.js";

  // `width`: the room it has, once that is measured.
  let { strip, state, ended = false, now, started = false, tight = false, width = 0 }: { strip: WorkCardView["strip"]; state: WorkCardView["state"]; ended?: boolean | undefined; now: number; started?: boolean; tight?: boolean; width?: number } = $props();
  const moving = $derived(state === "running" || state === "pausing" && !ended);
  const ran = $derived(strip.timing ? timingAt(strip.timing, now).running : strip.startedAt && moving ? Math.max(0, now - Date.parse(strip.startedAt)) : undefined);
  const cells = $derived([
    ...(strip.agent ? [["Agent", strip.agent]] : []),
    ...(strip.model ? [["Model", strip.model]] : []),
    ...(strip.effort ? [["Effort", capitalized(strip.effort)]] : []),
    ...(started && strip.startedAt ? [["Started", clockTime(strip.startedAt, new Date(now))]] : []),
    ...(strip.waitingSince ? [["Waiting", shortDuration(Math.max(0, now - Date.parse(strip.waitingSince)))]] : ran !== undefined ? [[moving ? "Running" : "Ran for", shortDuration(ran)]] : state === "next" || moving ? [["Time", "Not started"]] : []),
  ] as [string, string][]);
</script>

<!-- Five cells don't fit across a phone. -->
{#if cells.length}<dl class="spec" class:tight class:pairs={width > 0 && width <= (tight ? 350 : 480)} data-strip>{#each cells as [term, value] (term)}<div><dt>{term}</dt><dd>{value}</dd></div>{/each}</dl>{/if}

<style>
  .spec { display: flex; flex-wrap: wrap; margin: 0; border: 1px solid rgba(237, 232, 221, 0.16); border-radius: 12px; min-width: 0; box-sizing: border-box; }
  .spec > div { display: flex; flex-direction: column; gap: 1px; padding: 8px 16px; border-left: 1px solid var(--line); min-width: 0; box-sizing: border-box; }
  .spec > div:first-child { border-left: 0; }
  dt { font-size: 11.5px; line-height: 1.55; color: var(--dim); }
  dd { margin: 0; font-size: 15px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .tight > div { flex: 1 1 auto; padding: 6px 10px; }
  .tight dt { font-size: 11px; }
  .tight dd { font-size: 13.5px; }
  @media (min-width: 641px) {
    .tight > div { padding: 4px 9px; }
    .tight dt, .tight dd { line-height: 1.4; }
    .tight dd { font-size: 13px; }
  }
  .pairs { display: grid; width: 100%; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pairs > div:nth-child(odd) { border-left: 0; }
  .pairs > div:nth-child(n + 3) { border-top: 1px solid var(--line); }
</style>
