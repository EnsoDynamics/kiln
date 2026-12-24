<script lang="ts">
  import { MERGE_LIVE_REASON, PLAN_PUSH_LIVE_REASON } from "../../../src/engine/merge-wording.js";
  import { PREFLIGHT_HEADING, PREFLIGHT_LIVE_REASON } from "../../../src/engine/preflight.js";
  // Phase detail (docs/design/mockups/kiln-screen-phase-detail-live.html): the current phase's
  // live output, its progress steps, its session and its commits (PRD AC-WATCH-04 to 06). For a
  // stopped phase it is Full session output (AC-WATCH-10; technical design, "Full session
  // output"): the same layout without the LIVE badge, the live text or the pause, its time
  // split into running and waiting, and a back link to Needs you (UI-010 item 2). A
  // multi-repository PRD's Commits are grouped by repository, each name with its added-in-phase
  // label (multi-repo AC-SHOW-01). A phase waiting for usage is served as a stopped one is, its
  // back link to the waiting screen and its pill styled as Paused is (usage-limit recovery,
  // technical design "Screens").
  import DevelopmentDelivery from "../components/DevelopmentDelivery.svelte";
  import type { PhaseInProgressView, PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
  import DisconnectedBanner from "../components/DisconnectedBanner.svelte";
  import FeatureHeader from "../components/FeatureHeader.svelte";
  import Icon from "../components/Icon.svelte";
  import PhaseCircle from "../components/PhaseCircle.svelte";
  import CheckingSession from "../components/CheckingSession.svelte";
  import Pill from "../components/Pill.svelte";
  import ProgressSteps from "../components/ProgressSteps.svelte";
  import CodexSessionFacts from "../components/CodexSessionFacts.svelte";
  import SessionOutput from "../components/SessionOutput.svelte";
  import LiveComposer from "../components/LiveComposer.svelte";
  import LiveMessages from "../components/LiveMessages.svelte";
  import PausePanel from "../components/PausePanel.svelte";
  import WaivedCompletion from "../components/WaivedCompletion.svelte";
  import WaivedStatus from "../components/WaivedStatus.svelte";
  import { addedLabel, capitalized, commitsByRepository, headerState, modelAndEffort, phaseName, phaseOfTotal, preflightPill, PR_ID, sessionClock } from "../lib/progress.js";
  import { routedClick } from "../lib/router.svelte.js";
  import { stagePosition } from "../lib/requirements.js";
  import { codexStandInNote, fallbackNotUsedNote, fallbackStory, launchDecisionNote } from "../lib/models.js";
  import { clockTime, elapsed, timingText } from "../lib/time.js";
  import { CHECKING_SESSION } from "../../../src/engine/parallel-view.js";
  import { byHandText } from "../../../src/audit/audit-names.js";
  import { viewContext } from "../lib/view-context.js";
  import { inUseAgent } from "../lib/agents.js";

  let { snapshot, phaseId, progress, connected, now, lastSeenAt }: { snapshot: Snapshot; phaseId: string; progress?: PhaseInProgressView | undefined; connected: boolean; now: number; lastSeenAt: number | undefined } = $props();
  const { config, router } = viewContext();

  const waiting = $derived(snapshot.waiting?.phaseId === phaseId ? snapshot.waiting : undefined);
  const stopped = $derived(snapshot.needsYou?.phaseId === phaseId ? snapshot.needsYou : waiting);
  const current = $derived(stopped || snapshot.current?.phaseId !== phaseId ? undefined : snapshot.current);
  const isPr = $derived(phaseId === PR_ID);
  const stageRow = $derived(snapshot.requirements?.rows.find(one => one.activityId !== undefined && `req-${one.activityId}` === phaseId));
  const row = $derived<PhaseView | undefined>((snapshot.activities ?? snapshot.phases).find((phase) => phase.id === phaseId) ??
    (stageRow?.details ? { id: phaseId, file: "", title: stageRow.title, state: stageRow.pushedSha ? "done" : "next", finishedByPerson: false,
      details: stageRow.details, outputLineCount: stageRow.outputLineCount ?? 0 } : undefined));
  // A merge session runs on the finished page, with no current phase (Kiln After Delivery AC-MERGE-05).
  const isMerge = $derived(row?.kind === "merge");
  const mergeRunning = $derived(isMerge && snapshot.afterDelivery?.merge?.state === "running");
  const pushRunning = $derived(row?.kind === "plan_push" && snapshot.afterDelivery?.planPush?.key === phaseId && snapshot.afterDelivery.planPush.state === "running");
  // Kiln can't tell whether the session still runs (Kiln Run It Again AC-LIVE-01): the page says so, and nothing on it is live until it can.
  const unconfirmedHere = $derived(current?.unconfirmed ?? (stopped ? undefined : row?.unconfirmed));
  const checking = $derived(connected ? unconfirmedHere : undefined);
  const live = $derived((current !== undefined || mergeRunning || pushRunning) && connected && !checking);
  const isAudit = $derived(row?.kind === "delivery_audit" || row?.kind === "test_audit");
  // An audit's line, as its row shows it: "Loop 2 · max 4", "From test audit loop 1 · session 2" (Kiln After Delivery AC-AUDIT-01).
  const loopLabel = $derived(isAudit && row?.file ? row.file : undefined);
  const isPreflight = $derived(row?.kind === "preflight");
  // An audit counted from work done by hand has no session of Kiln's: its page says who ran it, and leaves out what a session would show (Kiln Pick Up Work Built by Hand AC-HAND-02).
  const byHand = $derived(!current && !stopped && !row?.details ? row?.byHand : undefined);
  const donePill = $derived(row ? preflightPill(row) : undefined);
  // Both clocks stop when the view loses Kiln; while stopped, only waiting advances.
  const shownNow = $derived(connected ? now : (lastSeenAt ?? now));
  const identity = $derived(stopped ?? current ?? row?.details);
  const session = $derived(
    stopped
      ? { id: stopped.sessionId, model: stopped.model ?? "", effort: stopped.effort, startedAt: stopped.sessionStartedAt, endsAt: stopped.sessionEndedAt ? Date.parse(stopped.sessionEndedAt) : shownNow, steps: stopped.steps ?? [], repositories: stopped.repositories ?? [], total: stopped.outputLineCount ?? 0 }
      : !current && row?.details ? { id: row.details.sessionId, model: row.details.model, effort: row.details.effort, startedAt: row.details.from, endsAt: row.details.to ? Date.parse(row.details.to) : shownNow, steps: [], repositories: [], total: row.outputLineCount ?? 0 }
      : { id: current?.sessionId, model: current?.model ?? "", effort: current?.effort, startedAt: current?.startedAt, endsAt: sessionClock(current, shownNow), steps: current?.steps ?? [], repositories: current?.repositories ?? [], total: current?.latestLine?.line ?? 0 },
  );
  const commits = $derived(session.repositories.flatMap((repository) => repository.commits));
  const grouped = $derived(snapshot.feature.multiRepository ? commitsByRepository(snapshot, session.repositories) : undefined);
  const sinceStart = $derived(row?.timing ? timingText(row.timing, shownNow) : session.startedAt ? elapsed(session.endsAt - Date.parse(session.startedAt)) : undefined);
  /** "10:58 AM · 49 min" on its own; after "Started" a day reads in lowercase (UI-010 item 8). */
  const started = (afterWord: boolean) => (session.startedAt ? `${clockTime(session.startedAt, new Date(shownNow), { afterWord })} · ${sinceStart}` : undefined);
  const back = $derived(config.base);
  // Pause now takes the pill, back link, circle and pause panel from its own state, not the recorded stop (Kiln Pause Now, "The Pause Now State").
  const pauseHere = $derived(snapshot.liveControl?.pauseNow?.activityKey === phaseId ? snapshot.liveControl.pauseNow : undefined);
  const pausing = $derived(pauseHere?.phase === "pausing" && !checking);
  const paused = $derived(pauseHere?.phase === "paused");
  // While pausing, the header shows Pausing {activity} beside the phases done, as on the running overview (AC-PAUSE-03).
  const pausingState = $derived(pausing ? headerState(snapshot, connected, new Date(shownNow)) : undefined);
  const pausingHeader = $derived(pausingState && /^(Last known: )?Pausing /.test(pausingState.label) ? pausingState : undefined);
  // The phase detail keeps an activity's fallback facts after it finishes (Kiln Phase Model Tiers AC-FALLBACK-03).
  // A requirements stage stopped or waiting keeps the fallback story its own row carries (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04).
  const decision = $derived(row?.details?.fallback ?? row?.launchDecision?.fallback ?? (current?.phaseId === phaseId ? current?.fallback : undefined) ?? stageRow?.launchDecision?.fallback ?? stageRow?.model?.fallback);
  // A launch held or stopped before its session started nothing, so it has no story of where the activity began.
  const told = $derived(row?.details ?? row?.launchDecision ?? stageRow?.launchDecision);
  const chosen = $derived(told?.unlaunched ? launchDecisionNote(told, true) : undefined);
  const story = $derived(chosen ? undefined : fallbackStory(decision, stageRow ? "stage" : isPreflight ? "preflight" : isAudit ? "audit" : isPr ? "session" : "phase", row?.model?.choice?.agent ?? stageRow?.model?.choice?.agent ?? identity?.agent));
  const standIn = $derived(chosen ? undefined : codexStandInNote(told, true));
  const notUsed = $derived(chosen ? undefined : fallbackNotUsedNote(decision));
</script>

<main class="page-main detail-page">
  {#if pausingHeader}
    <FeatureHeader repositoryName={snapshot.feature.repositoryLabel} prdFolder={snapshot.feature.prdFolder} location={snapshot.feature.location} name={snapshot.feature.name} layout="detail">
      <Pill tone="amber-outline" icon={connected && live ? "spinner" : undefined} spin={connected && live}>{pausingHeader.label}</Pill>
      {#each pausingHeader.facts as fact, index (index)}{#if index > 0}<span class="dot" aria-hidden="true">·</span>{/if}<span class="header-fact">{fact}</span>{/each}
    </FeatureHeader>
  {:else}
    <FeatureHeader repositoryName={snapshot.feature.repositoryLabel} prdFolder={snapshot.feature.prdFolder} location={snapshot.feature.location} name={snapshot.feature.name} layout="detail" />
  {/if}
  {#if !connected && lastSeenAt !== undefined}<DisconnectedBanner {lastSeenAt} phaseClause={phaseName(phaseId, snapshot)} {now} />{/if}
  <section class="phase">
    <a class="back" href={back} onclick={(event) => routedClick(event, router, back)}><Icon name="back" strokeWidth={1.9} />{paused ? "Paused" : pausing ? "All phases" : waiting ? "Waiting for usage" : stopped ? "Needs you" : "All phases"}</a>
    <div class="name">
      <PhaseCircle id={isAudit ? (row?.kind === "delivery_audit" ? "DA" : row?.fixing ? "FT" : "TA") : isPreflight ? "PF" : isMerge ? "M" : row?.kind === "plan_push" ? "P" : stagePosition(snapshot, phaseId)?.mark ?? phaseId} tone={paused ? "next" : pausing ? live ? "implementing" : "amber" : live ? "implementing" : waiting && connected ? "next" : "amber"} />
      <h2>{isPreflight ? PREFLIGHT_HEADING : row?.title ?? ""}</h2>
      {#if checking}<Pill tone="amber-outline">{CHECKING_SESSION}</Pill>{:else if paused}<Pill tone="strong-outline" icon="pause">Paused</Pill>{:else if pausing && connected}<Pill tone="amber-outline" icon={live ? "spinner" : undefined} spin={live}>Pausing</Pill>{:else if pausing}<Pill tone="amber-outline">Last known: Pausing</Pill>{:else if waiting && connected}<Pill tone="strong-outline" icon="clock">Waiting for usage</Pill>{:else if waiting}<Pill tone="amber-outline">Last known: Waiting for usage</Pill>{:else if stopped}<Pill tone="amber" icon="warning">Needs you</Pill>{:else if live}<Pill tone="red" icon="spinner" spin>{isPreflight ? "Checking" : isAudit ? "Auditing" : "Implementing"}</Pill>{:else if unconfirmedHere && !connected}<Pill tone="amber-outline">Last known: {CHECKING_SESSION}</Pill>{:else if current && !connected}<Pill tone="amber-outline">Last known: {isPreflight ? "Checking" : isAudit ? "Auditing" : "Implementing"}</Pill>{:else if row?.state === "done" && donePill?.warning}<Pill tone="amber-outline" icon="warning">{donePill.text}</Pill>{#if row.waivedChecks}<WaivedStatus {row} />{/if}{:else if row?.state === "done"}<Pill tone="green-tint" icon="check">{donePill?.text ?? (row.waivedChecks ? "Complete" : "Done")}</Pill>{#if row.waivedChecks || row.warnings?.length}<WaivedStatus {row} />{/if}{:else if progress?.launchHeldByBilling}<Pill tone="amber-outline">Waiting to launch</Pill>{:else if progress?.state === "working"}<Pill tone="amber-outline">{connected ? "Starting" : "Last known: Starting"}</Pill>{:else}<Pill tone="amber-outline">Interrupted</Pill>{/if}
    </div>
    <div class="facts"><span>{capitalized(phaseOfTotal(snapshot, phaseId))}</span>{#if loopLabel}<span class="dot" aria-hidden="true">·</span><span class="loop">{loopLabel}</span>{/if}<span class="dot" aria-hidden="true">·</span><span>{byHand ? byHandText(byHand) : identity?.agent ?? row?.model?.choice?.agent ?? inUseAgent(snapshot)?.agent}</span>{#if session.startedAt}<span class="dot" aria-hidden="true">·</span><span>Started {started(true)}</span>{/if}</div>
    {#if chosen}<p class="fallback-note" data-launch-decision>{chosen}</p>{/if}
    {#if standIn}<p class="fallback-note">{standIn}</p>{/if}
    {#if story}<div class="fallback" data-fallback-story><strong>{story.heading}</strong><p>{story.body}</p></div>{/if}
    {#if notUsed}<p class="fallback-note" data-fallback-not-used>{notUsed}</p>{/if}
  </section>
  {#if checking}<CheckingSession unconfirmed={checking} />{/if}
  {#if !byHand}{#key session.id}<SessionOutput sessionId={session.id} {live} {connected} recent={live && !stopped} total={session.total} now={shownNow} executionId={row?.executionId} />{/key}{/if}
  {#if mergeRunning}<section class="card"><p>{MERGE_LIVE_REASON}</p></section>{/if}
  {#if pushRunning}<section class="card"><p>{PLAN_PUSH_LIVE_REASON}</p></section>{/if}
  {#if current}
    {#if isPr}<section class="card"><p>Live messages and Pause now are unavailable during final delivery. Live controls support Claude, Cursor and Antigravity CLI phases and audits.</p></section>
    {:else if isPreflight}<section class="card"><p>{PREFLIGHT_LIVE_REASON}</p></section>
    {:else if snapshot.liveControl && snapshot.liveControl.target.sessionId === session.id}<LiveComposer view={snapshot.liveControl} {connected} />
    {:else}<section class="card"><p>Live messages and Pause now are available for supported Claude, Cursor and Antigravity CLI phase and audit attempts.</p></section>{/if}
  {/if}
  {#if session.id}<LiveMessages sessionId={session.id} {connected} view={snapshot.liveControl?.target.sessionId === session.id ? snapshot.liveControl : undefined} />{/if}
  {#if (current || pausing) && !isPr && !isPreflight}<PausePanel {snapshot} {connected} />{/if}
  {#if row?.audit}
    <section class="card">
      <h3>{row.title}{#if row.file} · {row.file}{/if}</h3>
      {#if row.audit.outcome}<p>Outcome: {({ passed: "nothing left", completion_phases: "added phases", continue_test: "more test work", needs_you: "needs you", blocked: "blocked" } as Record<string, string>)[row.audit.outcome] ?? row.audit.outcome}</p>{/if}
      {#if row.audit.summary}<p>{row.audit.summary}</p>{/if}
      {#each row.audit.repositories as repository}<p class="mono revision">{repository.label ?? repository.name}: {repository.revision}</p>{/each}
      {#each row.audit.criteria as criterion}<p>{criterion.key}: {criterion.status}</p>{#each criterion.findings as finding}<p>{finding}</p>{/each}{/each}
      {#each row.audit.checks.filter(c => !c.passed) as check}<p>{check.name}: {check.facts.join(" ")}</p>{/each}
      {#if row.audit.personItems}<p>{row.audit.personItems.waiting ? "For your review while Kiln builds the work. Every later audit must settle each item or list it again:" : "Listed for you while Kiln built the work; a later audit accounted for each:"}</p>{/if}
      {#each row.audit.blockers as blocker}<p>{blocker}</p>{/each}
      {#each row.audit.pendingActions as action}<p>Human action: {action}</p>{/each}
      {#each row.audit.settledItems ?? [] as item}<p>Settled: {item}</p>{/each}
    </section>
  {/if}
  {#if row?.waivedCompletion && row.state === "done"}<WaivedCompletion {snapshot} {row} />{/if}
  {#if !byHand}
  <div class="columns-main">
    {#if !isPr && !isPreflight}<div class="column-wide"><ProgressSteps steps={progress?.steps ?? session.steps} followUp={current?.followUp} {live} reviewerWorking={live && current?.reviewerWorking === true} phaseStarted={row?.skips?.when !== "will_skip"} now={shownNow} /></div>{/if}
    <div class="column-side">
      <aside class="card side">
        <span class="eyebrow">Session</span>
        <dl>
          {#if session.id}<div><dt>Session ID</dt><dd class="mono id">{session.id}</dd></div>{/if}
          <div><dt>Model and effort</dt><dd>{modelAndEffort(session.model, session.effort)}</dd></div>
          {#if stopped && "choiceSource" in stopped && stopped.choiceSource}<div><dt>Chosen from</dt><dd data-choice-source>{stopped.choiceSource}</dd></div>{/if}
          {#if session.startedAt}<div><dt>Started</dt><dd>{started(false)}</dd></div>{/if}
          <!-- Each launch Kiln made again by itself before the session began (Kiln Run It Again AC-RETRY-02). -->
          {#each identity?.earlierLaunches ?? [] as launch, index (index)}
            <div data-earlier-launch><dt>Earlier launch</dt><dd>Ended before it began, {clockTime(launch.at, new Date(shownNow), { afterWord: true })}. Kiln started the session again.<span class="mono found">{launch.found}</span></dd></div>
          {/each}
        </dl>
        {#if identity}<CodexSessionFacts facts={identity} details />{/if}
        {#if !stopped && !stageRow?.details}<p class="note">If the phase stops before it’s done, Kiln hands you the command that opens this exact session.</p>{/if}
      </aside>
      {#if !isPr}
        <aside class="card side">
          <span class="eyebrow">Commits</span>
          {#if stageRow?.details && stageRow.pushedSha}
            <p class="commits-none">Pushed through <code>{stageRow.pushedSha.slice(0, 7)}</code>.</p>
          {:else if !current && !stopped && row?.audit}
            <p class="commits-none">{row.details?.commitCount === undefined ? "See the saved session output for committed audit work." : `${row.details.commitCount} commits recorded for this audit.`}</p>
          {:else if commits.length === 0}
            <p class="commits-none">{stopped ? "None for this phase." : "None for this phase yet. The current activity has not committed changes yet."}</p>
          {:else if grouped}
            <div class="groups">
              {#each grouped as repository (repository.name)}
                <div class="group">
                  <div class="repo"><span class="mono repo-name">{repository.label ?? repository.name}</span>{#if repository.addedInPhase !== undefined}<span class="tag">{addedLabel(repository.addedInPhase)}</span>{/if}</div>
                  {@render list(repository.commits)}
                </div>
              {/each}
            </div>
          {:else}
            {@render list(commits)}
          {/if}
        </aside>
      {/if}
    </div>
  </div>
  {/if}
  <DevelopmentDelivery {snapshot} {config} {connected} />
</main>

{#snippet list(commits: { sha: string; subject: string }[])}
  <ul class="commits">{#each commits as commit (commit.sha)}<li><span class="mono sha">{commit.sha.slice(0, 7)}</span><span>{commit.subject}</span></li>{/each}</ul>
{/snippet}

<style>
  .revision { overflow-wrap: anywhere; }
  .fallback { display: flex; flex-direction: column; gap: 4px; margin-top: 12px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-strong); }
  .fallback strong { font-size: 14px; color: var(--text); }
  .fallback p, .fallback-note { margin: 0; font-size: 13.5px; color: var(--muted); line-height: 1.5; }
  .fallback-note { margin-top: 10px; }
  .detail-page { gap: 20px; padding-top: 24px; }
  .phase { display: flex; flex-direction: column; gap: 12px; }
  .back { display: inline-flex; align-items: center; gap: 7px; min-height: 36px; padding: 5px 12px; border: 1px solid var(--line-strong); border-radius: 6px; font-size: 13.5px; font-weight: 600; color: var(--text); text-decoration: none; align-self: flex-start; }
  .back:hover { background: var(--panel); }
  .name { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; }
  h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(28px, 3.4vw, 36px); line-height: 1.1; color: var(--text); }
  .facts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 12px; color: var(--muted); }
  .dot { font-size: 15px; color: var(--dim); }
  .header-fact { font-size: 14px; color: var(--muted); }
  .note { margin: 0; font-size: 12.5px; color: var(--dim); line-height: 1.6; text-wrap: pretty; }
  .side { gap: 18px; }
  dl { margin: 0; display: flex; flex-direction: column; gap: 14px; }
  dl > div { display: flex; flex-direction: column; gap: 3px; }
  dt { font-size: 12.5px; color: var(--dim); }
  dd { margin: 0; font-size: 14.5px; color: var(--text); overflow-wrap: anywhere; }
  dd.id { font-size: 13px; }
  .found { display: block; margin-top: 3px; font-size: 13px; line-height: 1.5; color: var(--dim); }
  .commits-none { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.6; text-wrap: pretty; }
  .commits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; font-size: 13.5px; color: var(--muted); }
  .commits li { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0 10px; }
  .sha { font-size: 12.5px; color: var(--text); }
  .groups { display: flex; flex-direction: column; gap: 16px; }
  .group { display: flex; flex-direction: column; gap: 8px; }
  .repo { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .repo-name { font-size: 13px; color: var(--text); }
</style>
