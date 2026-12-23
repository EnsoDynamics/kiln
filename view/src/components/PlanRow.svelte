<script lang="ts">
  // One row of the plan (Kiln Follow Your Run UI AC-PLAN-01, AC-PLAN-03, AC-PLAN-04, AC-KEEP-01):
  // the mark in its circle, the title, which opens the session page of work that has a session, what
  // the row does or waits for, the model it runs on, its time and its state, and the row's own
  // details: a phase's file, repositories, skipped steps and commits, what a preflight found, an
  // audit counted from work done by hand, what feedback changed, and a folder Kiln couldn't remove.
  import { byHandText } from "../../../src/audit/audit-names.js";
  import type { PlanRowView } from "../../../src/engine/run-view.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { rowSkipsLine } from "../../../src/state/optional-steps.js";
  import { rowModelTarget } from "../lib/models.js";
  import { SKIPPED_FOR_PRD } from "../lib/optional-steps.js";
  import { planRowLook, rowSource, rowTimes } from "../lib/plan.js";
  import { plural } from "../lib/documents-found.js";
  import { detailRows, preflightPill } from "../lib/progress.js";
  import { skillVerb } from "../lib/requirements.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { clockTime } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import { checksWord } from "../lib/waivers.js";
  import { workspaceKeptLine } from "../lib/workspace.js";
  import DetailsList from "./DetailsList.svelte";
  import NeedsYouThere from "./NeedsYouThere.svelte";
  import PhaseCircle from "./PhaseCircle.svelte";
  import Pill from "./Pill.svelte";
  import RowModel from "./RowModel.svelte";
  import TierTag from "./TierTag.svelte";
  import WaivedStatus from "./WaivedStatus.svelte";

  let { row, snapshot, connected, now }: { row: PlanRowView; snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config, router } = viewContext();
  const { stage, phase } = $derived(rowSource(snapshot, row));
  // Before Start a phase is the documents' own.
  const found = $derived(row.source?.list === "documents" ? snapshot.documents?.plan?.phases.find(one => one.id === row.source!.id) : undefined);
  // A completion with a waived check never reads as passed: Complete, its count beside it (waivers AC-WAIVE-10).
  const report = $derived(row.state === "done" && phase ? preflightPill(phase) ?? (phase.waivedChecks ? { text: "Complete", warning: false } : undefined) : undefined);
  const look = $derived(report?.warning ? { circle: "amber" as const, pill: "amber-outline" as const, icon: "warning" as const, text: report.text, spin: undefined } : { ...planRowLook(row, connected), ...(report ? { text: report.text } : {}) });
  const times = $derived(rowTimes(row, now));
  const underway = $derived(snapshot.feature.state !== "not_started");
  const link = $derived(row.session ? `${phasePath(config.base, row.session)}${row.execution ? `?executionId=${encodeURIComponent(row.execution)}` : ""}` : undefined);
  const splitInto = $derived(phase?.splitInto ?? found?.splitInto);
  const tier = $derived(phase?.tier ?? found?.tier);
  const attended = $derived(phase?.attended ?? found?.attended);
  const over = $derived(row.state === "done" || row.state === "skipped" || row.state === "split");
  const target = $derived(over ? undefined : stage ? { stage: stage.key } : phase ? rowModelTarget(phase) : found ? { phase: found.id } : row.kind === "preflight" ? "preflight" as const : row.kind === "merge" ? "pull_request" as const : row.kind === "delivery_audit" || row.kind === "test_audit" ? "audits" as const : undefined);
  const details = $derived(phase?.details && row.kind !== "merge" && !["running", "pausing", "interrupted", "merging"].includes(row.state) ? detailRows(phase.details, new Date(now)) : []);
  const skips = $derived((phase?.skips ?? found?.skips) ? rowSkipsLine((phase?.skips ?? found?.skips)!) : undefined);
  const repositories = $derived(snapshot.feature.multiRepository && row.kind === "phase" ? phase?.repositories ?? found?.repositories ?? [] : []);
  /** What it pushed, who finished it and how long it stood still, beside its time. */
  const facts = $derived([
    times.waited ? `waited ${times.waited}` : undefined,
    row.state === "done" && phase?.finishedByPerson ? "finished by you" : undefined,
    row.state === "done" && phase?.audit?.personItems ? phase.audit.personItems.waiting ? `${plural(phase.audit.personItems.count, "item", "items")} for your review` : `listed ${plural(phase.audit.personItems.count, "item", "items")} for you` : undefined,
    row.state !== "done" ? undefined : phase?.pushedRepositoryCount !== undefined ? phase.pushedRepositoryCount > 0 ? `pushed to ${plural(phase.pushedRepositoryCount, "repository", "repositories")}` : undefined : (phase?.pushedSha ?? stage?.pushedSha) ? `pushed ${(phase?.pushedSha ?? stage?.pushedSha)!.slice(0, 7)}` : undefined,
    row.state === "done" && stage?.waivedChecks ? `${checksWord(stage.waivedChecks)} waived` : undefined,
  ].filter(one => one !== undefined));
  const stands = $derived(row.kind === "stage" || row.kind === "review" || row.kind === "next_stage");
</script>

<li data-plan-row={row.key} data-state={row.state} data-phase={row.kind === "phase" || row.kind === "split" ? row.key : undefined}>
  <div class="row">
    <PhaseCircle id={row.circle} tone={look.circle} />
    <div class="names">
      <span class="title-line">
        {#if link}<a class="title phase-link" href={link} title="Read the session" onclick={(event) => routedClick(event, router, link)}>{row.title}<span aria-hidden="true"></span></a>{:else}<span class="title" class:quiet={row.state === "planned" || row.state === "skipped"}>{row.title}</span>{/if}
        {#each row.tags ?? [] as tag (tag.text)}{" "}<span class="row-tag" title={tag.why}>{tag.text}</span>{#if tag.why}<span class="line why" data-runs-alone>{tag.why}</span>{/if}{/each}
        {#if attended !== undefined}{" "}<NeedsYouThere text={attended} />{/if}
      </span>
      {#if row.waits}<span class="line waits" data-plan-wait>{row.waits}</span>{/if}
      {#if stands && stage}
        {#if stage.skill}<span class="line">{skillVerb(stage)} <span class="mono skill">{stage.skill}</span>{#if stage.otherSkills?.length}, and also ran {#each stage.otherSkills as skill, at}{at ? ", " : ""}<span class="mono skill">{skill}</span>{/each}{/if}</span>{/if}
      {:else if tier}<TierTag {tier} models={snapshot.settings.models} words={row.line} />
      {:else if row.line}<span class="line">{row.line}</span>{/if}
      {#if row.kind === "split" && splitInto?.length}<span class="line">Split into {splitInto.join(", ")}</span>{/if}
      {#if row.kind === "phase" && phase?.file}<span class="line file mono">{phase.file}</span>{/if}
      {#if repositories.length}<span class="line">In {repositories.join(", ")}</span>{/if}
      {#if phase?.byHand}<span class="line">{byHandText(phase.byHand)}</span>
      {:else if row.state === "skipped"}<span class="line">{SKIPPED_FOR_PRD}</span>
      {:else if row.model && !(row.state === "split")}<RowModel model={row.model} {underway} {target} agents={snapshot.agents} {connected} label={`${row.title} model`} rememberSkill={stage && stage.key !== "kiln:next" ? stage.skill : undefined} decision={phase ? phase.details ? undefined : phase.launchDecision ?? (row.model.state === "ran_on" ? row.model : undefined) : stage && row.model.state !== "running_on" ? stage.launchDecision : undefined} unnamed={phase?.kind === "merge" || phase?.kind === "plan_push"} />{/if}
      {#if skips}<span class="line">{skips}</span>{/if}
      {#if stage}
        {#if stage.addedByKiln}<span class="line">{stage.addedByKiln === "early" ? "Added by Kiln: the method makes a review here only when asked" : "Added by Kiln: refreshed first only if the phase plan changed what the review is made from"}</span>{/if}
        {#if stage.key === "kiln:next" && snapshot.requirements?.standsAt}<span class="line">The first session finds where the PRD stands and runs its next stage. When it reports, the rows before that stage drop away and Kiln says which stage it continues from.</span>{/if}
        {#if stage.savedChoiceUnmatched}<span class="line">A choice saved for <code>{stage.savedChoiceUnmatched.skill}</code> no longer applies, since the plan no longer runs it. This stage runs on its default.</span>{/if}
        {#each stage.feedback ?? [] as applied}<span class="line">Feedback sent at {clockTime(applied.sentAt, new Date(now))}. Worked in and pushed at {clockTime(applied.appliedAt, new Date(now))}, in <code>{applied.commit.slice(0, 7)}</code>.</span>{/each}
      {/if}
      {#if phase?.preflight?.found}<span class="line found"><span class="term">Found</span>{phase.preflight.found}</span>{/if}
      {#if phase?.preflight?.reason}<span class="line found"><span class="term">Why</span>{phase.preflight.reason}</span>{/if}
      <!-- A finished phase's own worktree that Kiln couldn't remove (Kiln Parallel Phases AC-TREE-02). -->
      {#if phase?.workspaceKept}<span class="line found"><span class="term">Kept</span>{workspaceKeptLine(phase.workspaceKept)}</span>{/if}
      {#if facts.length}<span class="line facts">{facts.join(" · ")}</span>{/if}
      {#if details.length}<DetailsList rows={details} />{/if}
    </div>
    <div class="state">
      {#if times.running && row.state !== "planned" && row.state !== "next"}<span class="time">{times.running}</span>{/if}
      <Pill tone={look.pill} icon={look.icon} spin={look.spin === true}>{look.text}</Pill>
      {#if phase && (phase.waivedChecks || phase.warnings?.length)}<WaivedStatus row={phase} />{/if}
    </div>
  </div>
</li>

<style>
  li { padding: 13px 0; border-top: 1px solid rgba(237, 232, 221, 0.1); }
  .row { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px 16px; }
  .names { flex: 1 1 240px; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding-top: 4px; }
  .title-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .title { font-size: 15.5px; font-weight: 500; color: var(--text); overflow-wrap: anywhere; min-width: 0; }
  .title.quiet { color: var(--muted); }
  .phase-link { text-decoration: none; }
  .phase-link:hover { color: var(--red); text-decoration: underline; }
  .phase-link > span::after { content: " ›"; color: var(--red); }
  .row-tag { padding: 1px 9px; border-radius: 999px; border: 1px solid var(--line-strong); font-size: 12px; color: var(--muted); white-space: nowrap; }
  .line { font-size: 13px; line-height: 1.5; color: var(--dim); overflow-wrap: anywhere; }
  .waits { color: var(--muted); }
  .skill { font-size: 12.5px; }
  .file { font-size: 12.5px; }
  .term { display: inline-block; min-width: 46px; margin-right: 10px; color: var(--muted); }
  code { font-family: var(--mono); font-size: 12px; }
  .state { flex: 0 0 auto; margin-top: 3px; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 12px; max-width: 100%; }
  .time { font-size: 13px; color: var(--dim); white-space: nowrap; }
  @media (max-width: 640px) {
    .row { gap: 10px 12px; }
    .names { flex: 1 1 120px; }
    .state { flex-direction: column; align-items: flex-end; gap: 4px; }
  }
</style>
