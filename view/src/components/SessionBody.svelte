<script lang="ts">
  // One session closer up (Kiln Follow Your Run UI AC-SESSION-01, AC-SESSION-02): the card's strip with
  // the time it started, what the agent said and did with the message field under it, and beside that the
  // steps or what the stage is, Pause, the commits, taking it over in a terminal, and the session's own
  // facts. Work that has stopped, waits or is over has the same page without what only running work has,
  // with an audit's results and what was waived. Work with several sessions opens the latest and lists
  // them. A multi-repository PRD's commits are grouped by repository, each name with its added-in-phase
  // label (multi-repo AC-SHOW-01).
  import { workRecord } from "../lib/api.js";
  import { byHandText } from "../../../src/audit/audit-names.js";
  import { MERGE_LIVE_REASON, PLAN_PUSH_LIVE_REASON } from "../../../src/engine/merge-wording.js";
  import { PREFLIGHT_TITLE } from "../../../src/engine/preflight.js";
  import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
  import type { TerminalAnswer } from "../../../src/engine/terminal-answer.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { activityKeyKind } from "../../../src/state/activity-keys.js";
  import { inUseAgent } from "../lib/agents.js";
  import { codexStandInNote, fallbackNotUsedNote, fallbackStory, launchDecisionNote } from "../lib/models.js";
  import { stateWord } from "../lib/phases-in-progress.js";
  import { relatedSessions, sessionRow, stageRows } from "../lib/plan.js";
  import { activityInSentence, addedLabel, commitsByRepository, endingFact, phaseOfTotal, preflightPill, PR_ID } from "../lib/progress.js";
  import { RecoveryPages } from "../lib/recovery-pages.svelte.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { StopActions } from "../lib/stop-actions.svelte.js";
  import { clockTime, earlier, shortDuration, timingAt } from "../lib/time.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import CatchUpOffer from "./CatchUpOffer.svelte";
  import CodexSessionFacts from "./CodexSessionFacts.svelte";
  import LiveMessages from "./LiveMessages.svelte";
  import MessageField from "./MessageField.svelte";
  import PhaseCircle from "./PhaseCircle.svelte";
  import ProgressSteps from "./ProgressSteps.svelte";
  import SessionOutput from "./SessionOutput.svelte";
  import SessionPause from "./SessionPause.svelte";
  import StopReply from "./StopReply.svelte";
  import TerminalWays from "./TerminalWays.svelte";
  import WaivedCompletion from "./WaivedCompletion.svelte";
  import WaivedStatus from "./WaivedStatus.svelte";
  import WorkStrip from "./WorkStrip.svelte";

  // `line`: where to open the output. `asked`: the session of this work to open, when it isn't the latest. `opened`: counts the presses on this page that ask for that line. `carded`: its own card stands above, with what the person can do about it.
  let { snapshot, phaseId, progress, carded = false, connected, now, execution, line, asked, opened }: { snapshot: Snapshot; phaseId: string; progress?: PhaseInProgressView | undefined; carded?: boolean; connected: boolean; now: number; execution?: string | undefined; line?: number | undefined; asked?: string | undefined; opened?: number | undefined } = $props();
  const { config, router, connection, recoveryPages } = viewContext();
  const lock = instructionLock();
  const pages = recoveryPages ?? new RecoveryPages();
  const related = $derived(relatedSessions(snapshot, phaseId));
  const nowDate = $derived(new Date(now));
  let width = $state(0);

  const card = $derived(execution ? undefined : snapshot.work?.find(one => one.key === phaseId && one.state !== "next" && one.state !== "done" && one.merge?.stage !== "waiting"));
  // What was typed for stopped work is kept by its key, so it is still there on the run's card.
  const page = $derived(pages.of(card?.entryKey ?? phaseId));
  $effect(() => { if (card && snapshot.needsYou?.phaseId === phaseId) pages.follow(card.entryKey, snapshot.needsYou); });
  // A stop whose card is not on this page takes its reply here, with Resume, as the card does.
  const actions = new StopActions(config, connection, () => ({ snapshot, page, connected: connected && !lock.on }));
  const waiting = $derived(snapshot.waiting?.phaseId === phaseId ? snapshot.waiting : undefined);
  const stopped = $derived(snapshot.needsYou?.phaseId === phaseId ? snapshot.needsYou : waiting);
  const current = $derived(stopped || snapshot.current?.phaseId !== phaseId ? undefined : snapshot.current);
  const isPr = $derived(phaseId === PR_ID);
  const row = $derived(sessionRow(snapshot, phaseId, execution));
  // A merge session runs on the finished page, with no current phase (Kiln After Delivery AC-MERGE-05).
  const isMerge = $derived(row?.kind === "merge");
  const mergeRunning = $derived(isMerge && snapshot.afterDelivery?.merge?.state === "running");
  const pushRunning = $derived(row?.kind === "plan_push" && snapshot.afterDelivery?.planPush?.key === phaseId && snapshot.afterDelivery.planPush.state === "running");
  const isAudit = $derived(row?.kind === "delivery_audit" || row?.kind === "test_audit");
  // An audit's line, as its row shows it: "Loop 2 · max 4", "From test audit loop 1 · session 2" (Kiln After Delivery AC-AUDIT-01).
  const loopLabel = $derived(isAudit && row?.file ? row.file : undefined);
  const isPreflight = $derived(row?.kind === "preflight");
  const isStage = $derived(activityKeyKind(phaseId) === "requirements");
  // An audit counted from work done by hand has no session of Kiln's: its page says who ran it, and leaves out what a session would show (Kiln Pick Up Work Built by Hand AC-HAND-02).
  const byHand = $derived(!current && !stopped && !row?.details ? row?.byHand : undefined);
  const donePill = $derived(row ? preflightPill(row) : undefined);
  // A stop over the plan, a repository or the agent is of no session; the one that ran before it is what this page is about.
  const before = $derived(stopped && "ranBefore" in stopped ? stopped.ranBefore : undefined);
  const identity = $derived(before ?? stopped ?? current ?? row?.details);
  const session = $derived(
    before ? { id: before.sessionId, model: before.model, effort: before.effort, startedAt: before.startedAt, endedAt: before.endedAt, steps: before.steps, repositories: stopped?.repositories ?? [] }
    : stopped
      ? { id: stopped.sessionId, model: stopped.model, effort: stopped.effort, startedAt: stopped.sessionStartedAt, endedAt: stopped.sessionEndedAt, steps: stopped.steps ?? [], repositories: stopped.repositories ?? [] }
      : !current && row?.details ? { id: row.details.sessionId, model: row.details.model, effort: row.details.effort, startedAt: row.details.from, endedAt: row.details.to, steps: [], repositories: [] }
      : { id: current?.sessionId, model: current?.model, effort: current?.effort, startedAt: current?.startedAt, endedAt: undefined, steps: current?.steps ?? [], repositories: current?.repositories ?? [] },
  );
  // The latest session opens; an earlier one of the same work is a press away.
  const sessions = $derived(execution ? [] : snapshot.sessions?.[phaseId] ?? []);
  let picked = $derived.by<string | undefined>(() => { void opened; return asked; });
  const shownId = $derived(picked ?? session.id);
  const latest = $derived(shownId === session.id);
  const live = $derived((current !== undefined || mergeRunning || pushRunning) && !card?.unconfirmed && connected && latest);
  const commits = $derived(session.repositories.flatMap((repository) => repository.commits));
  const stageRow = $derived(stageRows(snapshot).find(one => one.activityId !== undefined && `req-${one.activityId}` === phaseId));
  const timing = $derived(row?.timing ?? stageRow?.timing);
  const strip = $derived<WorkCardView["strip"]>(card && before ? { ...card.strip, ...(before.agent ? { agent: before.agent } : {}), model: before.model, ...(before.effort ? { effort: before.effort } : {}), ...(before.startedAt ? { startedAt: before.startedAt } : {}) } : card?.strip ?? { ...(identity?.agent ?? row?.model?.choice?.agent ? { agent: identity?.agent ?? row?.model?.choice?.agent } : mergeRunning ? { agent: inUseAgent(snapshot)?.agent } : {}), ...(session.model ? { model: session.model } : {}), ...(session.effort ? { effort: session.effort } : {}), ...(session.startedAt ? { startedAt: session.startedAt } : {}), ...(timing ? { timing } : {}) } as WorkCardView["strip"]);
  const moving = $derived(card ? card.state === "running" || card.state === "pausing" && !card.ended : mergeRunning || pushRunning);
  // Finished work has the word its row on the plan has.
  const word = $derived(card ? stateWord(card.state, connected) : moving ? stateWord("running", connected) : row?.state === "done" ? donePill?.text ?? (row.waivedChecks ? "Complete" : "Done") : row?.state === "needs_you" ? "Needs you" : row?.state === "waiting" ? stateWord("waiting", connected) : "Interrupted");
  // The phase detail keeps an activity's fallback facts after it finishes (Kiln Phase Model Tiers AC-FALLBACK-03).
  // A requirements stage stopped or waiting keeps the fallback story its own row carries (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04).
  const decision = $derived(row?.details?.fallback ?? row?.launchDecision?.fallback ?? (current?.phaseId === phaseId ? current?.fallback : undefined) ?? stageRow?.launchDecision?.fallback ?? stageRow?.model?.fallback);
  // A launch held or stopped before its session started nothing, so it has no story of where the activity began.
  const told = $derived(row?.details ?? row?.launchDecision ?? stageRow?.launchDecision);
  const chosen = $derived(told?.unlaunched ? launchDecisionNote(told, true) : undefined);
  const story = $derived(chosen ? undefined : fallbackStory(decision, stageRow ? "stage" : isPreflight ? "preflight" : isAudit ? "audit" : isPr || isMerge || row?.kind === "plan_push" ? "session" : "phase", row?.model?.choice?.agent ?? stageRow?.model?.choice?.agent ?? identity?.agent));
  const standIn = $derived(chosen ? undefined : codexStandInNote(told, true));
  const notUsed = $derived(chosen ? undefined : fallbackNotUsedNote(decision));

  // What a stage leaves for the rest of the run, and what Kiln does after it.
  const LEAVES: Record<string, string> = { prd_refined: "The PRD, refined, with its assumptions", design_ready: "The technical design", review_made: "The stakeholder review, as one page to open in a browser", requirements_finished: "The finished requirements, with the phases to build" };
  const then = $derived.by(() => {
    const rows = snapshot.requirements?.rows ?? [];
    const next = stageRow && rows[rows.indexOf(stageRow) + 1];
    if (!stageRow || !rows.includes(stageRow)) return undefined;
    if (!next) return "The build";
    return `${next.title}${next.addedByKiln === "final" || next.addedByKiln === "early" && snapshot.settings.waitAtEarlyReview?.value !== false ? ", where Kiln waits for you" : next.addedByKiln ? ", without waiting for you" : ""}`;
  });
  const unit = $derived(isStage ? "stage" : isAudit ? "audit" : activityKeyKind(phaseId) === "phase" ? "phase" : undefined);
  // What a terminal can do: the card's, or a finished activity's own. Kiln answers only for the run it is on.
  const EARLIER_RUN: TerminalAnswer = { kind: "none", line: "An earlier run of this PRD did this work. Kiln gives a terminal command only for work of the run it is on now." };
  // A waiting review's card has none of its own: the session that wrote it gives what the Review tab does.
  const terminal = $derived(card?.terminal ?? (execution ? EARLIER_RUN : snapshot.sessionTerminals?.[phaseId]));
  // A phase whose launch a billing decision holds has a card here that gives no command.
  const answersHere = $derived(!carded || card?.launchHeld && card.state === "running");
  const terminalAfter = $derived(!card?.terminal ? undefined : card.state === "needs_you" ? `Finish ${unit ? `the ${unit}` : "it"} there, then press Check again on the run page.` : card.state === "interrupted" ? "Then press Resume Kiln on the run page." : undefined);
  const ending = $derived(stopped && "signal" in stopped && stopped.signal !== undefined ? stopped.signal : stopped && snapshot.needsYou === stopped ? endingFact(snapshot.needsYou) : waiting?.exitCode === undefined ? undefined : `exit ${waiting.exitCode}`);
  const lastSkill = $derived(stopped?.lastSkill);
  const ownBranch = $derived(!!current?.branch && current.branch !== snapshot.settings.featureBranch);
  const waitedMs = $derived(timing ? timingAt(timing, now).usage : 0);

  // What the snapshot doesn't carry of work at rest, or of the merge and the push of the plan: its commits, and a finished phase's steps.
  const asks = $derived(!byHand && !current && !isPr && !isPreflight && !commits.length && (row !== undefined || stageRow !== undefined));
  let recorded = $state<Awaited<ReturnType<typeof workRecord>> | undefined>();
  let unread = $state(false);
  // The merge and the push are read again while they run.
  const reading = $derived(!asks || !connected ? undefined : `${phaseId}|${execution ?? row?.executionId ?? ""}|${row?.state}|${card?.state}|${mergeRunning || pushRunning ? Math.floor(now / 10_000) : ""}`);
  $effect(() => {
    if (reading === undefined) return;
    const [key, from] = reading.split("|") as [string, string];
    let gone = false;
    workRecord(config, key, from || undefined).then(found => { if (!gone) { recorded = found; unread = false; } }, () => { if (!gone) unread = true; });
    return () => { gone = true; };
  });
  const shownCommits = $derived(commits.length ? session.repositories : recorded?.repositories ?? []);
  const grouped = $derived(snapshot.feature.multiRepository ? commitsByRepository(snapshot, shownCommits) : undefined);
  const steps = $derived(progress?.steps ?? (session.steps.length ? session.steps : card?.steps ?? recorded?.steps ?? []));
</script>

<div class="detail" data-session-state={card?.state ?? row?.state ?? "interrupted"}>
  <section class="phase" bind:clientWidth={width}>
    <div class="top">
      <div class="name">
        <div class="heading"><PhaseCircle id={card?.circle ?? (isAudit ? (row?.kind === "delivery_audit" ? "DA" : row?.fixing ? "FT" : "TA") : isPreflight ? "PF" : isMerge ? "M" : row?.kind === "plan_push" ? "P" : isStage ? "R" : phaseId)} tone={moving ? connected ? "implementing" : "amber" : row?.state === "done" && !card ? "done" : card?.state === "paused" || card?.state === "waiting" ? "next" : "amber"} />
        <div class="words"><span class="eyebrow">{word} · {card?.eyebrow ?? phaseOfTotal(snapshot, phaseId)}{#if loopLabel}{" "}· {loopLabel}{/if}</span><h2>{isPreflight ? PREFLIGHT_TITLE : card?.title ?? row?.title ?? ""}</h2></div></div>
        {#if row?.state === "done" && (row.waivedChecks || row.warnings?.length)}<WaivedStatus {row} />{/if}
      </div>
      {#if byHand}<p class="quiet">{byHandText(byHand)}</p>{:else}<WorkStrip {strip} state={card?.state ?? (moving ? "running" : "done")} ended={card?.ended} {now} started {width} />{/if}
    </div>
    {#if chosen}<p class="fallback-note" data-launch-decision>{chosen}</p>{/if}
    {#if standIn}<p class="fallback-note">{standIn}</p>{/if}
    {#if story}<div class="fallback" data-fallback-story><strong>{story.heading}</strong><p>{story.body}</p></div>{/if}
    {#if notUsed}<p class="fallback-note" data-fallback-not-used>{notUsed}</p>{/if}
  </section>
  <div class="columns">
    <div class="main">
      {#if !byHand}{#key `${shownId}|${opened}`}<SessionOutput sessionId={shownId} {live} {connected} {now} executionId={row?.executionId} at={shownId === (asked ?? session.id) ? line : undefined} doing={card?.doing} view={latest && snapshot.liveControl?.target.sessionId === shownId ? snapshot.liveControl : undefined} feedback={isStage && latest && session.startedAt && !execution ? (snapshot.requirements?.feedback ?? []).filter(one => one.at >= session.startedAt! && (row?.state !== "done" || !session.endedAt || one.at <= session.endedAt)) : []} foot={latest && (card || mergeRunning || pushRunning) && !carded ? foot : undefined} />{/key}{/if}
      {#if shownId}<LiveMessages sessionId={shownId} {connected} view={snapshot.liveControl?.target.sessionId === shownId ? snapshot.liveControl : undefined} />{/if}
      {#if row?.audit}
        <section class="card">
          <h3>{row.title}{#if row.file}{" "}· {row.file}{/if}</h3>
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
    </div>
    {#if !byHand}
      <div class="beside">
        {#if unit === "phase" && steps.length}<ProgressSteps {steps} halted={!moving} followUp={current?.followUp} {live} reviewerWorking={current?.reviewerWorking === true} phaseStarted={row?.skips?.when !== "will_skip"} {now} />{/if}
        {#if isStage && stageRow?.skill}
          <section class="card side" aria-labelledby="stage-h" data-this-stage><h2 id="stage-h" class="eyebrow">This stage</h2>
            <dl><div><dt>Skill</dt><dd class="mono id">{stageRow.skill}</dd></div>
              {#if stageRow.reaches?.length}<div><dt>Leaves behind</dt><dd>{stageRow.reaches.map(one => LEAVES[one] ?? one).join(". ")}</dd></div>{/if}
              {#if then}<div><dt>Then</dt><dd>{then}</dd></div>{/if}</dl></section>
        {/if}
        {#if card && (moving || !carded)}<SessionPause {snapshot} {card} {page} {connected} />{/if}
        {#if !isPr && !isPreflight}
          <section class="card side" aria-labelledby="commits-h" data-session-commits>
            <h2 id="commits-h" class="eyebrow">Commits</h2>
            {#if !shownCommits.length}<p class="quiet">{unread ? "Kiln couldn’t read them. Reload the page to try again." : asks && !recorded && !stopped ? "Reading them…" : row?.state === "done" && !card ? "None." : "None yet."}</p>
            {:else if grouped}
              <div class="groups">
                {#each grouped as repository (repository.name)}
                  <div class="group">
                    <div class="repo"><span class="mono repo-name">{repository.label ?? repository.name}</span>{#if repository.addedInPhase !== undefined}<span class="tag">{addedLabel(repository.addedInPhase)}</span>{/if}</div>
                    {@render list(repository.commits)}
                  </div>
                {/each}
              </div>
            {:else}{@render list(shownCommits.flatMap(repository => repository.commits))}{/if}
            {#if ownBranch}<p class="quiet">On a branch of its own until it merges back.</p>{/if}
          </section>
        {/if}
        {#if terminal && answersHere && (terminal.kind !== "none" || terminal.line)}
          <section class="card side" aria-labelledby="terminal-h" data-take-over>
            <h2 id="terminal-h" class="eyebrow">Take it over in a terminal</h2>
            <TerminalWays answer={terminal} after={terminalAfter} plain headed={terminal.kind === "reopens" && terminalAfter !== undefined} />
          </section>
        {/if}
        <!-- One piece of work can have run several sessions (Kiln Follow Your Run UI, "The Session Page"). -->
        {#if sessions.length > 1}
          <section class="card side" aria-labelledby="sessions-h" data-work-sessions><h2 id="sessions-h" class="eyebrow">Sessions of this {unit ?? "work"}</h2>
            <ul class="commits">{#each sessions as one, index (one.id)}<li class="other"><button type="button" class="link" aria-pressed={one.id === shownId} onclick={() => (picked = one.id === session.id ? undefined : one.id)}>Session {index + 1}{one.id === session.id ? ", the latest" : ""}</button><span>{clockTime(one.startedAt, nowDate)}</span></li>{/each}</ul></section>
        {/if}
        <section class="card side" aria-labelledby="session-h" data-session-facts>
          <h2 id="session-h" class="eyebrow">Session</h2>
          <dl>
            {#if shownId}<div><dt>Session ID</dt><dd class="mono id">{shownId}</dd></div>{/if}
            {#if stopped && "choiceSource" in stopped && stopped.choiceSource}<div><dt>Chosen from</dt><dd data-choice-source>{stopped.choiceSource}</dd></div>{/if}
            <!-- Each launch Kiln made again by itself before the session began (Kiln Run It Again AC-RETRY-02). -->
            {#each latest ? identity?.earlierLaunches ?? [] : [] as launch, index (index)}<div data-earlier-launch><dt>Earlier launch</dt><dd>Ended before it began, {clockTime(launch.at, nowDate, { afterWord: true })}. Kiln started the session again.<span class="mono found">{launch.found}</span></dd></div>{/each}
            {#if latest && session.endedAt}<div><dt>Ended</dt><dd>{clockTime(session.endedAt, nowDate)}{#if ending}{" "}· {ending}{/if}</dd></div>{/if}
            {#if latest && lastSkill && stopped}<div><dt>Last skill</dt><dd>{lastSkill.name}, {earlier(lastSkill.at, stopped.stoppedAt)}</dd></div>{/if}
            {#if waitedMs >= 60_000}<div><dt>Waiting for usage</dt><dd>{shortDuration(waitedMs)}</dd></div>{/if}
          </dl>
          {#if identity && latest}<CodexSessionFacts facts={identity} details />{/if}
        </section>
      </div>
    {/if}
  </div>
  <!-- One row of the plan can stand for several sessions; each leads to the others (Kiln Follow Your Run UI, "The Plan"). -->
  {#if related.length}
    <section class="card" data-related-sessions><h3>{isPreflight ? "The other preflights" : "The other session of this delivery"}</h3>
      <ul class="commits">{#each related as other (other.id)}{@const path = phasePath(config.base, other.id)}<li class="other"><a href={path} onclick={(event) => routedClick(event, router, path)}>{other.title}</a><span>{clockTime(other.details!.from, nowDate)}</span></li>{/each}</ul>
    </section>
  {/if}
</div>

{#snippet foot()}
  {#if card?.state === "paused" && snapshot.needsYou}<textarea class="note" rows="1" maxlength="4000" aria-label="Note for when it resumes" placeholder="Add a note for when it resumes, if you want to" bind:value={page.draft}></textarea>
  {:else if card?.state === "needs_you" && card.stop?.resume && snapshot.needsYou}
    <div class="answer">
      {#if actions.offersCatchUp}<CatchUpOffer offer={snapshot.needsYou.catchUp!} where="stop" activity={activityInSentence(phaseId, snapshot)} bind:ticked={actions.catchUp} disabled={actions.busy} />{/if}
      <StopReply {snapshot} found={card.stop} {page} {actions} {connected} {now} /></div>
  {:else if card}<MessageField {snapshot} message={card.message} agent={card.strip.agent} {connected} />
    <!-- A stop with no conversation to reply to: its card has what goes on from it. -->
    {#if card.state === "needs_you" && card.stop && !carded}<p class="quiet" data-ways-on-card>The ways to go on are on <a href={config.base} onclick={(event) => routedClick(event, router, config.base)}>its card on the run page</a>.</p>{/if}
  {:else}<p class="quiet">{mergeRunning ? MERGE_LIVE_REASON : PLAN_PUSH_LIVE_REASON}</p>{/if}
{/snippet}

{#snippet list(commits: { sha: string; subject: string }[])}
  <ul class="commits">{#each commits as commit (commit.sha)}<li><span class="mono sha">{commit.sha.slice(0, 7)}</span><span>{commit.subject}</span></li>{/each}</ul>
{/snippet}

<style>
  .found { display: block; margin-top: 4px; font-size: 12px; color: var(--dim); }
  .revision { overflow-wrap: anywhere; }
  .fallback { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-strong); }
  .fallback strong { font-size: 14px; color: var(--text); }
  .fallback p, .fallback-note { margin: 0; font-size: 13.5px; color: var(--muted); line-height: 1.5; overflow-wrap: anywhere; }
  .detail { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
  .phase { display: flex; flex-direction: column; gap: 12px; }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; }
  .name { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; min-width: 0; }
  .heading { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  h2 { margin: 0; }
  .words h2 { font-size: 24px; line-height: 1.3; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .columns { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 20px; }
  .main { flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 20px; }
  .beside { flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 16px; }
  @media (max-width: 960px) { .main, .beside { flex: 1 1 100%; } }
  .side { gap: 12px; padding: 20px 22px; }
  dl { margin: 0; display: flex; flex-direction: column; gap: 10px; }
  dl > div { display: flex; flex-direction: column; gap: 2px; }
  dt { font-size: 12.5px; color: var(--dim); }
  dd { margin: 0; font-size: 14px; color: var(--text); overflow-wrap: anywhere; }
  dd.id { font-size: 12.5px; }
  .quiet { margin: 0; font-size: 13px; line-height: 1.5; color: var(--dim); text-wrap: pretty; }
  .commits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; font-size: 13.5px; color: var(--muted); }
  .commits li { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0 10px; overflow-wrap: anywhere; }
  .commits .other { grid-template-columns: minmax(0, 1fr) max-content; align-items: baseline; }
  .link { padding: 0; min-height: 32px; border: 0; background: none; color: var(--muted); font: inherit; text-align: left; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link[aria-pressed="true"] { color: var(--text); font-weight: 600; text-decoration: none; }
  .sha { font-size: 12.5px; color: var(--text); }
  .groups { display: flex; flex-direction: column; gap: 16px; }
  .group { display: flex; flex-direction: column; gap: 8px; }
  .repo { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .repo-name { font-size: 13px; color: var(--text); overflow-wrap: anywhere; }
  .answer { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .note { width: 100%; box-sizing: border-box; min-height: 44px; max-height: 320px; padding: 10px 16px; border: 1px solid var(--line-stronger); border-radius: 22px; background: var(--field); color: var(--text); font: inherit; font-size: 14px; line-height: 22px; resize: none; field-sizing: content; }
  .note::placeholder { color: var(--dim); opacity: 1; }
</style>
