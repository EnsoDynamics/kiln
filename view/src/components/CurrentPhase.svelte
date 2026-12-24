<script lang="ts">
  // The phase being implemented, full width above the plan (PRD AC-WATCH-03): its number and
  // title, when it started, its progress steps (AC-WATCH-04), the last thing seen in the session,
  // its latest output line, a link to its live output, and its own Details. Once the view has
  // lost Kiln it is dimmed and relabelled "Last seen" (technical design, "Connection"). For a
  // multi-repository PRD the Details' Commits are grouped by repository, as Complete's Details
  // draw them (multi-repo AC-SHOW-01).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { PREFLIGHT_HEADING } from "../../../src/engine/preflight.js";
  import { commitsAcross, commitsByRepository, commitsLine, modelAndEffort, phaseOfTotal, PR_ID, sessionClock, type DetailRow } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { ago, clockTime, elapsed, timingText } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import CheckingSession from "./CheckingSession.svelte";
  import DetailsList from "./DetailsList.svelte";
  import AfterFinalFeedbackBar from "./AfterFinalFeedbackBar.svelte";
  import Icon from "./Icon.svelte";
  import TerminalOutputRow from "./TerminalOutputRow.svelte";
  import PhaseCircle from "./PhaseCircle.svelte";
  import StepsRow from "./StepsRow.svelte";
  import { fallbackStory, TIER_LABELS } from "../lib/models.js";
  import { inUseAgent } from "../lib/agents.js";
  import { stageOfTotal, stagePosition } from "../lib/requirements.js";
  import { activityKeyKind } from "../../../src/state/activity-keys.js";
  import { bringingInHeading, bringingInLine, CHECKING_SESSION } from "../../../src/engine/parallel-view.js";

  // `bringingIn`: at Merge back, the phases done since it started whose work it brings in (Kiln Parallel Phases AC-PAGE-02).
  // `pausing`: a Pause now is finishing its current step, so its card reads Pausing (AC-PAGE-01, Kiln Pause Now AC-PAUSE-05).
  let { snapshot, connected, now, bringingIn: given, pausing = false }: { snapshot: Snapshot; connected: boolean; now: number; bringingIn?: string[]; pausing?: boolean } = $props();
  const { config, router } = viewContext();

  const current = $derived(snapshot.current!);
  // Kiln can't tell whether the session still runs (Kiln Run It Again AC-LIVE-01): the card says so, and nothing on it moves until it can.
  const checking = $derived(connected ? current.unconfirmed : undefined);
  const live = $derived(connected && !checking);
  const bringingIn = $derived(given ?? current.bringingIn);
  const row = $derived((snapshot.activities ?? snapshot.phases).find((phase) => phase.id === current.phaseId));
  const isPr = $derived(current.phaseId === PR_ID);
  const isPreflight = $derived(row?.kind === "preflight");
  // A requirements stage (Kiln Requirements Stages AC-STAGE-03, mockup 6): its place in the plan, its title and the skill it runs; no build steps.
  const isStage = $derived(activityKeyKind(current.phaseId) === "requirements");
  const stage = $derived(isStage ? stagePosition(snapshot, current.phaseId) : undefined);
  const isFinalFeedback = $derived(isStage && !!snapshot.requirements?.afterFinalFeedback && !!stage?.row.key.startsWith("kiln:feedback"));
  const nowDate = $derived(new Date(now));
  // A tool call the session has waited on for a minute or more (Kiln Phase Progress Steps AC-PROG-02).
  const runningFor = $derived.by(() => {
    const since = current.runningToolCall ? Date.parse(current.runningToolCall.since) : NaN;
    return now - since >= 60_000 ? elapsed(now - since) : undefined;
  });
  const link = $derived(phasePath(config.base, current.phaseId));
  const commits = $derived(current.repositories.flatMap((repository) => repository.commits));
  const details = $derived.by((): DetailRow[] => {
    const session = current.sessionId ? [{ term: "Session", value: current.sessionId, mono: true as const }] : [];
    const model = { term: "Model", value: modelAndEffort(current.model, current.effort) };
    if (snapshot.feature.multiRepository) {
      const grouped = commits.length > 0 ? { commits: commitsByRepository(snapshot, current.repositories) } : {};
      return [model, ...(isPr ? [] : [{ term: "Commits", value: commitsAcross(commits.length, current.repositories.length), ...grouped }]), ...session];
    }
    return [
      model,
      { term: "Worktree", value: current.worktreePath ?? snapshot.settings.worktreePath, mono: true },
      { term: "Branch", value: current.branch ?? snapshot.settings.featureBranch, mono: true },
      ...(isPr ? [] : [{ term: "Commits", value: commitsLine(commits.length, commits[0]?.sha) }]),
      ...session,
    ];
  });
  // An activity that started on the fallback says so on its card (Kiln Phase Model Tiers AC-FALLBACK-03).
  const story = $derived(fallbackStory(current.fallback, isPreflight ? "preflight" : row?.kind?.endsWith("audit") ? "audit" : isPr ? "session" : "phase", current.choice?.agent));
</script>

<section class="now" class:lost={!connected} class:checking={!!checking} aria-labelledby="now-h-{current.phaseId}">
  <div class="top">
    <div class="name">
      <PhaseCircle id={isStage ? stage?.mark ?? "R" : row?.kind === "delivery_audit" ? "DA" : row?.kind === "test_audit" ? "TA" : isPreflight ? "PF" : current.phaseId} tone={live ? "implementing" : "amber"} />
      <div class="words"><span class="eyebrow">{isFinalFeedback && !checking ? (connected ? "Feedback from the final review" : "Last seen · feedback from the final review") : `${checking ? CHECKING_SESSION : connected ? pausing ? "Pausing" : isStage ? "Now" : isPreflight ? "Now checking" : row?.kind?.endsWith("audit") ? "Now auditing" : "Now implementing" : "Last seen"}${isPreflight ? "" : ` · ${isStage ? stageOfTotal(stage).toLowerCase() : phaseOfTotal(snapshot, current.phaseId)}`}`}</span><h2 id="now-h-{current.phaseId}">{isFinalFeedback ? (live ? "A fresh session is working in your feedback" : "Applying your feedback") : isStage ? stage?.row.title ?? "Requirements stage" : isPreflight ? PREFLIGHT_HEADING : row?.title ?? ""}</h2></div>
    </div>
    <!-- The row's choice and, for a phase, its tier (Kiln Phase Model Tiers AC-PICK-02). -->
    <span class="meta">{current.choice?.agent ?? current.agent ?? inUseAgent(snapshot)?.agent} · {modelAndEffort(current.choice?.modelName ?? current.model, current.choice ? current.choice.effort : current.effort)}{#if current.tier || current.startedAt}<br />{#if current.tier}{TIER_LABELS[current.tier.value]} phase{#if current.startedAt}{" · "}{/if}{/if}{#if current.startedAt}{current.tier ? "started" : "Started"} {clockTime(current.startedAt, nowDate, { afterWord: true })} · {row?.timing ? timingText(row.timing, now) : elapsed(sessionClock(current, now) - Date.parse(current.startedAt))}{/if}{/if}{#if stage?.row.skill}<br />{live ? "running" : "started"} <span class="mono skill">{stage.row.skill}</span>{/if}</span>
  </div>
  {#if checking}<CheckingSession unconfirmed={checking} />{/if}
  {#if bringingIn?.length}<div class="fallback" data-bringing-in><strong>{bringingInHeading(bringingIn)}</strong><p>{bringingInLine(bringingIn)}</p></div>{/if}
  {#if story}<div class="fallback" data-fallback-story><strong>{story.heading}</strong><p>{story.body}</p></div>{/if}
  {#if !isPr && !isPreflight && !isStage}<StepsRow steps={current.steps} {live} followUp={current.followUp} />{/if}
  {#if current.seenInSession || connected}
    <div class="seen">
      {#if current.seenInSession}<span class="seen-text">{current.followUp ? "Previously seen" : "Seen in the session"}: <strong>{current.seenInSession.text}</strong> · {ago(current.seenInSession.at, nowDate)}</span>{:else}<span></span>{/if}
      {#if connected}<a class="watch" href={link} onclick={(event) => routedClick(event, router, link)}>{checking ? "Open the session" : isPr ? "Watch live" : "Control live session"}<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
    </div>
  {/if}
  {#if live && runningFor}<p class="running seen-text" data-running-tool-call>Running for {runningFor}: <span class="mono call">{current.runningToolCall?.text}</span></p>{/if}
  {#if live && current.deliveryActivity}<p class="seen-text">{current.deliveryActivity.label}{#if current.deliveryActivity.repository} · {current.deliveryActivity.repository} · {current.deliveryActivity.environment}{/if}</p>{/if}
  {#if current.latestLine}<div class="latest mono"><TerminalOutputRow line={current.latestLine} now={nowDate} previewOnly /></div>{/if}
  <DetailsList rows={details} />
  {#if snapshot.requirements?.afterFinalFeedback}<AfterFinalFeedbackBar after={snapshot.requirements.afterFinalFeedback} hasOverview={snapshot.requirements.afterFinalFeedbackHasOverview} needsConfirmation={snapshot.requirements.afterFinalFeedbackNeedsConfirmation} {connected} />{/if}
</section>

<style>
  .fallback { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-strong); }
  .fallback strong { font-size: 14px; color: var(--text); }
  .fallback p { margin: 0; font-size: 13.5px; color: var(--muted); line-height: 1.5; }
  .now { padding: 24px 28px; border-radius: 18px; background: var(--deep); border: 1px solid rgba(226, 105, 79, 0.45); display: flex; flex-direction: column; gap: 16px; }
  .now.checking { border-color: var(--line-strong); }
  .now.lost { border-color: var(--line-strong); opacity: 0.6; }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
  .name { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  h2 { margin: 0; font-size: 20px; font-weight: 600; color: var(--text); }
  .meta { font-size: 13.5px; color: var(--dim); text-align: right; min-width: 0; overflow-wrap: anywhere; }
  .skill { font-size: 12.5px; color: var(--muted); }
  .seen { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 16px; }
  .seen-text { font-size: 14px; color: var(--muted); }
  strong { color: var(--text); font-weight: 600; }
  .running { margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .call { font-size: 12.5px; color: var(--text); }
  .watch { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; color: var(--red); text-decoration: none; }
  .latest { font-size: 12.5px; line-height: 1.65; height: calc(4.95em + 13px); box-sizing: border-box; color: var(--muted); border-top: 1px solid var(--line); padding-top: 12px; overflow-wrap: anywhere; overflow: hidden; }
</style>
