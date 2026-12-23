<script lang="ts">
  // The run's page while phases run side by side (Kiln Parallel Phases AC-PAGE-01, mockup
  // kiln-parallel-phases.html): a card for the stops of the whole run and for the restart review
  // above the rest, then one card per phase in progress, in plan order, side by side. A card acts
  // on its own phase: a press inside it points the page's one-phase actions at that phase, and its
  // link opens that phase's own page, where its full stop or live session is.
  import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
  import type { ItemChange } from "../../../src/engine/waivers.js";
  import { checkAgainRun, focusPhase, markCompleteRun, start } from "../lib/api.js";
  import { headerLine } from "../../../src/engine/run-words.js";
  import { capitalized } from "../lib/progress.js";
  import { phaseSnapshot } from "../lib/phases-in-progress.js";
  import { clockTime } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import CheckRows from "./CheckRows.svelte";
  import CurrentPhase from "./CurrentPhase.svelte";
  import Icon from "./Icon.svelte";
  import MarkComplete from "./MarkComplete.svelte";
  import PausePanel from "./PausePanel.svelte";
  import WorkCard from "./WorkCard.svelte";
  import SeparateCharges from "./SeparateCharges.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config } = viewContext();
  const nowDate = $derived(new Date(now));
  const rows = $derived(snapshot.activities ?? snapshot.phases);
  const reviewed = $derived(snapshot.restartReview?.phases?.length ? snapshot.restartReview.phases : undefined);
  const REVIEW_WORDS = { start: "Starts again from the beginning.", resume: "Interrupted. Resume Kiln carries it on.", wait: "Waits for usage again, with a fresh reading." } as const;
  // In plan order (AC-PAGE-01).
  const place = (entry: PhaseInProgressView) => { const at = rows.findIndex(row => row.id === entry.phaseId); return at < 0 ? Number.MAX_SAFE_INTEGER : at; };
  const cards = $derived([...(snapshot.inProgress ?? [])].sort((a, b) => place(a) - place(b)));
  /** How many run at once, and what starts next or what holds it (AC-PAGE-03). */
  const comesNext = $derived(connected ? capitalized((headerLine(snapshot)?.additions ?? []).join(" · ")) : "");
  // The run's stops: the waiver today's Needs you page offers, once a recheck still fails (AC-PAGE-01).
  const stops = $derived(snapshot.runStops ?? []);
  const waiverStop = $derived(stops.find(stop => stop.markComplete));
  const waiver = $derived(waiverStop?.markComplete);
  const waiverOffer = $derived(waiver?.offered ? waiver : undefined);
  const waiverWaiting = $derived(waiver && !waiver.offered ? waiver.awaitingRecheck : undefined);

  /** Running, or pausing with no stop yet: the card is today's running card. */
  const running = (entry: PhaseInProgressView) => !!entry.current && (entry.state === "working" || entry.headerState === "pausing");
  /** A Pause now of its own, not the run's, whose Cancel is on its card; the run's pause has its panel above the cards. */
  const pausingOnItsOwn = (entry: PhaseInProgressView) => !snapshot.pause.run || snapshot.pause.run.rows.some(row => row.activityKey === entry.phaseId && row.kind === "on_its_own");

  let pressing = $state(false);
  let reason = $state<string | undefined>();
  let marking = $state(false);
  let markChanges = $state<ItemChange[]>([]);
  let markError = $state<string | undefined>();
  let markedStop = $state<string | undefined>();
  async function act(work: () => Promise<{ ok: boolean; reason?: string }>) {
    pressing = true;
    const answer = await work();
    pressing = false;
    reason = answer.ok ? undefined : answer.reason;
  }
  async function pressWaiver() {
    if (!waiverOffer || !waiverStop || pressing || marking) return;
    marking = true; markedStop = waiverStop.phaseId; markChanges = []; markError = undefined;
    const answer = await markCompleteRun(config, waiverOffer.checkRunId);
    marking = false;
    if (!answer.ok) { markError = answer.reason; return; }
    if (answer.outcome === "check_results_changed") markChanges = (answer.changes as ItemChange[] | undefined) ?? [];
    else if (answer.outcome === "check_unavailable") markError = String(answer.reason ?? "The checks could not finish. Nothing was marked complete.");
  }
</script>

{#if stops.length}
  <section class="card-now stop" id="run-stops" aria-label="The whole run, needs you" data-run-stop>
    {#each stops as stop (stop.phaseId)}
      {@const paying = snapshot.accounts.entries.find(entry => entry.agentId === stop.billingAgentId && entry.billing?.separate)}
      <div class="stop-part" data-run-stop-part={stop.phaseId}>
        <div class="name"><span class="circle stop mono">!</span><div class="words"><span class="eyebrow">Needs you · the whole run</span><h2>{stop.title}</h2></div></div>
        <p class="line">Stopped {clockTime(stop.stoppedAt, nowDate, { afterWord: true })}. The phases in progress carry on; nothing new starts until it is resolved.</p>
        {#if stop.checks?.length}
          <div class="checks"><span class="eyebrow">Kiln continues when</span>
            <CheckRows {snapshot} checks={stop.checks} changes={markedStop === stop.phaseId ? markChanges : []} />
          </div>
        {/if}
        {#if paying}
          <SeparateCharges billing={paying.billing} {connected} reading={!!paying.reading} />
          <p class="line">After resolving billing, press Check again to carry on.</p>
        {/if}
        {#if stop.kind === "plan" && stop.markComplete && !stop.markComplete.offered && !stop.markComplete.awaitingRecheck}
          <p class="line">{stop.markComplete.reason}</p>
        {/if}
      </div>
    {/each}
    <div class="actions">
      <button type="button" class="button solid" disabled={!connected || pressing || marking} onclick={() => { markChanges = []; markError = undefined; void act(() => checkAgainRun(config)); }}><Icon name="check-again" size={15} />Check again</button>
      {#each stops.filter(stop => stop.checkedAt) as stop (stop.phaseId)}<span class="dim">Checked {clockTime(stop.checkedAt!, nowDate, { afterWord: true })}</span>{/each}
    </div>
    {#if waiverOffer}<div class="waiver"><MarkComplete offer={waiverOffer} pending={marking} disabled={!connected || pressing} changes={markChanges} error={markError} onmark={pressWaiver} /></div>
    {:else if waiverWaiting}<div class="waiver"><MarkComplete waiting={waiverWaiting} /></div>{/if}
  </section>
{/if}

{#if reviewed}
  <section class="card-now rest" id={stops.length ? undefined : "run-stops"} aria-label="The whole run, ready to resume" data-restart-review>
    <div class="name"><span class="circle held mono">↻</span><div class="words"><span class="eyebrow">Ready to resume · the whole run</span><h2>{reviewed.length === 1 ? `Kiln was stopped while phase ${reviewed[0]!.activityKey} was in progress` : `Kiln was stopped while ${reviewed.length} phases were in progress`}</h2></div></div>
    <p class="line">Resume Kiln picks {reviewed.length === 1 ? "it" : "each one"} up where it stood{reviewed.length === 1 ? "" : ", in this order"}.</p>
    <div>{#each reviewed as one (one.activityKey)}<div class="review-row"><span class="circle held mono">{one.activityKey}</span><span>{REVIEW_WORDS[one.action]}</span></div>{/each}</div>
    <div class="actions"><button type="button" class="button solid" disabled={!connected || pressing} onclick={() => act(() => start(config, false))}><Icon name="arrow" size={15} strokeWidth={1.8} />Resume Kiln</button></div>
  </section>
{/if}

{#if reason}<p class="refusal" role="alert">{reason}</p>{/if}

{#if comesNext}<p class="dim comes-next" data-comes-next>{comesNext}</p>{/if}
<div class="cards">
  {#each cards as entry (entry.key)}
    {@const one = phaseSnapshot(snapshot, entry)}
    <!-- A press anywhere in a card acts on that card's phase. -->
    <div class="card-slot" data-phase-card={entry.phaseId} id="work-{entry.phaseId}" data-card-state={running(entry) || entry.headerState === "paused" || entry.headerState === "pausing" ? entry.headerState : entry.state === "working" ? entry.launchHeldByBilling ? "billing_held" : "starting" : entry.state} onclickcapture={() => focusPhase(config, entry.key)} role="presentation">
      {#if running(entry)}
        <!-- Running, or still pausing: today's running card, with the pausing panel while a Pause now of its own finishes its step. -->
        <CurrentPhase snapshot={one} {connected} {now} bringingIn={entry.bringingIn} pausing={entry.headerState === "pausing"} />
        {#if connected && entry.headerState === "pausing" && pausingOnItsOwn(entry)}<PausePanel snapshot={one} {connected} />{/if}
      {:else}
        <WorkCard snapshot={one} {entry} {connected} {now} link />
      {/if}
    </div>
  {/each}
</div>

<style>
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: 16px; }
  .card-slot { min-width: 0; display: flex; flex-direction: column; }
  .card-slot > :global(section) { flex: 1; }
  .card-now { padding: 24px clamp(16px, 4vw, 28px); border-radius: 18px; background: var(--deep); border: 1px solid var(--line-strong); display: flex; flex-direction: column; gap: 14px; }
  .card-now.stop { border-color: var(--amber-border); }
  .name { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  h2 { margin: 0; font-size: 19px; font-weight: 600; color: var(--text); }
  .circle { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; flex: none; font-size: 13px; border: 1px solid var(--line-strong); color: var(--muted); }
  .circle.stop { border-color: var(--amber-border); color: var(--amber, var(--text)); }
  .line { margin: 0; font-size: 14px; color: var(--muted); }
  .checks { display: flex; flex-direction: column; gap: 6px; }
  .review-row { display: flex; align-items: center; gap: 12px; padding: 6px 0; font-size: 14px; color: var(--muted); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; border-top: 1px solid var(--line); padding-top: 12px; }
  .dim { font-size: 13px; color: var(--dim); }
  .refusal { margin: 0; font-size: 14px; color: var(--amber, var(--text)); }
  .stop-part { display: flex; flex-direction: column; gap: 14px; }
  .stop-part + .stop-part { border-top: 1px solid var(--line); padding-top: 14px; }
  .waiver { border-top: 1px solid var(--line); padding-top: 12px; }
</style>
