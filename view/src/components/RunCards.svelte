<script lang="ts">
  // What a run is doing, in cards (Kiln Follow Your Run UI AC-NOW-01, AC-NOW-02, AC-START-02,
  // AC-STOP-01, AC-STOP-03, AC-SAME-02): the stops of the whole run and the card after a restart, then
  // the line over the cards with the button for how many phases build at once, where a pause stands,
  // and one card for each piece of work, whatever state it is in, for the work that comes next, or for
  // what was delivered. During the requirements, the feedback follows. The run page has them above its tabs, and the start page on its Review tab while a review's
  // feedback is worked in or its pages are refreshed.
  import { delivered } from "../../../src/engine/run-state.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AfterFinalFeedbackBar from "./AfterFinalFeedbackBar.svelte";
  import CardsHeading from "./CardsHeading.svelte";
  import Delivered from "./Delivered.svelte";
  import PauseBand from "./PauseBand.svelte";
  import PhaseCards from "./PhaseCards.svelte";
  import ProgressCard from "./ProgressCard.svelte";
  import RequirementsFeedback from "./RequirementsFeedback.svelte";
  import RestartCard from "./RestartCard.svelte";
  import RunCheckFailed from "./RunCheckFailed.svelte";
  import RunStops from "./RunStops.svelte";
  import type { PageConfig } from "../lib/api.js";
  import { NewPhasesCheck } from "../lib/new-phases-check.svelte.js";
  import { showsCards, withoutCommands } from "../lib/phases-in-progress.js";

  let { snapshot, config, connected, now, inReview = false }: { snapshot: Snapshot; config: PageConfig; connected: boolean; now: number; /** On the Review tab the card stands alone, and the tab says itself what was sent. */ inReview?: boolean } = $props();
  // The cards alone hold terminal commands, which a page that has lost Kiln doesn't offer.
  const shown = $derived(connected ? snapshot : withoutCommands(snapshot));
  // Set once the build is over, whatever its merge or the push of a new plan is doing.
  const finished = $derived(delivered(snapshot));
  const newPhases = new NewPhasesCheck(() => ({ config, snapshot, connected }));
  const cards = $derived(showsCards(snapshot));
  // The one thing in progress, or the next one; a finished run has its merge, with the push of a new plan above it, and a restart everything that was in progress.
  const alone = $derived(cards ? [] : finished || shown.restart ? shown.work ?? [] : shown.work?.slice(0, 1) ?? []);
  const card = $derived(cards ? undefined : shown.work?.[0]);
  // What a final review's feedback leads to is on that feedback's card, or stands alone between its sessions.
  const afterFinal = $derived(card?.kind === "feedback" || snapshot.requirements?.atReview ? undefined : snapshot.requirements?.afterFinalFeedback);
  // Paused and stopped work has a reply or a note of its own, so feedback keeps a field under the card.
  const carried = $derived(!!card?.message.feedback && card.state !== "paused" && card.state !== "needs_you");
</script>

<RunStops snapshot={shown} {connected} {now} />
{#if shown.restartReviewCheckFailed}<RunCheckFailed snapshot={shown} problem={shown.restartReviewCheckFailed.error} {connected} />
{:else if shown.restart}<RestartCard snapshot={shown} restart={shown.restart} {connected} {now} />{/if}
{#if !inReview}<CardsHeading {snapshot} {connected} />{/if}
<PauseBand {snapshot} {connected} />
{#if cards}
  <PhaseCards snapshot={shown} {connected} {now} />
{:else}
  {#each alone as one (one.key)}<div id="work-{one.key}" class="work"><ProgressCard snapshot={shown} card={one} bringingIn={snapshot.current?.bringingIn} {newPhases} {connected} {now} /></div>{/each}
{/if}
{#if finished}<Delivered {snapshot} {connected} {now} {config} {newPhases} />{/if}
{#if afterFinal && !finished}<section class="card" aria-label="After your feedback"><AfterFinalFeedbackBar after={afterFinal} hasOverview={snapshot.requirements?.afterFinalFeedbackHasOverview} needsConfirmation={snapshot.requirements?.afterFinalFeedbackNeedsConfirmation} {connected} standalone /></section>{/if}
<!-- Feedback is taken at every state of the requirements (Kiln Requirements Stages AC-TALK-02), except before a step Kiln doesn't run. -->
{#if !inReview && snapshot.requirements && !snapshot.requirements.beforePrd}<RequirementsFeedback {snapshot} {connected} {carried} />{/if}

<style>
  .work { min-width: 0; scroll-margin-top: 16px; }
</style>
