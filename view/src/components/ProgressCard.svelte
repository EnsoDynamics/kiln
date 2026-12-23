<script lang="ts">
  // One piece of work in progress, or the work that comes next (Kiln Follow Your Run UI AC-NOW-01,
  // AC-NOW-02, AC-PAUSE-03; technical design, "One Card"): what it runs on, its steps or its skill,
  // what its agent said last and is doing, and what a person can do about it. Alone it is large, with
  // the last three actions and Pause; beside others it is compact, and Pause stands over the cards.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { bringingInHeading, bringingInLine } from "../../../src/engine/parallel-view.js";
  import { activityAgent, billingHolds } from "../lib/agents.js";
  import { start } from "../lib/api.js";
  import { pauseOffered, stateWord, type CardEntry } from "../lib/phases-in-progress.js";
  import { capitalized, nextPhase, pausedAfter, pausedStages, phaseName } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { ago, clockTime, seconds } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import AfterFinalFeedbackBar from "./AfterFinalFeedbackBar.svelte";
  import Icon from "./Icon.svelte";
  import MessageField from "./MessageField.svelte";
  import PauseBand from "./PauseBand.svelte";
  import PauseMenu from "./PauseMenu.svelte";
  import PhaseCardStop from "./PhaseCardStop.svelte";
  import PhaseCircle from "./PhaseCircle.svelte";
  import Shortened from "./Shortened.svelte";
  import StepsRow from "./StepsRow.svelte";
  import WorkStrip from "./WorkStrip.svelte";

  // `snapshot` as this work sees it (`phaseSnapshot`). `entry`: its hold, once it is paused. `ownPause`: a phase paused by itself has the band of that pause here.
  let { snapshot, card, entry, bringingIn, connected, now, compact = false, ownPause = false }: { snapshot: Snapshot; card: WorkCardView; entry?: CardEntry | undefined; bringingIn?: string[] | undefined; connected: boolean; now: number; compact?: boolean; ownPause?: boolean } = $props();
  const { config, router } = viewContext();
  const nowDate = $derived(new Date(now));
  const moving = $derived(card.state === "running" || card.state === "pausing");
  /** "34s ago" within the last minute, then "2 min ago". */
  const since = (at: string) => { const ms = now - Date.parse(at); return ms < 60_000 ? `${seconds(ms)} ago` : ago(at, nowDate); };
  const word = $derived(stateWord(card.state, connected));
  const path = $derived(phasePath(config.base, card.key));
  const doing = $derived(card.doing);
  const step = $derived(card.next === "paused" ? "paused" : undefined);

  // The next work while the run is paused with nothing in progress (AC-PAUSE-03): why nothing is running, and Resume.
  const after = $derived(pausedAfter(snapshot));
  const stages = $derived(pausedStages(snapshot));
  const nextRow = $derived(nextPhase(snapshot));
  const nextName = $derived(stages?.next?.title ?? (card.kind === "phase" ? `phase ${card.key}` : card.kind === "pull_request" ? "the pull request" : nextRow ? phaseName(nextRow.id, snapshot) : `the ${card.title.toLowerCase()}`));
  const finished = $derived(stages ? stages.after && { name: stages.after.title, doneAt: stages.after.doneAt } : after && { name: phaseName(after.id, snapshot), doneAt: after.doneAt });
  let pressing = $state(false);
  let reason = $state<string | undefined>();
  async function resume() {
    pressing = true;
    const answer = await start(config, false);
    pressing = false;
    reason = answer.ok ? undefined : answer.reason;
  }
  const NEXT_WORDS = { exiting: "Kiln is exiting after the current step, so this starts once it is open again.", starting: "Kiln starts this next." } as const;
  const requirements = $derived(snapshot.requirements);
  const delivery = $derived(snapshot.current?.phaseId === card.key ? snapshot.current.deliveryActivity : undefined);
</script>

<section class="nowcard {card.state}" class:compact class:lost={!connected} data-work-card={card.state} data-card-form={compact ? "compact" : "large"} aria-label="{capitalized(card.eyebrow)}, {word.toLowerCase()}">
  <div class="top">
    <div class="name">
      <PhaseCircle id={card.circle} tone={moving ? connected ? "implementing" : "amber" : "next"} />
      <div class="words"><span class="eyebrow">{word} · {card.eyebrow}</span><h2>{card.title}</h2></div>
    </div>
    <WorkStrip strip={card.strip} state={card.state} {now} tight={compact} />
  </div>
  {#if card.steps}<StepsRow steps={card.steps} live={connected && moving} halted={!moving && card.state !== "next"} followUp={moving && snapshot.current?.followUp === true} />
  {:else if card.skill}<p class="skill"><span>Skill</span> <span class="mono">{card.skill}</span></p>{/if}
  <div class="middle">
    {#if card.said}
      {@const said = card.said}
      <div class="said" data-said><span class="when">{said.by} said · {since(said.at)}</span>
        <div class="say"><Shortened text={said.text} lines={compact ? 5 : 3} whole={said.cut ? () => router?.go(`${path}?line=${said.line}`) : undefined} /></div></div>
    {/if}
    {#if doing || card.lastActions.length && !compact || card.state === "paused"}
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
  {#if ownPause && card.state === "pausing"}<PauseBand {snapshot} {connected} alone />{/if}

  {#if card.state === "paused" && entry}
    <div class="stopped"><PhaseCardStop {snapshot} {entry} {now} /></div>
  {:else if card.state === "next"}
    {#if step}
      <div class="ahead" data-next-paused><strong>Paused before {nextName}</strong>
        <p>{#if finished}You asked Kiln to pause after {finished.name}. It finished{#if finished.doneAt}{" "}at {clockTime(finished.doneAt, nowDate, { afterWord: true })}{/if}, committed and pushed.{" "}{/if}Nothing is running.</p>
        {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
        <button type="button" class="button solid" class:busy={pressing} aria-busy={pressing} disabled={!connected || pressing || !!snapshot.exit?.holds || billingHolds(snapshot, activityAgent(snapshot, nextRow?.id).agentId, nextRow?.id)} data-resume-run onclick={resume}>Resume</button></div>
    {:else}<p class="quiet lead" data-next={card.next}>{requirements?.plan.status === "reading" ? "Kiln is reading the plan again." : NEXT_WORDS[card.next === "exiting" ? "exiting" : "starting"]}</p>{/if}
    {#if card.message.feedback && !requirements?.beforePrd}<MessageField {snapshot} message={card.message} agent={card.strip.agent} {connected} />{/if}
  {:else}
    <div class="controls">
      <MessageField {snapshot} message={card.message} agent={card.strip.agent} {connected} />
      <div class="presses">
        {#if !compact && pauseOffered(snapshot)}<PauseMenu {snapshot} {connected} label="Pause" />{/if}
        {#if card.session}<a class="button watch" class:solid={!compact} href={path} onclick={(event) => routedClick(event, router, path)}>Watch the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
      </div>
    </div>
  {/if}
  {#if requirements?.afterFinalFeedback && !requirements.atReview && card.kind === "feedback"}<AfterFinalFeedbackBar after={requirements.afterFinalFeedback} hasOverview={requirements.afterFinalFeedbackHasOverview} needsConfirmation={requirements.afterFinalFeedbackNeedsConfirmation} {connected} />{/if}
</section>

<style>
  .nowcard { padding: 22px clamp(16px, 4vw, 24px); border-radius: 18px; background: var(--deep); border: 1px solid rgba(226, 105, 79, 0.45); display: flex; flex-direction: column; gap: 16px; min-width: 0; box-sizing: border-box; container-type: inline-size; }
  .nowcard.next, .nowcard.paused, .nowcard.lost { border-color: var(--line-stronger); }
  .compact { padding: 20px; gap: 14px; }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; }
  .compact .top { flex-direction: column; align-items: stretch; }
  .name { display: flex; align-items: center; gap: 14px; min-width: 0; flex: 1 1 auto; max-width: 100%; }
  .compact .name { gap: 12px; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .words .eyebrow { font-size: 11.5px; }
  h2 { margin: 0; font-size: 22px; line-height: 1.35; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .compact h2 { font-size: 18px; }
  .skill { margin: 0; font-size: 13.5px; color: var(--dim); overflow-wrap: anywhere; }
  .skill .mono { font-size: 12.5px; color: var(--text); }
  .middle { display: flex; flex-direction: column; gap: 10px; border-top: 1px solid var(--line); padding-top: 14px; }
  .middle:empty { display: none; }
  .compact .middle { flex: 1 1 auto; }
  .said { display: flex; flex-direction: column; gap: 4px; }
  .when { font-size: 13px; color: var(--dim); }
  .say { font-size: 16px; line-height: 1.55; color: var(--text); min-height: 3.1em; }
  .compact .say { font-size: 15px; min-height: 4.65em; }
  .activity { padding: 8px 14px; border-radius: 12px; background: var(--bg); display: flex; flex-direction: column; min-width: 0; }
  .act { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; gap: 0 12px; align-items: baseline; padding: 3px 0; font-size: 13px; line-height: 1.55; color: var(--muted); }
  .compact .act { grid-template-columns: auto minmax(0, 1fr) auto; }
  .act .v { color: var(--dim); white-space: nowrap; }
  .act .v.now { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--red); }
  .lost .act .v.now { color: var(--dim); }
  .act .v.halted { font-weight: 600; color: var(--amber); }
  .act .target { font-size: 12.5px; color: var(--text); }
  .act :global(.short.mono) { font-size: 12.5px; }
  .w { font-size: 12px; color: var(--dim); white-space: nowrap; }
  .quiet { margin: 0; font-size: 13px; line-height: 1.5; color: var(--dim); }
  .quiet.lead { font-size: 14.5px; color: var(--muted); }
  .problem { color: var(--amber); }
  .box { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(237, 232, 221, 0.2); font-size: 14px; }
  .box p { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--muted); }
  .controls { position: relative; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px; }
  .presses { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
  .controls > :global(p.quiet) { flex: 1 1 260px; align-self: center; }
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
  @container (min-width: 600px) { .compact .say { min-height: 1.55em; } }
  /* On a phone a message shows in full. */
  @media (max-width: 640px) {
    .say :global(.short) { display: block; overflow: visible; }
    .presses { flex: 1 1 100%; }
    .watch { flex: 1 1 auto; }
  }
</style>
