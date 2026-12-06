<script lang="ts">
  // Changing models on a page that shows no phase plan: Needs you, the stopped-phase page and the
  // waiting page (Kiln Phase Model Tiers AC-PICK-03, AC-OTHER-01, AC-FALLBACK-01; mockup 5, state
  // E). Every row that hasn't started offers its Change here, the stopped or waiting activity's
  // first, then the Models card's two settings and its Change in Model defaults link, with no
  // control of its own (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-02). The planned
  // Preflight row and the planned or allocated pull request row are listed like phases, and their
  // Change sets this PRD's Preflight choice and its Pull request choice (Kiln Preflight and Pull
  // Request Models AC-SPLIT-01).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { rowModelTarget } from "../lib/models.js";
  import { withPlannedPreflight } from "../lib/progress.js";
  import ModelsCard from "./ModelsCard.svelte";
  import RowModel from "./RowModel.svelte";
  import TierTag from "./TierTag.svelte";

  let { snapshot, phaseId, connected }: { snapshot: Snapshot; phaseId: string | undefined; connected: boolean } = $props();
  type Row = Snapshot["phases"][number];
  const targetOf = rowModelTarget;
  const rows = $derived.by(() => {
    const all = withPlannedPreflight(snapshot.activities ?? snapshot.phases, snapshot).filter(row => row.model?.change && targetOf(row));
    return [...all.filter(row => row.id === phaseId), ...all.filter(row => row.id !== phaseId)];
  });
  // A requirements run's stages that haven't started, the stopped or waiting one first, each with its Change and remember box (Kiln Requirements Stages AC-MODEL-01, AC-MODEL-03, AC-MODEL-06).
  const stages = $derived.by(() => {
    const all = (snapshot.requirements?.rows ?? []).filter(row => row.key !== "build" && row.state !== "done" && row.model?.change);
    const stopped = all.filter(row => row.activityId !== undefined && `req-${row.activityId}` === phaseId);
    return [...stopped, ...all.filter(row => !stopped.includes(row))];
  });
  const circle = (row: Row) => row.kind === "delivery_audit" ? "DA" : row.kind === "test_audit" ? "TA" : row.kind === "preflight" ? "PF" : row.kind === "final_delivery" ? "PR" : row.id;
</script>

{#if !snapshot.feature.completedAt}
<section class="card model-changes" aria-labelledby="model-changes-h">
  <h2 id="model-changes-h" class="eyebrow">Models</h2>
  {#if stages.length}
    <ul>
      {#each stages as row, index (row.key + index)}
        <li data-stage={row.key}>
          <span class="title-line"><span class="title">{row.title}</span>{#if row.skill}<span class="skill mono">{row.skill}</span>{/if}</span>
          <RowModel model={row.model!} underway={true} target={{ stage: row.activityId ?? row.key }} agents={snapshot.agents} {connected} label={`${row.title} model`} rememberSkill={row.key === "kiln:next" ? undefined : row.skill} />
        </li>
      {/each}
    </ul>
  {/if}
  {#if rows.length}
    <ul>
      {#each rows as row (row.id)}
        <li data-phase={row.id}>
          <span class="title-line"><span class="circle mono">{circle(row)}</span><span class="title">{row.title}</span>{#if row.tier}<TierTag tier={row.tier} models={snapshot.settings.models} />{/if}</span>
          <RowModel model={row.model!} underway={true} target={targetOf(row)} agents={snapshot.agents} {connected} label={`${row.title} model`} />
        </li>
      {/each}
    </ul>
  {/if}
  <ModelsCard {snapshot} heading={false} />
</section>
{/if}

<style>
  .model-changes { display: flex; flex-direction: column; gap: 14px; }
  .eyebrow { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; border-bottom: 1px solid var(--line); padding-bottom: 14px; }
  li { display: flex; flex-direction: column; gap: 2px; }
  .title-line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .circle { display: inline-flex; align-items: center; justify-content: center; min-width: 28px; height: 28px; padding: 0 6px; border-radius: 999px; border: 1px solid var(--line-strong); font-size: 12.5px; color: var(--muted); box-sizing: border-box; }
  .title { font-size: 15px; color: var(--text); }
  .skill { font-size: 12.5px; color: var(--dim); }
</style>
