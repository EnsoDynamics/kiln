<script lang="ts">
  // The plan, one list from the first stage to the merge, whichever way the run started and however
  // far it has got (Kiln Follow Your Run UI AC-PLAN-01, AC-PLAN-03, AC-PLAN-04; mockups 2.3, 4.5 and
  // 4.10): Requirements, Phases, Audits and Merge, each with its count and time or state, and its
  // rows. The rows and their words come with the snapshot; the Requirements section also holds where
  // the stages were read from (AC-KEEP-01).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { PlanSection } from "../../../src/engine/run-view.js";
  import { PlanSections } from "../lib/plan-sections.svelte.js";
  import { shortDuration } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import Icon from "./Icon.svelte";
  import PlanReading from "./PlanReading.svelte";
  import PlanRow from "./PlanRow.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const sections = viewContext().planSections ?? new PlanSections();
  const plan = $derived(snapshot.plan!);
  const underway = (section: PlanSection) => section.rows.some(row => row.state === "running" || row.state === "merging");
  /** While the connection is lost, a section's work is only what was last known. */
  const standing = (section: PlanSection) => section.runningMs !== undefined ? shortDuration(section.runningMs) : !connected && section.standing && section.rows.some(row => ["running", "merging", "pausing", "waiting"].includes(row.state)) ? `Last known: ${section.standing}` : section.standing;
</script>

<div class="plan">
  {#each plan.sections as section (section.key)}
    {@const open = sections.isOpen(section)}
    <section id="plan-{section.key}" class="section" aria-labelledby="plan-{section.key}-h" data-plan-section={section.key}>
      <h2 id="plan-{section.key}-h"><button type="button" class="head" aria-expanded={open} aria-controls="plan-{section.key}-rows" onclick={() => sections.toggle(section)}>
        <span class="chev" class:open><Icon name="chevron" size={14} /></span><span class="name">{section.title}</span>{#if section.count}<span class="count">{section.count}</span>{/if}
        {#if standing(section)}<span class="standing" class:now={connected && underway(section)}>{standing(section)}</span>{/if}
      </button></h2>
      <div id="plan-{section.key}-rows" hidden={!open}>
        {#if section.key === "requirements" && snapshot.requirements}<PlanReading {snapshot} {connected} {now} />{/if}
        {#if section.rows.length}<ol>{#each section.rows as row (row.key)}<PlanRow {row} {snapshot} {connected} {now} />{/each}</ol>{/if}
        {#if section.line}<p class="note">{section.line}</p>{/if}
        {#if section.key === "audits" && snapshot.auditHistoryUnavailable}<p class="note">Automatic audit history is unavailable for this historical completion.</p>{/if}
      </div>
    </section>
  {/each}
</div>

<style>
  .plan { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .section { border-bottom: 1px solid var(--line); padding-bottom: 4px; scroll-margin-top: 16px; min-width: 0; }
  h2 { margin: 0; font: inherit; }
  .head { width: 100%; min-height: 48px; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; padding: 8px 0; border: 0; background: none; color: var(--text); text-align: left; cursor: pointer; }
  .chev { color: var(--dim); display: inline-flex; transition: transform 0.15s; }
  .chev.open { transform: rotate(90deg); }
  .name { font-size: 16.5px; font-weight: 600; }
  .head:hover .name { color: var(--red); }
  .count { font-size: 13.5px; color: var(--dim); }
  .standing { margin-left: auto; min-width: 0; font-size: 13px; color: var(--dim); overflow-wrap: anywhere; }
  .standing.now { color: var(--red); }
  ol { list-style: none; margin: 0; padding: 0; }
  .note { margin: 0; padding: 12px 0; font-size: 13.5px; color: var(--dim); line-height: 1.5; }
  @media (prefers-reduced-motion: reduce) { .chev { transition: none; } }
</style>
