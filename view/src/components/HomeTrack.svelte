<script lang="ts">
  // A home line's track (Kiln Home Next Step AC-PATH-01 to 08; the mockup's track): Source material and
  // Merge as marks at its two ends, and PRD, Technical design, Review & plan, Build and Audits as bars
  // between them, sized 4, 5, 2.4, 8 and 3 so every line's track aligns, each cut into its steps. A done
  // step is filled, the highlighted one a hollow outline (red, or green on a line Kiln is working), the
  // rest faint; the stage it is in has its name in bold. Every piece is a button: hovering it or moving
  // focus to it opens its tip, and its accessible name says the same. Escape closes the tip. Which tip
  // is open is this line's own state, kept across the list's refreshes since pieces are keyed by step. An end's
  // name is as wide bold as plain, so a highlighted end mark moves no line's bars.
  import type { TrackStage, TrackStep } from "../../../src/home/track.js";
  import { STAGE_WIDTHS, trackStatusWords, trackStepLabel } from "../lib/home.js";

  let { track, working = false, lead, connected = true }: { track: TrackStage[]; working?: boolean; lead?: string; connected?: boolean } = $props();
  let tip = $state<string | undefined>();

  const highlighted = (step: TrackStep) => step.status === "next" || step.status === "running_now" || step.status === "waiting_for_usage" || step.status === "needs_you";
  const current = (stage: TrackStage) => stage.steps.some(highlighted);
  const finished = (stage: TrackStage) => stage.steps.every(step => step.status === "done" || step.status === "skipped");
  const ends = $derived({ source: track.find(stage => stage.key === "source"), merge: track.find(stage => stage.key === "merge") });
  const bars = $derived(track.filter(stage => stage.key !== "source" && stage.key !== "merge"));
  const hide = (key: string) => { if (tip === key) tip = undefined; };
</script>

{#snippet piece(step: TrackStep, stage: string, mark: boolean, right: boolean)}
  <span class="holder" class:mark>
    <button type="button" class="piece" data-step={step.key} data-status={step.status} aria-label={trackStepLabel(step, stage, lead, connected)}
      onmouseenter={() => (tip = step.key)} onmouseleave={() => hide(step.key)} onfocus={() => (tip = step.key)} onblur={() => hide(step.key)}
      onkeydown={(event) => { if (event.key === "Escape") hide(step.key); }}>
      <span class="shape {step.status}" class:dot={mark} class:green={connected && working && highlighted(step)}></span>
    </button>
    {#if tip === step.key}
      <span class="tip" class:right role="tooltip">
        <span class="tip-status {step.status}" class:green={connected && working && highlighted(step)}>{trackStatusWords(step.status, lead, connected)}</span>
        <span class="tip-name">{step.title}</span>
        {#if step.skill}<span class="tip-skill mono">{step.skill}</span>{/if}
        {#if step.reason}<span class="tip-why">{step.reason}</span>{/if}
      </span>
    {/if}
  </span>
{/snippet}

<div class="track" data-track>
  {#if ends.source}
    <div class="end">
      <span class="name" class:now={current(ends.source)} class:done={finished(ends.source)} data-name={ends.source.name}>{ends.source.name}</span>
      {#each ends.source.steps as step (step.key)}{@render piece(step, ends.source.name, true, false)}{/each}
    </div>
  {/if}
  <div class="bars">
    {#each bars as stage (stage.key)}
      <div class="stage" data-stage={stage.key} style:flex={`${STAGE_WIDTHS[stage.key]} 1 0`}>
        <span class="name" class:now={current(stage)} class:done={finished(stage)} title={stage.name}>{stage.name}</span>
        <div class="pieces">{#each stage.steps as step (step.key)}{@render piece(step, stage.name, false, stage.key === "build" || stage.key === "audits")}{/each}</div>
      </div>
    {/each}
  </div>
  {#if ends.merge}
    <div class="end right">
      <span class="name" class:now={current(ends.merge)} data-name={ends.merge.name}>{ends.merge.name}</span>
      {#each ends.merge.steps as step (step.key)}{@render piece(step, ends.merge.name, true, true)}{/each}
    </div>
  {/if}
</div>

<style>
  .track { display: flex; align-items: flex-start; gap: 18px; }
  .end { flex: none; display: flex; flex-direction: column; align-items: flex-start; }
  .end.right { align-items: flex-end; }
  .bars { flex: 1 1 0; min-width: 0; display: flex; align-items: flex-start; gap: 12px; }
  .stage { min-width: 0; display: flex; flex-direction: column; }
  .name { font-size: 12.5px; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--dim); }
  .name.done { color: var(--muted); }
  .name.now { font-weight: 600; color: var(--text); }
  /* An end's name takes the width of its bold form whether or not it is bold, so a highlighted end mark leaves every line's bars where they are (AC-PATH-06). */
  .end .name { display: inline-flex; flex-direction: column; }
  .end .name::after { content: attr(data-name); font-weight: 600; height: 0; overflow: hidden; visibility: hidden; }
  .pieces { display: flex; gap: 3px; }
  .holder { position: relative; flex: 1 1 0; min-width: 0; display: flex; }
  .holder.mark { flex: none; }
  .piece { flex: 1 1 0; min-width: 0; height: 24px; padding: 0; border: 0; background: none; cursor: default; display: flex; align-items: center; }
  .mark .piece { padding: 0 4px; margin: 0 -4px; }
  .shape { flex: 1 1 0; height: 8px; border-radius: 4px; background: rgba(237, 232, 221, 0.14); }
  .shape.dot { flex: none; width: 8px; border-radius: 50%; }
  .shape.done { background: var(--muted); }
  .shape.next, .shape.running_now, .shape.waiting_for_usage, .shape.needs_you { background: transparent; box-shadow: inset 0 0 0 1.5px var(--red); }
  .shape.green { box-shadow: inset 0 0 0 1.5px var(--green); }
  .tip { position: absolute; top: 28px; left: 0; z-index: 5; width: max-content; max-width: 320px; padding: 10px 14px; border-radius: 10px; background: #2a2822; border: 1px solid var(--line-stronger); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55); display: flex; flex-direction: column; gap: 3px; text-align: left; pointer-events: none; }
  .tip.right { left: auto; right: 0; }
  .tip-status { font-size: 11px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
  .tip-status.done { color: var(--muted); }
  .tip-status.next, .tip-status.running_now, .tip-status.waiting_for_usage, .tip-status.needs_you { color: var(--red); }
  .tip-status.green { color: var(--green); }
  .tip-name { font-size: 13.5px; font-weight: 600; line-height: 1.35; color: var(--text); }
  .tip-skill { font-size: 12px; color: var(--muted); }
  .tip-why { font-size: 12.5px; line-height: 1.4; color: var(--muted); }
  .mono { font-family: var(--mono); }
</style>
