<script lang="ts">
  // What a run is doing, in cards (Kiln Follow Your Run UI AC-NOW-01, AC-NOW-02, AC-START-02,
  // AC-SAME-02): the line over them with the button for how many phases build at once, where a pause
  // stands, then the work in progress, stopped, paused or waiting, a stop of the whole run, the hold
  // after a restart, the work that comes next, or what was delivered. The permission stopped work asks
  // for and, during the requirements, the feedback follow. The run page has them above its tabs, and
  // the start page on its Review tab while a review's feedback is worked in or its pages are refreshed.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AfterFinalFeedbackBar from "./AfterFinalFeedbackBar.svelte";
  import CardsHeading from "./CardsHeading.svelte";
  import Delivered from "./Delivered.svelte";
  import DevelopmentDelivery from "./DevelopmentDelivery.svelte";
  import HeldCard from "./HeldCard.svelte";
  import PauseBand from "./PauseBand.svelte";
  import PhaseCards from "./PhaseCards.svelte";
  import ProgressCard from "./ProgressCard.svelte";
  import RequirementsFeedback from "./RequirementsFeedback.svelte";
  import WorkCard from "./WorkCard.svelte";
  import type { PageConfig } from "../lib/api.js";
  import { inProgressCard, onlyStop, showsCards, withoutCommands } from "../lib/phases-in-progress.js";

  let { snapshot, config, connected, now, inReview = false }: { snapshot: Snapshot; config: PageConfig; connected: boolean; now: number; /** On the Review tab the card stands alone, and the tab says itself what was sent. */ inReview?: boolean } = $props();
  // The cards alone hold terminal commands, which a page that has lost Kiln doesn't offer.
  const shown = $derived(connected ? snapshot : withoutCommands(snapshot));
  const beforePrd = $derived(snapshot.requirements?.beforePrd);
  const complete = $derived(snapshot.feature.state === "complete");
  const cards = $derived(showsCards(snapshot));
  const stop = $derived(cards || beforePrd ? undefined : onlyStop(shown));
  // The one thing in progress, or the next one: its own card, unless it has stopped, waits or was interrupted.
  const only = $derived(cards || beforePrd || snapshot.restartReview ? undefined : snapshot.work?.[0]);
  const card = $derived(only && inProgressCard(only.state) ? only : undefined);
  // What a final review's feedback leads to is on that feedback's card, or stands alone between its sessions.
  const afterFinal = $derived(card?.kind === "feedback" || snapshot.requirements?.atReview ? undefined : snapshot.requirements?.afterFinalFeedback);
  // A stop of the whole run is where the bar's marker leads as "the stop", one of a piece of work as that work.
  const stopId = $derived(stop && snapshot.journey?.marker.target.place === "stop" ? "run-stops" : `work-${stop?.phaseId}`);
</script>

{#if !inReview}<CardsHeading {snapshot} {connected} />{/if}
<PauseBand {snapshot} {connected} />
{#if beforePrd}
  <!-- The method puts a step before the PRD next, which Kiln doesn't run (Kiln Requirements Stages AC-PLAN-08). -->
  <section class="card before-prd" id="run-stops"><h2>{beforePrd.title} comes before the PRD.</h2>
    <p>The Enso Method puts <span class="mono">{beforePrd.skill}</span> next for this work, and Kiln starts at the PRD. Run it in a session of your own, commit what it writes, then reset Kiln for this PRD below and start again.</p></section>
{:else if cards}
  <PhaseCards snapshot={shown} {connected} {now} />
{:else if card}
  {#key card.key}<div id="work-{card.key}" class="work"><ProgressCard snapshot={shown} {card} entry={card.state === "paused" ? stop : undefined} bringingIn={snapshot.current?.bringingIn} {connected} {now} /></div>{/key}
{:else if stop}
  {#key stop.key}<div id={stopId} class="work"><WorkCard snapshot={shown} entry={stop} {connected} {now} /></div>{/key}
{:else if snapshot.feature.state === "paused"}<div id="run-stops" class="work"><HeldCard {snapshot} {connected} {now} /></div>
{:else if complete}<Delivered {snapshot} {connected} {now} {config} />{/if}
{#if afterFinal && !complete}<section class="card" aria-label="After your feedback"><AfterFinalFeedbackBar after={afterFinal} hasOverview={snapshot.requirements?.afterFinalFeedbackHasOverview} needsConfirmation={snapshot.requirements?.afterFinalFeedbackNeedsConfirmation} {connected} standalone /></section>{/if}
<!-- The permission stopped work asks for stands with it, whichever tab is open. -->
{#if !complete}<DevelopmentDelivery {snapshot} {config} {connected} part="request" />{/if}
<!-- Feedback is taken at every state of the requirements (Kiln Requirements Stages AC-TALK-02). -->
{#if !inReview && snapshot.requirements && !beforePrd}<RequirementsFeedback {snapshot} {connected} carried={!!card?.message.feedback && card.state !== "paused"} />{/if}

<style>
  .work { min-width: 0; scroll-margin-top: 16px; }
  .before-prd { border-color: var(--amber-border); }
  .before-prd h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(26px, 3.4vw, 34px); line-height: 1.15; color: var(--text); }
  .before-prd p { margin: 0; max-width: 640px; font-size: 15px; color: var(--muted); }
</style>
