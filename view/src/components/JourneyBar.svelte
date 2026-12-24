<script lang="ts">
  // One bar from the first stage to the merge, on every page of a PRD (Kiln Follow Your Run UI
  // AC-JOURNEY-01 to AC-JOURNEY-03; mockups 1.1 to 7.6): its running and waiting time, the four
  // parts with where each stands, and a marker under how far the PRD is that says what Kiln is doing
  // or waiting for. Pressing a part opens its section of the plan; pressing the marker leads to what
  // it names. The parts, the fill and the marker's words come with the snapshot.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { JourneyPart } from "../../../src/engine/run-view.js";
  import { headerTotals } from "../lib/progress.js";
  import { shortDuration } from "../lib/time.js";
  import Icon from "./Icon.svelte";

  let { snapshot, connected, now, onPart, onMarker }: { snapshot: Snapshot; connected: boolean; now: number; onPart?: (part: JourneyPart) => void; onMarker?: () => void } = $props();
  const journey = $derived(snapshot.journey!);
  const totals = $derived(headerTotals(snapshot.feature, new Date(now)));
  const percent = $derived(Math.round(journey.fill * 1000) / 10);
  const words = (part: JourneyPart) => part.runningMs === undefined ? part.words : `${part.words} · ${shortDuration(part.runningMs)}`;
  const current = $derived(journey.parts.findIndex((part, index) => !part.done && journey.fill * 4 < index + 1));
  const marker = $derived(connected ? journey.marker.words : journey.marker.lastKnown ?? journey.marker.words);
  // A name cut short on a narrow screen shows in full once its part has been pressed.
  let whole = $state<string | undefined>(undefined);
</script>

<section class="bar" aria-labelledby="journey-h" data-journey>
  <div class="top">
    <h2 id="journey-h" class="eyebrow">Overall progress for this PRD</h2>
    {#if totals}
      <p class="totals" data-totals><span><b>{totals.running}</b> running</span><span aria-hidden="true">·</span><span><b>{totals.waiting}</b> waiting</span><span aria-hidden="true">·</span><span>{totals.since}</span></p>
    {:else if snapshot.feature.state === "not_started"}<p class="totals" data-totals>Not started yet</p>{/if}
  </div>
  <div class="parts">
    {#each journey.parts as part, index (part.key)}
      <button type="button" class="part" class:whole={whole === part.key} data-part={part.key} aria-label="{part.title}, {words(part)}" onclick={() => { whole = part.key; onPart?.(part); }}>
        <span class="nm" class:done={part.done}>{#if part.done}<span class="tick"><Icon name="check" size={13} /></span>{/if}{part.title}</span>
        <span class="sub" class:now={index === current && snapshot.feature.state !== "not_started"}>{words(part)}</span>
      </button>
    {/each}
  </div>
  <div class="track" role="img" aria-label="Overall progress: {journey.parts.map(part => `${part.title} ${words(part)}`).join(", ")}" data-fill={percent}>
    <span class="fill" style:width="{percent}%"></span>
    <span class="gap" style:left="25%"></span><span class="gap" style:left="50%"></span><span class="gap" style:left="75%"></span>
    <span class="dot {journey.marker.state}" style:left="{percent}%"></span>
  </div>
  <!-- The label sits under the end of the fill, and moves left only as far as it needs to stay whole. -->
  <div class="under"><span class="push" style:flex-basis="max(0px, calc({percent}% - 8px))"></span><button type="button" class="marker" data-marker onclick={() => onMarker?.()}>{marker}<Icon name="down" size={13} /></button></div>
</section>

<style>
  .bar { display: flex; flex-direction: column; gap: 10px; padding: 18px 24px 12px; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); box-sizing: border-box; min-width: 0; }
  .top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 16px; }
  .totals { margin: 0; display: flex; flex-wrap: wrap; gap: 0 7px; font-size: 13.5px; color: var(--dim); }
  .totals b { font-weight: 600; color: var(--text); }
  .parts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .part { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; min-width: 0; min-height: 44px; padding: 2px 8px 2px 0; border: 0; background: none; color: inherit; text-align: left; cursor: pointer; }
  .nm { max-width: 100%; box-sizing: border-box; font-size: 15px; font-weight: 600; color: var(--text); }
  .part:hover .nm { color: var(--red); }
  .tick { display: inline-block; vertical-align: -1px; color: var(--green); margin-right: 6px; }
  .tick > :global(svg) { display: block; }
  .sub { max-width: 100%; font-size: 13px; line-height: 1.35; color: var(--dim); overflow-wrap: anywhere; }
  .sub.now { color: var(--red); }
  .track { position: relative; height: 10px; border-radius: 999px; background: rgba(237, 232, 221, 0.16); }
  .fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 999px; background: var(--green); }
  .gap { position: absolute; top: 0; bottom: 0; width: 3px; margin-left: -1.5px; background: var(--panel); }
  .dot { position: absolute; top: 50%; width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 999px; background: var(--muted); box-shadow: 0 0 0 4px var(--panel); }
  .dot.running, .dot.setting_up { background: var(--red); }
  .dot.needs_you, .dot.pausing, .dot.interrupted, .dot.folder_missing { background: var(--amber); }
  .dot.merged { background: var(--green); }
  .under { display: flex; min-height: 26px; min-width: 0; }
  .push { flex: 0 1 0; min-width: 0; }
  .marker { flex: 0 0 auto; max-width: 100%; display: inline-flex; align-items: center; gap: 7px; min-height: 26px; padding: 0; border: 0; background: none; color: var(--text); font-size: 13.5px; font-weight: 600; line-height: 1.35; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
  .marker > :global(svg) { flex: none; }
  .marker:hover { color: var(--red); }
  @media (max-width: 640px) {
    .bar { padding: 16px 16px 10px; }
    .nm { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .whole .nm { overflow: visible; white-space: normal; overflow-wrap: anywhere; }
    .tick { display: none; }
    .sub { font-size: 12px; }
  }
  @media (max-width: 560px) {
    .part { padding-right: 5px; }
    .nm { font-size: 11px; letter-spacing: -0.03em; }
    .sub { font-size: 11.5px; }
  }
  @media (max-width: 360px) { .bar { padding: 16px 12px 10px; } .nm { font-size: 10px; } }
</style>
