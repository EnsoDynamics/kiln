<script lang="ts">
  // One piece of work in progress, or the work that comes next (Kiln Follow Your Run UI AC-NOW-01,
  // AC-NOW-02, AC-PAUSE-03, AC-STOP-01, AC-STOP-04; technical design, "One Card"): what it runs on, its
  // steps or its skill, what its agent said last and is doing, and what a person can do about it. Work
  // that stops, waits or was interrupted keeps the card, with what it lacks or waits for and the ways
  // on in the same place. Alone it is large, with the last three actions and Pause; beside others it is
  // compact, and Pause stands over the cards.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { bringingInHeading, bringingInLine } from "../../../src/engine/parallel-view.js";
  import type { NewPhasesCheck } from "../lib/new-phases-check.svelte.js";
  import { activityAgent, billingHolds } from "../lib/agents.js";
  import { start } from "../lib/api.js";
  import { finalMessageHtml } from "../lib/markdown.js";
  import { ACCOUNT_LAUNCH_HOLD, BILLING_LAUNCH_HOLD, pauseOffered, stateWord } from "../lib/phases-in-progress.js";
  import { capitalized, NEXT_WORDS, nextPhase, pausedAfter, pausedStage, phaseName } from "../lib/progress.js";
  import { PhaseSummary } from "../lib/phase-summary.svelte.js";
  import { RecoveryPages } from "../lib/recovery-pages.svelte.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { outputTail } from "../lib/session-view.js";
  import { StopActions } from "../lib/stop-actions.svelte.js";
  import { ago, clockTime, seconds } from "../lib/time.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import AfterFinalFeedbackBar from "./AfterFinalFeedbackBar.svelte";
  import AttendedCard from "./AttendedCard.svelte";
  import CheckingSession from "./CheckingSession.svelte";
  import Icon from "./Icon.svelte";
  import InterruptedHold from "./InterruptedHold.svelte";
  import GithubFacts from "./GithubFacts.svelte";
  import MergeWays from "./MergeWays.svelte";
  import MessageField from "./MessageField.svelte";
  import PhaseSummaryButton from "./PhaseSummaryButton.svelte";
  import PhaseSummaryText from "./PhaseSummaryText.svelte";
  import OutputRow from "./OutputRow.svelte";
  import PauseBand from "./PauseBand.svelte";
  import PausedHold from "./PausedHold.svelte";
  import PauseMenu from "./PauseMenu.svelte";
  import PhaseCircle from "./PhaseCircle.svelte";
  import Shortened from "./Shortened.svelte";
  import StepsRow from "./StepsRow.svelte";
  import StopFound from "./StopFound.svelte";
  import StopWays from "./StopWays.svelte";
  import UsageWait from "./UsageWait.svelte";
  import WorkStrip from "./WorkStrip.svelte";

  // `snapshot` as this work sees it (`phaseSnapshot`). `ownPause`: a phase paused by itself has the band of that pause here. `reading`: the card stands on the session's own page. `onmore`: opens the rest of a cut message there, in the output below. `newPhases`: a finished run's check, which the merge's Check now makes again.
  let { snapshot, card, bringingIn, newPhases, connected, now, compact = false, ownPause = false, reading = false, onmore }: { snapshot: Snapshot; card: WorkCardView; bringingIn?: string[] | undefined; newPhases?: NewPhasesCheck | undefined; connected: boolean; now: number; compact?: boolean; ownPause?: boolean; reading?: boolean; onmore?: (line: number, session: string | undefined) => void } = $props();
  const { config, router, connection, recoveryPages } = viewContext();
  const lock = instructionLock();
  const pages = recoveryPages ?? new RecoveryPages();
  // What was typed and answered is kept by the work's key, so it is still there on the work's own page.
  const page = $derived(pages.of(card.entryKey));
  const stopped = $derived(snapshot.needsYou && (card.stop || card.state === "paused") ? snapshot.needsYou : undefined);
  $effect(() => { if (stopped) pages.follow(card.entryKey, stopped); });
  const actions = new StopActions(config, connection, () => ({ snapshot, page, connected: connected && !lock.on }));

  // The session page shows the work itself, so what the phase is for stays on the run page (AC-PLAN-05).
  const summarized = $derived(card.kind === "phase" && !reading);
  const summary = new PhaseSummary(config, () => card.key);
  const summaryId = $props.id();

  let width = $state(0);
  const nowDate = $derived(new Date(now));
  const moving = $derived(card.state === "running" || card.state === "pausing" && !card.ended);
  /** "34s ago" within the last minute, then "2 min ago". */
  const since = (at: string) => { const ms = now - Date.parse(at); return ms < 60_000 ? `${seconds(ms)} ago` : ago(at, nowDate); };
  const word = $derived(card.launchHeld && card.state === "running" ? "Waiting to launch" : stateWord(card.state, connected));
  const path = $derived(phasePath(config.base, card.key));
  // The merge says its own part unless its session stopped, waits or was interrupted, when it has the same ways on as any work.
  const merge = $derived(!stopped && !card.unconfirmed && (card.state === "running" || card.state === "needs_you" || card.state === "done") ? card.merge : undefined);
  const says = $derived(!merge || merge.stage === "merging");
  const facts = $derived(card.merge?.pulls.length ? card.merge.pulls : undefined);
  const two = $derived(!!facts && width >= 700);
  const doing = $derived(card.launchHeld ? undefined : card.doing);
  // Paused work has a note, unless something has to be settled before Resume.
  const settles = $derived(card.state === "paused" && (!!page.choice || !!stopped?.sessionId && !!snapshot.liveControl?.reviewRequired?.length));
  const unmessaged = $derived(!merge && (settles || card.state === "unconfirmed" || card.state === "waiting" || card.state === "interrupted" || card.state === "needs_you" && !!card.stop && !card.stop.resume && !stopped?.carryOn && card.audit?.mainCard !== "run_again"));
  const step = $derived(card.next === "paused" ? "paused" : undefined);
  const agent = $derived(stopped?.agent ?? card.strip.agent ?? activityAgent(snapshot, card.key).agent);
  // A stop with no message and no question from the agent shows the last of its output instead (Kiln v1 AC-STOP-02).
  const lastLines = $derived(stopped?.lastLines ?? stopped?.conversationMessage?.lastLines ?? []);
  const output = $derived(card.stop && !card.said && !card.stop.items && card.stop.question === undefined ? outputTail(lastLines) : undefined);
  /** All of a line the card cut short, which opens in place (AC-SAME-03). */
  const wholeOf = (line: { line: number; text: string }) => { const all = lastLines.find(one => one.line === line.line)?.text; return all === line.text ? undefined : all; };
  // The conversation those words are from: an earlier one, when the latest session never began.
  const saidIn = $derived(card.said ? card.said.session : stopped?.lastLines ? undefined : stopped?.conversationMessage?.sessionId);
  const sessionAt = (line: number) => `${path}?line=${line}${saidIn ? `&session=${encodeURIComponent(saidIn)}` : ""}`;

  // The next work while the run is paused with nothing in progress (AC-PAUSE-03): why nothing is running, and Resume.
  const after = $derived(pausedAfter(snapshot));
  const nextRow = $derived(nextPhase(snapshot));
  const nextName = $derived(pausedStage(snapshot)?.title ?? (card.kind === "phase" ? `phase ${card.key}` : card.kind === "pull_request" ? "the pull request" : nextRow ? phaseName(nextRow.id, snapshot) : `the ${card.title.toLowerCase()}`));
  let pressing = $state(false);
  let reason = $state<string | undefined>();
  async function resume() {
    pressing = true;
    const answer = await start(config, false);
    pressing = false;
    reason = answer.ok ? undefined : answer.reason;
  }
  const requirements = $derived(snapshot.requirements);
  const delivery = $derived(snapshot.current?.phaseId === card.key ? snapshot.current.deliveryActivity : undefined);
</script>

<section class="nowcard {card.state}" class:compact class:roomy={width >= 600} class:lost={!connected} data-work-card={card.state} data-card-form={compact ? "compact" : "large"} aria-label={card.state === "done" ? capitalized(card.eyebrow) : `${capitalized(card.eyebrow)}, ${word.toLowerCase()}`}>
  <!-- Measured rather than a container query: Chrome 131 leaves a container's children undrawn when the card changes state. -->
  <div class="top" bind:clientWidth={width}>
    <div class="name" class:opened={summarized && summary.open}>
      <PhaseCircle id={card.circle} tone={card.state === "done" ? "done" : card.state === "needs_you" ? "amber" : moving ? connected ? "implementing" : "amber" : "next"} />
      <div class="words"><span class="eyebrow" class:amber={card.state === "needs_you"}>{card.state === "done" ? capitalized(card.eyebrow) : `${word} · ${card.eyebrow}`}</span><div class="title"><h2>{card.title}</h2>{#if summarized}&nbsp; <PhaseSummaryButton {summary} phase={card.key} controls={summaryId} {connected} />{/if}</div>{#if summarized && summary.open}<PhaseSummaryText {summary} id={summaryId} />{/if}</div>
    </div>
    <WorkStrip strip={card.strip} state={card.state} ended={card.ended} {now} tight={compact} {width} />
  </div>
  {#if card.steps}<StepsRow steps={card.steps} tight={compact} live={connected && moving} halted={!moving && card.state !== "next"} followUp={moving && snapshot.current?.followUp === true} />
  {:else if card.skill}<p class="skill"><span>Skill</span> <span class="mono">{card.skill}</span></p>{/if}
  <div class="body" class:two>
  <div class="own">
  {#if says}
  <div class="middle">
    {#if card.launchHeld}<p class="quiet" data-launch-held>{card.accountUnread ? ACCOUNT_LAUNCH_HOLD : BILLING_LAUNCH_HOLD}</p>{/if}
    {#if card.stop && stopped}
      {#if stopped.attended !== undefined && card.state !== "paused"}<AttendedCard text={stopped.attended} />{/if}
      <StopFound {snapshot} found={card.stop} limit={card.limit} {agent} changes={page.markChanges ?? []} {now} />
    {/if}
    {#if card.said}
      {@const said = card.said}
      <div class="said" data-said><span class="when">{#if card.stop}{said.by} said last{:else}{said.by} said · {since(said.at)}{/if}</span>
        <div class="say"><Shortened text={said.text} html={card.stop && finalMessageHtml(said.text)} lines={compact ? 4 : card.stop ? 8 : 3} whole={said.cut ? () => { if (reading) onmore?.(said.line, saidIn); else router?.go(sessionAt(said.line)); } : undefined} /></div></div>
    {:else if output?.lines.length}
      <div class="said" data-last-output><span class="when">The last lines of the session</span><div class="lines mono">{#each output.lines as line (line.line)}<OutputRow {line} now={nowDate} whole={wholeOf(line)} />{/each}</div>
        {#if output.hidden && !reading}{@const all = sessionAt(output.lines[0]!.line)}<a class="all" href={all} data-all-output onclick={(event) => routedClick(event, router, all)}>Read all of its output</a>{/if}</div>
    {/if}
    {#if card.unconfirmed}<CheckingSession unconfirmed={card.unconfirmed} />
    {:else if card.wait}<UsageWait {snapshot} {card} wait={card.wait} {connected} {now} {reading} part="says" />
    {:else if card.state === "interrupted"}<InterruptedHold {snapshot} {card} {reading} part="says" />{/if}
    {#if doing || card.lastActions.length && !compact && !card.stop && !card.wait && !card.unconfirmed && card.state !== "interrupted" || card.state === "paused"}
      <div class="activity" data-activity>
        {#if card.state === "paused"}<div class="act"><span class="v halted">Paused</span></div>
        {:else if doing}
          <div class="act" data-doing={doing.kind}><span class="v now">{#if connected}<Icon name="spinner" size={12} spin />Now{:else}Last{/if}</span>
            {#if doing.kind === "action"}<Shortened text={`${doing.verb} ${doing.target}`}>{#snippet children()}{doing.verb} <span class="mono target">{doing.target}</span>{/snippet}</Shortened><span class="w">{seconds(now - Date.parse(doing.since))}</span>
            {:else}<span>{doing.kind === "preparing" ? "Kiln is getting this ready" : doing.kind === "checking" ? "Kiln is checking the work" : "Thinking"}</span>{/if}</div>
        {/if}
        {#if !compact}{#each card.lastActions as action, index (index)}<div class="act" data-last-action><span class="v">{action.verb}</span><Shortened text={action.target} mono /><span class="w">{since(action.at)}</span></div>{/each}{/if}
      </div>
    {/if}
    {#if delivery}<p class="quiet" data-delivery-activity>{delivery.label}{#if delivery.repository} · {delivery.repository} · {delivery.environment}{/if}</p>{/if}
    {#if bringingIn?.length}<div class="box" data-bringing-in><strong>{bringingInHeading(bringingIn)}</strong><p>{bringingInLine(bringingIn)}</p></div>{/if}
  </div>
  {/if}
  {#if ownPause && card.state === "pausing"}<PauseBand {snapshot} {connected} alone />{/if}

  {#if merge}<MergeWays {snapshot} {card} {merge} check={newPhases} {connected} {now} {reading} />
  {:else if card.state === "paused" && snapshot.liveControl?.pauseNow}
    <div class="stopped"><PausedHold {snapshot} {card} {page} {actions} {now} {reading} /></div>
  {:else if card.stop && stopped}
    <StopWays {snapshot} card={{ ...card, stop: card.stop }} {page} {actions} {connected} {now} {reading} />
  {:else if card.wait}<UsageWait {snapshot} {card} wait={card.wait} {connected} {now} {reading} part="ways" />
  {:else if card.state === "unconfirmed"}
    {#if card.session && !reading}<div class="controls"><div class="presses"><a class="button watch" href={path} onclick={(event) => routedClick(event, router, path)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a></div></div>{/if}
  {:else if card.state === "interrupted"}<InterruptedHold {snapshot} {card} {reading} part="ways" />
  {:else if card.state === "next"}
    {#if step}
      <div class="ahead" data-next-paused><strong>Paused before {nextName}</strong>
        <p>{#if after}You asked Kiln to pause after {after.name}. {after.several ? "The last of them" : "It"} finished at {clockTime(after.doneAt, nowDate, { afterWord: true })}, committed and pushed.{:else}You asked Kiln to pause.{/if}{" "}Nothing is running.</p>
        {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
        <button type="button" class="button solid" class:busy={pressing} aria-busy={pressing} disabled={!connected || lock.on || pressing || !!snapshot.exit?.holds || billingHolds(snapshot, activityAgent(snapshot, nextRow?.id).agentId, nextRow?.id)} data-resume-run onclick={resume}>Resume</button></div>
    {:else}<p class="quiet lead" data-next={card.next}>{requirements?.plan.status === "reading" && card.next !== "resume_kiln" ? "Kiln is reading the plan again." : NEXT_WORDS[card.next === undefined || card.next === "paused" ? "starting" : card.next]}</p>{/if}
  {:else}
    <div class="controls">
      <MessageField {snapshot} message={card.message} agent={card.strip.agent} {connected} />
      <div class="presses">
        {#if !compact && pauseOffered(snapshot)}<PauseMenu {snapshot} {connected} label="Pause" />{/if}
        {#if card.session && !reading}<a class="button watch" class:solid={!compact} href={path} onclick={(event) => routedClick(event, router, path)}>Watch the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
      </div>
    </div>
  {/if}
  <!-- A stage takes feedback while it isn't running too; where Resume has a reply of its own, feedback has a field under the card. Other work that waits, was interrupted, or is paused or stopped without a note or reply of its own says that it can't be messaged (AC-MESSAGE-01). -->
  {#if card.message.feedback ? card.state === "next" || card.state === "unconfirmed" || card.state === "waiting" || card.state === "interrupted" : unmessaged}<MessageField {snapshot} message={card.message} agent={card.strip.agent} {connected} />{/if}
  </div>
  {#if facts}<GithubFacts pulls={facts} {now} />{/if}
  </div>
  {#if requirements?.afterFinalFeedback && !requirements.atReview && card.kind === "feedback"}<AfterFinalFeedbackBar after={requirements.afterFinalFeedback} hasOverview={requirements.afterFinalFeedbackHasOverview} needsConfirmation={requirements.afterFinalFeedbackNeedsConfirmation} {connected} />{/if}
</section>

<style>
  .nowcard { padding: 22px clamp(16px, 4vw, 24px); border-radius: 18px; background: var(--deep); border: 1px solid rgba(226, 105, 79, 0.45); display: flex; flex-direction: column; gap: 16px; min-width: 0; box-sizing: border-box; }
  .nowcard.next, .nowcard.paused, .nowcard.waiting, .nowcard.interrupted, .nowcard.lost { border-color: var(--line-stronger); }
  .nowcard.needs_you { border-color: var(--amber-border); }
  .nowcard.done { border-color: rgba(156, 196, 154, 0.45); }
  .compact { padding: 20px; gap: 14px; }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; }
  .compact .top { flex-direction: column; align-items: stretch; }
  .name { display: flex; align-items: center; gap: 14px; min-width: 0; flex: 1 1 auto; max-width: 100%; }
  .compact .name { gap: 12px; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .words .eyebrow { font-size: 11.5px; }
  .words .amber { color: var(--amber); }
  .name.opened { align-items: flex-start; }
  /* Summary follows the last word of the name, so it takes a line of its own only when that line is full. */
  .title { min-width: 0; line-height: 1.35; }
  .title h2 { display: inline; }
  h2 { margin: 0; font-size: 22px; line-height: 1.35; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .compact h2 { font-size: 18px; }
  .skill { margin: 0; font-size: 13.5px; color: var(--dim); overflow-wrap: anywhere; }
  .skill .mono { font-size: 12.5px; color: var(--text); }
  /* Only a card with GitHub's facts beside it has columns; any other lays its parts out itself. */
  .body, .own { display: contents; }
  .body.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, 320px); gap: 32px; align-items: start; }
  .two .own { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .two .middle { border-top: 0; padding-top: 0; }
  .middle { display: flex; flex-direction: column; gap: 10px; border-top: 1px solid var(--line); padding-top: 14px; }
  .middle:empty { display: none; }
  .compact .middle { flex: 1 1 auto; }
  .said { display: flex; flex-direction: column; gap: 4px; }
  .when { font-size: 13px; color: var(--dim); }
  .say { font-size: 16px; line-height: 1.55; color: var(--text); min-height: 3.1em; }
  .compact .say { font-size: 15px; min-height: 4.65em; }
  .needs_you .say, .waiting .say, .interrupted .say { min-height: 0; font-size: 15px; }
  .lines { font-size: 12.5px; line-height: 1.7; display: grid; grid-template-columns: minmax(0, max-content) minmax(0, max-content) minmax(0, 1fr); gap: 2px 12px; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; overflow-wrap: anywhere; }
  .all { align-self: flex-start; font-size: 13px; color: var(--muted); text-underline-offset: 3px; }
  .activity { padding: 8px 14px; border-radius: 12px; background: var(--bg); display: flex; flex-direction: column; min-width: 0; }
  .act { display: grid; grid-template-columns: fit-content(40%) minmax(0, 1fr) auto; gap: 0 12px; align-items: baseline; padding: 3px 0; font-size: 13px; line-height: 1.55; color: var(--muted); }
  .compact .act { grid-template-columns: auto minmax(0, 1fr) auto; }
  /* A tool Kiln has no word for goes by its own name, which can be long. */
  .act .v { min-width: 64px; box-sizing: border-box; color: var(--dim); overflow-wrap: anywhere; }
  .compact .act .v { min-width: 0; }
  .act .v.now { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--red); }
  .lost .act .v.now { color: var(--dim); }
  .act .v.halted { font-weight: 600; color: var(--amber); }
  .act .target { font-size: 12.5px; color: var(--text); }
  .act :global(.short.mono) { font-size: 12.5px; }
  .w { font-size: 12px; color: var(--dim); white-space: nowrap; }
  .quiet { margin: 0; font-size: 13px; line-height: 1.5; color: var(--dim); }
  .quiet.lead { font-size: 14.5px; color: var(--muted); }
  .box { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(237, 232, 221, 0.2); font-size: 14px; }
  .box p { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--muted); }
  .controls { position: relative; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px; }
  .presses { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
  .nowcard:not(.compact) .controls > :global(p.quiet) { flex: 1 1 260px; align-self: center; }
  .watch.solid { background: var(--red); border-color: var(--red); color: var(--bg); }
  .watch.solid:hover { background: var(--red-hover); }
  .compact .controls { flex-flow: column nowrap; align-items: stretch; }
  .compact .controls > :global(*) { flex: 0 0 auto; align-self: stretch; margin-left: 0; }
  .compact .watch { flex: 1 1 auto; }
  .ahead { display: flex; flex-direction: column; gap: 6px; padding: 16px 18px; border-radius: 12px; border: 1px solid var(--line-stronger); }
  .ahead strong { font-size: 16px; font-weight: 600; color: var(--text); }
  .ahead p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--muted); }
  .ahead .problem { color: var(--amber); }
  .ahead .button { align-self: flex-start; margin-top: 8px; }
  /* What a hold says sits in the card: its own cards lose their frame. */
  .stopped :global(.card) { padding: 0; border: 0; background: none; box-shadow: none; }
  .stopped :global(h2) { font-size: 19px; }
  .compact.roomy .say { min-height: 1.55em; }
  /* Cards side by side set their parts closer, so each shows to the end of its message without scrolling (AC-NOW-03). */
  @media (min-width: 641px) {
    .compact { padding: 16px 18px 18px; gap: 10px; }
    .compact h2 { font-size: 17px; line-height: 1.25; }
    .compact .middle { padding-top: 10px; }
    .compact .said { gap: 2px; }
    .compact .say { line-height: 1.45; min-height: 4.35em; }
    .compact.roomy .say { min-height: 1.45em; }
  }
  /* On a phone a message shows in full. */
  @media (max-width: 640px) {
    .say :global(.short) { display: block; overflow: visible; }
    .presses { flex: 1 1 100%; }
    .watch { flex: 1 1 auto; }
    /* Check again, or Resume, and Read the session share one row. */
    .nowcard :global(.button:not(.small)) { padding: 0 14px; }
  }
</style>
