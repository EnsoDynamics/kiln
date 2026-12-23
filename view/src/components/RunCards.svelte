<script lang="ts">
  // What a run is doing, in cards (Kiln Follow Your Run UI AC-START-02, AC-SAME-02): the work in
  // progress, stopped, paused or waiting, a stop of the whole run, the hold after a restart, or what
  // was delivered, under the button for how many phases build at once until the build is over, with
  // the permission stopped work asks for and, during the requirements, the feedback form. The run page has them above its tabs, and the start page on its Review tab while a
  // review's feedback is worked in or its pages are refreshed.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AtOnceOverCards from "./AtOnceOverCards.svelte";
  import Delivered from "./Delivered.svelte";
  import DevelopmentDelivery from "./DevelopmentDelivery.svelte";
  import HeldCard from "./HeldCard.svelte";
  import PausePanel from "./PausePanel.svelte";
  import PhaseCards from "./PhaseCards.svelte";
  import RequirementsFeedback from "./RequirementsFeedback.svelte";
  import RunPausePanel from "./RunPausePanel.svelte";
  import WorkCard from "./WorkCard.svelte";
  import WorkInProgress from "./WorkInProgress.svelte";
  import type { PageConfig } from "../lib/api.js";
  import { onlyStop, showsCards, withoutCommands } from "../lib/phases-in-progress.js";

  let { snapshot, config, connected, now }: { snapshot: Snapshot; config: PageConfig; connected: boolean; now: number } = $props();
  // The cards alone hold terminal commands, which a page that has lost Kiln doesn't offer.
  const shown = $derived(connected ? snapshot : withoutCommands(snapshot));
  const beforePrd = $derived(snapshot.requirements?.beforePrd);
  const complete = $derived(snapshot.feature.state === "complete");
  const cards = $derived(showsCards(snapshot));
  const stop = $derived(cards || beforePrd ? undefined : onlyStop(shown));
  // A stop of the whole run is where the bar's marker leads as "the stop", one of a piece of work as that work.
  const buildAhead = $derived(!complete && !beforePrd && snapshot.settingsRows.rows.some(row => row.key === "phases_at_once" && row.canChange));
  const stopId = $derived(stop && snapshot.journey?.marker.target.place === "stop" ? "run-stops" : `work-${stop?.phaseId}`);
</script>

{#if buildAhead}<AtOnceOverCards {snapshot} {connected} />{/if}
{#if beforePrd}
  <!-- The method puts a step before the PRD next, which Kiln doesn't run (Kiln Requirements Stages AC-PLAN-08). -->
  <section class="card before-prd" id="run-stops"><h2>{beforePrd.title} comes before the PRD.</h2>
    <p>The Enso Method puts <span class="mono">{beforePrd.skill}</span> next for this work, and Kiln starts at the PRD. Run it in a session of your own, commit what it writes, then reset Kiln for this PRD below and start again.</p></section>
{:else if cards}
  <PhaseCards snapshot={shown} {connected} {now} />
  {#if snapshot.pause.run || snapshot.pause.runOffer}<RunPausePanel {snapshot} {connected} />{/if}
{:else if stop}
  {#key stop.key}<div id={stopId} class="work"><WorkCard snapshot={shown} entry={stop} {connected} {now} /></div>{/key}
  {#if stop.headerState === "paused"}<PausePanel {snapshot} {connected} />{/if}
{:else if snapshot.feature.state === "paused"}<div id="run-stops" class="work"><HeldCard {snapshot} {connected} {now} /></div>
{:else if complete}<Delivered {snapshot} {connected} {now} {config} />
{:else}<WorkInProgress {snapshot} {connected} {now} />{/if}
<!-- The permission stopped work asks for stands with it, whichever tab is open. -->
{#if !complete}<DevelopmentDelivery {snapshot} {config} {connected} part="request" />{/if}
<!-- Feedback is taken at every state of the requirements (Kiln Requirements Stages AC-TALK-02). -->
{#if snapshot.requirements && !beforePrd}<RequirementsFeedback {snapshot} {connected} showAfterCard={false} />{/if}

<style>
  .work { min-width: 0; scroll-margin-top: 16px; }
  .before-prd { border-color: var(--amber-border); }
  .before-prd h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(26px, 3.4vw, 34px); line-height: 1.15; color: var(--text); }
  .before-prd p { margin: 0; max-width: 640px; font-size: 15px; color: var(--muted); }
</style>
