<script lang="ts">
  // The phase plan: every phase in plan order, all at one level, with its number, file name,
  // title word for word and state, and a Details section for each phase that has run (PRD
  // AC-WATCH-01, AC-LOOK-03). The pull-request session is its last row once every leaf is
  // closed (AC-PR-05). An audit row that is a loop says which, with its maximum (loop 2 · max 4), with no mark for the
  // last loop; phase rows and sessions of test fixes carry none (Kiln Deliver When Audit Loops Run
  // Out AC-STOP-05). For a multi-repository PRD a Done row counts the repositories it pushed to,
  // its Details list them, and the pull-request row counts the pull requests (multi-repo AC-PRS-03).
  // Each implementation row says what it skipped, is skipping or will skip, and any step it ran
  // though asked to skip (Kiln Optional Implementation Steps AC-SHOW-03, mockups 3 to 5); an audit
  // at a limit of 0 says it is skipped for this PRD in place of its model, with no Change (AC-ZERO-03).
  // An audit counted from work done by hand says so in place of its model (Kiln Pick Up Work Built by Hand AC-HAND-02, mockup state 2).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { detailRows, openedLabel, preflightPill, rowFacts, rowPill, rowState, withPlannedPreflight, type RowState } from "../lib/progress.js";
  import { rowModelTarget } from "../lib/models.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { viewContext } from "../lib/view-context.js";
  import DetailsList from "./DetailsList.svelte";
  import NeedsYouThere from "./NeedsYouThere.svelte";
  import WaivedStatus from "./WaivedStatus.svelte";
  import type { IconName } from "./Icon.svelte";
  import PhaseCircle, { type CircleTone } from "./PhaseCircle.svelte";
  import Pill, { type PillTone } from "./Pill.svelte";
  import TierTag from "./TierTag.svelte";
  import RowModel from "./RowModel.svelte";
  import RequirementsPlan from "./RequirementsPlan.svelte";
  import { byHandText } from "../../../src/audit/audit-names.js";
  import { rowSkipsLine } from "../../../src/state/optional-steps.js";
  import { SKIPPED_FOR_PRD } from "../lib/optional-steps.js";
  import { workspaceKeptLine } from "../lib/workspace.js";
  import { planWaitLine, runsAloneWhy } from "../../../src/engine/parallel-view.js";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const opened = $derived(openedLabel(snapshot));
  // The Preflight row (build preflight AC-PREFLIGHT-08): planned before it is allocated, then an activity row.
  const rows = $derived(withPlannedPreflight(snapshot.activities ?? snapshot.phases, snapshot));
  const circleId = (row: (typeof rows)[number]) => row.kind === "delivery_audit" ? "DA" : row.kind === "test_audit" ? (row.fixing ? "FT" : "TA") : row.kind === "preflight" ? "PF" : row.kind === "final_delivery" && row.plannedActivity ? "PR" : row.kind === "merge" ? "M" : row.kind === "plan_push" ? "P" : row.id;
  // Every row says what it will run on, runs on or ran on (Kiln Phase Model Tiers AC-PICK-02).
  const underway = $derived(snapshot.feature.state !== "not_started");
  const { config, router } = viewContext();
  // What a row's Change changes: a phase its own choice, a Delivery audit or Test audit row this PRD's Audits choice (AC-PICK-03, AC-OTHER-01).

  const LOOKS: Record<RowState, { circle: CircleTone; pill: PillTone; icon?: IconName }> = {
    done: { circle: "done", pill: "green-tint", icon: "check" },
    split: { circle: "split", pill: "outline" },
    implementing: { circle: "implementing", pill: "red", icon: "spinner" },
    interrupted: { circle: "amber", pill: "amber-outline" },
    // Kiln can't tell whether its session still runs (Kiln Run It Again AC-LIVE-01).
    unconfirmed: { circle: "amber", pill: "amber-outline" },
    needs_you: { circle: "amber", pill: "amber", icon: "warning" },
    // Pausing after the session's process has ended (Kiln Run It Again AC-LIVE-01): amber outline, no spinner.
    pausing: { circle: "amber", pill: "amber-outline" },
    // Paused by Pause now (Kiln Pause Now AC-PAUSE-05): the neutral outline, as mockup frame 3 draws it.
    paused: { circle: "next", pill: "strong-outline" },
    waiting: { circle: "next", pill: "strong-outline", icon: "clock" },
    next: { circle: "next", pill: "strong-outline" },
    planned: { circle: "planned", pill: "dashed" },
  };
</script>

{#if snapshot.requirements}
<RequirementsPlan {snapshot} {connected} {now} />
{:else}
<section class="plan" class:restart-review={!!snapshot.restartReview} aria-labelledby="plan-h">
  <div class="head"><h2 id="plan-h" class="eyebrow">Phase plan</h2><span class="count">{snapshot.feature.phasesDone} of {snapshot.feature.phasesTotal} done</span></div>
  <ol>
    {#each rows as row (row.id)}
      {@const rowPauseNow = snapshot.inProgress?.find(phase => phase.phaseId === row.id)?.liveControl?.pauseNow ?? snapshot.liveControl?.pauseNow}
      {@const state = rowState(row, connected, rowPauseNow)}
      {@const rowFile = !connected && row.file ? (row.kind === "merge" ? row.file.replace(/(^| · )merging /, "$1merge ") : row.kind === "plan_push" ? row.file.replace(/(^| · )pushing /, "$1push ") : row.file) : row.file}
      {@const pill = preflightPill(row)}
      {@const look = pill?.warning ? { circle: "amber" as const, pill: "amber-outline" as const, icon: "warning" as const } : LOOKS[state]}
      {@const facts = rowFacts(row, state, now)}
      {@const accessible = Boolean(row.details || row.byHand) || snapshot.current?.phaseId === row.id || !!snapshot.inProgress?.some(phase => phase.phaseId === row.id) || ((snapshot.needsYou?.sessionId || snapshot.waiting?.sessionId) && (snapshot.needsYou?.phaseId === row.id || snapshot.waiting?.phaseId === row.id))}
      {@const link = phasePath(config.base, row.id)}
      {@const details = row.details ? detailRows(row.details, new Date(now)) : []}
      <li data-phase={row.id}>
        {#snippet title()}{#if accessible}<a class="title phase-link" href={link} onclick={(event) => routedClick(event, router, link)}>{row.title}<span aria-hidden="true"></span></a>{:else}<span class="title" class:quiet={state === "planned"}>{row.title}</span>{/if}{/snippet}
        <div class="row">
          <PhaseCircle id={circleId(row)} tone={look.circle} />
          <span class="names">{#if row.attended !== undefined || row.tier || row.runsAlone}<span class="title-line">{@render title()}{" "}{#if row.tier}<TierTag tier={row.tier} models={snapshot.settings.models} />{/if}{" "}{#if row.attended !== undefined}<NeedsYouThere text={row.attended} />{/if}{" "}{#if row.runsAlone}<span class="alone" title={runsAloneWhy(row.runsAlone)}>Runs alone</span>{/if}</span>{:else}{@render title()}{/if}{#if row.waits}<span class="wait" data-plan-wait>{planWaitLine(row.waits)}</span>{/if}{#if row.runsAlone}<span class="skips" data-runs-alone>Runs alone: {runsAloneWhy(row.runsAlone)}</span>{/if}{#if rowFile}<span class="file mono">{rowFile}</span>{/if}{#if row.byHand}<span class="by-hand">{byHandText(row.byHand)}</span>{:else if row.skippedByLimit}<span class="skipped-model">{SKIPPED_FOR_PRD}</span>{:else if row.model}<RowModel model={row.model} {underway} target={rowModelTarget(row)} agents={snapshot.agents} {connected} label={`${row.title} model`} decision={row.details ? undefined : row.launchDecision ?? (row.model.state === "ran_on" ? row.model : undefined)} unnamed={row.kind === "merge" || row.kind === "plan_push"} />{/if}{#if row.skips && rowSkipsLine(row.skips)}<span class="skips">{rowSkipsLine(row.skips)}</span>{/if}</span>
          <span class="state">
            {#if facts}<span class="facts">{facts}</span>{/if}
            <Pill tone={look.pill} icon={look.icon} spin={state === "implementing"}>{rowPill(row, state, opened, rowPauseNow)}</Pill>
            {#if row.waivedChecks || row.warnings?.length}<WaivedStatus {row} />{/if}
          </span>
        </div>
        {#if row.preflight?.found}<p class="found"><span class="term">Found</span>{row.preflight.found}</p>{/if}
        {#if row.preflight?.reason}<p class="found"><span class="term">Why</span>{row.preflight.reason}</p>{/if}
        <!-- A finished phase's own worktree that Kiln couldn't remove (Kiln Parallel Phases AC-TREE-02). -->
        {#if row.workspaceKept}<p class="found"><span class="term">Kept</span>{workspaceKeptLine(row.workspaceKept)}</p>{/if}
        {#if details.length && state !== "implementing" && state !== "unconfirmed" && state !== "interrupted" && state !== "pausing"}<DetailsList rows={details} indent />{/if}
      </li>
    {/each}
  </ol>
</section>
{/if}

<style>
  .plan { display: flex; flex-direction: column; gap: 6px; }
  .head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .count { font-size: 13px; color: var(--dim); }
  ol { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  li { display: flex; flex-direction: column; gap: 8px; padding: 16px 0; border-bottom: 1px solid var(--line); }
  li:last-child { border-bottom: 0; }
  /* The circle and the state line up with the title, not the middle of a tall row. */
  .row { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 16px; }
  .names { flex: 1 1 200px; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding-top: 5px; }
  .title { font-size: 16px; font-weight: 500; color: var(--text); }
  .title.quiet { color: var(--muted); }
  .phase-link { text-decoration: none; }
  .phase-link:hover { color: var(--red); text-decoration: underline; }
  .phase-link > span::after { content: " ›"; color: var(--red); }
  /* Inline, so the tier tag follows a long title's last word; with the word space between them, about 10px apart. The space keeps the words apart in the page's text. */
  .title-line { display: block; }
  .title-line > :global(*:not(:last-child)) { margin-right: 6px; }
  .file { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .by-hand { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .skipped-model { font-size: 13.5px; color: var(--muted); }
  .skips { font-size: 12.5px; color: var(--dim); }
  /* What an unstarted phase waits for, and why one runs alone (Kiln Parallel Phases AC-PAGE-04). */
  .wait { font-size: 13.5px; color: var(--muted); }
  .alone { display: inline-block; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--line-strong); font-size: 12px; color: var(--muted); }
  .state { flex: 0 0 auto; margin-top: 3px; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 12px; }
  .restart-review .state { max-width: 100%; }
  .restart-review .facts { white-space: normal; overflow-wrap: anywhere; }
  .facts { font-size: 13px; color: var(--dim); white-space: nowrap; }
  .found { margin: 0 0 0 44px; font-size: 13.5px; color: var(--muted); overflow-wrap: anywhere; }
  .found .term { display: inline-block; min-width: 56px; margin-right: 10px; color: var(--dim); }
</style>
