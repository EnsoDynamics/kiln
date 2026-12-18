<script lang="ts">
  // The run's page while phases run side by side (Kiln Parallel Phases AC-PAGE-01, mockup
  // kiln-parallel-phases.html): a card for the stops of the whole run and for the restart review
  // above the rest, then one card per phase in progress, in plan order, side by side. A card acts
  // on its own phase: a press inside it points the page's one-phase actions at that phase, and its
  // link opens that phase's own page, where its full stop or live session is.
  import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
  import type { ItemChange } from "../../../src/engine/waivers.js";
  import { checkAgainRun, focusPhase, markCompleteRun, resume, resumeNow, resumePhase, start } from "../lib/api.js";
  import { activityAgent, billingHolds, shortAgentName } from "../lib/agents.js";
  import { finalMessageHtml } from "../lib/markdown.js";
  import { phaseSnapshot } from "../lib/phases-in-progress.js";
  import { phaseOfTotal } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { clockTime } from "../lib/time.js";
  import { atLimitLine, waitingCopy } from "../lib/usage-limit.js";
  import { viewContext } from "../lib/view-context.js";
  import CopyButton from "./CopyButton.svelte";
  import CurrentPhase from "./CurrentPhase.svelte";
  import Icon from "./Icon.svelte";
  import LimitAccount from "./LimitAccount.svelte";
  import MarkComplete from "./MarkComplete.svelte";
  import PhaseCircle from "./PhaseCircle.svelte";
  import StepsRow from "./StepsRow.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config, router } = viewContext();
  const nowDate = $derived(new Date(now));
  const rows = $derived(snapshot.activities ?? snapshot.phases);
  const title = (id: string) => rows.find(row => row.id === id)?.title ?? "";
  const reviewed = $derived(snapshot.restartReview?.phases?.length ? snapshot.restartReview.phases : undefined);
  const REVIEW_WORDS = { start: "Starts again from the beginning.", resume: "Interrupted. Resume Kiln carries it on.", wait: "Waits for usage again, with a fresh reading." } as const;
  // In plan order (AC-PAGE-01).
  const place = (entry: PhaseInProgressView) => { const at = rows.findIndex(row => row.id === entry.phaseId); return at < 0 ? Number.MAX_SAFE_INTEGER : at; };
  const cards = $derived([...(snapshot.inProgress ?? [])].sort((a, b) => place(a) - place(b)));
  // The run's stops: the waiver today's Needs you page offers, once a recheck still fails (AC-PAGE-01).
  const stops = $derived(snapshot.runStops ?? []);
  const waiver = $derived(stops.find(stop => stop.markComplete)?.markComplete);
  const waiverOffer = $derived(waiver?.offered ? waiver : undefined);
  const waiverWaiting = $derived(waiver && !waiver.offered ? waiver.awaitingRecheck : undefined);

  const STATE_WORDS = { needs_you: "Needs you", paused: "Paused", interrupted: "Interrupted", waiting: "Waiting for usage" } as const;
  const cardState = (entry: PhaseInProgressView): keyof typeof STATE_WORDS => entry.headerState === "paused" ? "paused" : entry.state === "working" ? "needs_you" : entry.state;

  let pressing = $state(false);
  let reason = $state<string | undefined>();
  let marking = $state(false);
  let markChanges = $state<ItemChange[]>([]);
  let markError = $state<string | undefined>();
  const drafts = $state<Record<string, string>>({});
  const reasons = $state<Record<string, string | undefined>>({});
  const opened = $state<Record<string, boolean>>({});
  async function act(work: () => Promise<{ ok: boolean; reason?: string }>) {
    pressing = true;
    const answer = await work();
    pressing = false;
    reason = answer.ok ? undefined : answer.reason;
  }
  /** An action on one card's phase, its refusal shown on that card. */
  async function actOn(entry: PhaseInProgressView, work: () => Promise<{ ok: boolean; reason?: string }>) {
    focusPhase(config, entry.key);
    pressing = true;
    const answer = await work();
    pressing = false;
    reasons[entry.key] = answer.ok ? undefined : answer.reason;
    if (answer.ok) drafts[entry.key] = "";
  }
  async function pressWaiver() {
    if (!waiverOffer || pressing || marking) return;
    marking = true; markChanges = []; markError = undefined;
    const answer = await markCompleteRun(config, waiverOffer.checkRunId);
    marking = false;
    if (!answer.ok) { markError = answer.reason; return; }
    if (answer.outcome === "check_results_changed") markChanges = (answer.changes as ItemChange[] | undefined) ?? [];
    else if (answer.outcome === "check_unavailable") markError = String(answer.reason ?? "The checks could not finish. Nothing was marked complete.");
  }
</script>

{#if stops.length}
  <section class="card-now stop" aria-label="The whole run, needs you" data-run-stop>
    {#each stops as stop (stop.phaseId)}
      <div class="stop-part" data-run-stop-part={stop.phaseId}>
        <div class="name"><span class="circle stop mono">!</span><div class="words"><span class="eyebrow">Needs you · the whole run</span><h2>{stop.title}</h2></div></div>
        <p class="line">Stopped {clockTime(stop.stoppedAt, nowDate, { afterWord: true })}. The phases in progress carry on; nothing new starts until it is resolved.</p>
        {#if stop.checks?.length}
          <div class="checks"><span class="eyebrow">Kiln continues when</span>
            {#each stop.checks as check (check.name)}<div class="check" class:passed={check.passed}><strong>{check.name}</strong>{#each check.facts as fact (fact)}<span class="mono fact">{fact}</span>{/each}</div>{/each}
          </div>
        {/if}
      </div>
    {/each}
    <div class="actions">
      <button type="button" class="button solid" disabled={!connected || pressing || marking} onclick={() => act(() => checkAgainRun(config))}><Icon name="check-again" size={15} />Check again</button>
      {#each stops.filter(stop => stop.checkedAt) as stop (stop.phaseId)}<span class="dim">Checked {clockTime(stop.checkedAt!, nowDate, { afterWord: true })}</span>{/each}
    </div>
    {#if waiverOffer}<div class="waiver"><MarkComplete offer={waiverOffer} pending={marking} disabled={!connected || pressing} changes={markChanges} error={markError} onmark={pressWaiver} /></div>
    {:else if waiverWaiting}<div class="waiver"><MarkComplete waiting={waiverWaiting} /></div>{/if}
  </section>
{/if}

{#if reviewed}
  <section class="card-now rest" aria-label="The whole run, ready to resume" data-restart-review>
    <div class="name"><span class="circle held mono">↻</span><div class="words"><span class="eyebrow">Ready to resume · the whole run</span><h2>{reviewed.length === 1 ? `Kiln was stopped while phase ${reviewed[0]!.activityKey} was in progress` : `Kiln was stopped while ${reviewed.length} phases were in progress`}</h2></div></div>
    <p class="line">Resume Kiln picks {reviewed.length === 1 ? "it" : "each one"} up where it stood{reviewed.length === 1 ? "" : ", in this order"}.</p>
    <div>{#each reviewed as one (one.activityKey)}<div class="review-row"><span class="circle held mono">{one.activityKey}</span><span>{REVIEW_WORDS[one.action]}</span></div>{/each}</div>
    <div class="actions"><button type="button" class="button solid" disabled={!connected || pressing} onclick={() => act(() => start(config, false))}><Icon name="arrow" size={15} strokeWidth={1.8} />Resume Kiln</button></div>
  </section>
{/if}

{#if reason}<p class="refusal" role="alert">{reason}</p>{/if}

<div class="cards">
  {#each cards as entry (entry.key)}
    {@const link = phasePath(config.base, entry.phaseId)}
    {@const kind = cardState(entry)}
    {@const stop = entry.needsYou}
    <!-- A press anywhere in a card acts on that card's phase. -->
    <div class="card-slot" data-phase-card={entry.phaseId} data-card-state={entry.state === "working" && entry.current ? entry.headerState : kind} onclickcapture={() => focusPhase(config, entry.key)} role="presentation">
      {#if entry.state === "working" && entry.current}
        <CurrentPhase snapshot={phaseSnapshot(snapshot, entry)} {connected} {now} bringingIn={entry.bringingIn} pausing={entry.headerState === "pausing"} />
      {:else}
        <section class="card-now" class:stop={kind === "needs_you"} class:rest={kind !== "needs_you"} aria-label="Phase {entry.phaseId}, {STATE_WORDS[kind].toLowerCase()}">
          <div class="name">
            <PhaseCircle id={entry.phaseId} tone="amber" />
            <div class="words"><span class="eyebrow">{STATE_WORDS[kind]} · {phaseOfTotal(snapshot, entry.phaseId)}</span><h2>{title(entry.phaseId)}</h2></div>
          </div>
          {#if stop?.steps?.length}<StepsRow steps={stop.steps} live={false} />{:else if entry.waiting?.steps?.length}<StepsRow steps={entry.waiting.steps} live={false} />{/if}
          {#if kind === "needs_you" && stop}
            {#if stop.finalMessage}<div class="story">{@html finalMessageHtml(stop.finalMessage)}</div>{/if}
            <p class="line">Stopped {clockTime(stop.stoppedAt, nowDate, { afterWord: true })}. Its work is in <span class="mono fact">{entry.workspace.folder}</span></p>
            {#if stop.resumeOffered}
              <label class="note"><span class="dim">Your reply to {shortAgentName(activityAgent(snapshot, entry.key).agent)} <span class="optional">Optional</span></span>
                <textarea rows="2" maxlength={4000} bind:value={drafts[entry.key]}></textarea></label>
            {/if}
            <div class="actions">
              {#if stop.resumeOffered}<button type="button" class="button solid" disabled={!connected || pressing || !!snapshot.exit?.holds || billingHolds(snapshot, activityAgent(snapshot, entry.key).agentId, entry.key)} onclick={() => actOn(entry, () => resume(config, drafts[entry.key] ?? ""))}><Icon name="play" size={15} />{(drafts[entry.key] ?? "").trim() ? `Send reply & resume Phase ${entry.phaseId}` : `Resume Phase ${entry.phaseId}`}</button>{/if}
              {#if stop.resumeCommand}<button type="button" class="linkbtn" aria-expanded={!!opened[entry.key]} onclick={() => opened[entry.key] = !opened[entry.key]}>Open the conversation in your terminal</button>{/if}
              <a class="watch" href={link} onclick={(event) => routedClick(event, router, link)}>Open phase {entry.phaseId}<Icon name="arrow" strokeWidth={1.9} /></a>
            </div>
            {#if stop.resumeCommand && opened[entry.key]}<div class="command"><pre class="mono">{stop.resumeCommand}</pre><CopyButton text={stop.resumeCommand} compact /></div>{/if}
          {:else if kind === "paused"}
            <p class="line lead">Paused. Its session is closed and its work is kept in <span class="mono fact">{entry.workspace.folder}</span></p>
            <div class="actions">
              {#if stop?.phaseRecovery}<button type="button" class="button solid" disabled={!connected || pressing} onclick={() => actOn(entry, () => resumePhase(config, stop.phaseRecovery!.target))}><Icon name="play" size={15} />Resume Phase {entry.phaseId}</button>{/if}
              <a class="watch" href={link} onclick={(event) => routedClick(event, router, link)}>Open phase {entry.phaseId}<Icon name="arrow" strokeWidth={1.9} /></a>
            </div>
          {:else if kind === "interrupted"}
            <p class="line lead">Interrupted. Resume Kiln carries it on.</p>
          {:else if entry.waiting}
            {@const wait = entry.waiting}
            {@const agent = activityAgent(snapshot, entry.key)}
            {@const copy = waitingCopy(entry.phaseId, wait.limit, nowDate, wait.agent ?? agent.agent)}
            {@const atLimit = atLimitLine(wait.limit, nowDate)}
            <p class="line lead">{copy.headline}</p>
            <p class="line">{copy.reported} {#if copy.reset}<strong>{copy.reset}</strong>{/if}</p>
            {#if entry.resumeHeldBy?.reason === "restart"}<p class="line act">Action required: the restart review holds its automatic resume. Resume Kiln above starts its wait again with a fresh reading.</p>
            {:else if entry.resumeHeldBy?.reason === "billing"}<p class="line act">Action required: a billing decision for {entry.resumeHeldBy.activityKey === entry.key ? "this phase" : `phase ${entry.resumeHeldBy.activityKey}`} holds its automatic resume.</p>
            {:else if entry.resumeHeldBy?.reason === "pause"}<p class="line act">Action required: the run’s pause holds its automatic resume. Resume the run to let it go on.</p>
            {:else}<p class="line">{copy.resumes}</p>{/if}
            {#if entry.resumeHeldBy?.reason !== "restart"}
              <LimitAccount limit={wait.limit} footnote={copy.footnote} />
              <div class="actions">
                <button type="button" class="button solid" disabled={!connected || pressing || wait.checking === true || entry.resumeHeldBy?.reason === "pause" || billingHolds(snapshot, agent.agentId, entry.key)} onclick={() => actOn(entry, () => resumeNow(config))}><Icon name="play" size={15} />Resume now</button>
                {#if atLimit}<span class="dim">{atLimit}</span>{/if}
                <a class="watch" href={link} onclick={(event) => routedClick(event, router, link)}>See phase {entry.phaseId}<Icon name="arrow" strokeWidth={1.9} /></a>
              </div>
            {/if}
          {/if}
          {#if reasons[entry.key]}<p class="refusal" role="alert">{reasons[entry.key]}</p>{/if}
        </section>
      {/if}
    </div>
  {/each}
</div>

<style>
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
  .card-slot { min-width: 0; display: flex; flex-direction: column; }
  .card-slot > :global(section) { flex: 1; }
  .card-now { padding: 24px 28px; border-radius: 18px; background: var(--deep); border: 1px solid var(--line-strong); display: flex; flex-direction: column; gap: 14px; }
  .card-now.stop { border-color: var(--amber-border); }
  .name { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  h2 { margin: 0; font-size: 19px; font-weight: 600; color: var(--text); }
  .circle { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; flex: none; font-size: 13px; border: 1px solid var(--line-strong); color: var(--muted); }
  .circle.stop { border-color: var(--amber-border); color: var(--amber, var(--text)); }
  .line { margin: 0; font-size: 14px; color: var(--muted); }
  .line.lead { color: var(--text); }
  .line.act { color: var(--text); font-weight: 500; }
  .fact { font-size: 12.5px; color: var(--text); overflow-wrap: anywhere; }
  .checks { display: flex; flex-direction: column; gap: 6px; }
  .check { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 14px; }
  .check.passed { color: var(--dim); }
  .review-row { display: flex; align-items: center; gap: 12px; padding: 6px 0; font-size: 14px; color: var(--muted); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; border-top: 1px solid var(--line); padding-top: 12px; }
  .dim { font-size: 13px; color: var(--dim); }
  .watch { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; color: var(--red); text-decoration: none; }
  .refusal { margin: 0; font-size: 14px; color: var(--amber, var(--text)); }
  .stop-part { display: flex; flex-direction: column; gap: 14px; }
  .stop-part + .stop-part { border-top: 1px solid var(--line); padding-top: 14px; }
  .waiver { border-top: 1px solid var(--line); padding-top: 12px; }
  .story { font-size: 14px; color: var(--muted); max-height: 9em; overflow: hidden; overflow-wrap: anywhere; }
  .story :global(p) { margin: 0 0 6px; }
  .note { display: flex; flex-direction: column; gap: 6px; }
  .note textarea { width: 100%; box-sizing: border-box; font: inherit; font-size: 14px; }
  .optional { color: var(--dim); }
  .linkbtn { background: none; border: none; padding: 0; font: inherit; font-size: 14px; color: var(--muted); text-decoration: underline; cursor: pointer; }
  .command { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .command pre { margin: 0; font-size: 12.5px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--text); }
</style>
