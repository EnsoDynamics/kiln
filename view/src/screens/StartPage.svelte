<script lang="ts">
  // The start page (Kiln Follow Your Run UI AC-START-01, AC-START-02): one page before any run starts
  // and at both reviews, whether Kiln writes the requirements or the documents are finished already,
  // also while a review's feedback is worked in or its pages are refreshed. The Models and Settings
  // tabs and the start card are the same at each; a review adds its own tab.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { StartPause } from "../../../src/engine/start-from.js";
  import AccountsCard from "../components/AccountsCard.svelte";
  import ExecutionHistory from "../components/ExecutionHistory.svelte";
  import ModelsTab from "../components/ModelsTab.svelte";
  import PrdPage from "../components/PrdPage.svelte";
  import ReviewTab from "../components/ReviewTab.svelte";
  import SettingsTab from "../components/SettingsTab.svelte";
  import StartCard from "../components/StartCard.svelte";
  import { neededAgents } from "../lib/agents.js";
  import type { PageConfig } from "../lib/api.js";
  import { feedbackDraft } from "../lib/live-drafts.svelte.js";
  import { withoutCommands } from "../lib/phases-in-progress.js";
  import type { PageTab } from "../lib/router.svelte.js";

  let { snapshot, config, connected, now, lastSeenAt }: { snapshot: Snapshot; config: PageConfig; connected: boolean; now: number; lastSeenAt?: number | undefined } = $props();
  const shown = $derived(connected ? snapshot : withoutCommands(snapshot));
  let saving = $state(false);
  // The confirmation goes with feedback sent from any field on this page, and leaving the page asks for it again.
  const feedback = $derived(feedbackDraft(config.base));
  $effect(() => { const draft = feedback; return () => { draft.refined = false; }; });
  let paused = $state<StartPause | undefined>(undefined);
  // Each agent the run can use and its readiness (Kiln Phase Model Tiers AC-AGENTS-01 to 03). A fallback-only agent's problem is told by the warning instead.
  const agents = $derived(neededAgents(snapshot));
  const models = $derived(snapshot.settings.models);
  const warning = $derived(models.fallback.warning);
  const unready = $derived(agents.filter(agent => agent.readinessErrors?.length && agent.agentId !== warning?.agentId));
</script>

{#snippet modelsTab()}
  <ModelsTab snapshot={shown} {connected}>
    <div class="agents">
      {#each agents as agent (agent.agentId)}{#if agent.modelListError}<p class="message">{agent.modelListError}</p>{/if}{/each}
      {#if models.problem && snapshot.modelsTab.table}<p class="message">{models.problem}</p>{/if}
      {#if warning}<p><strong>The fallback’s agent, {warning.agent}, isn’t ready</strong><span class="message">{warning.problem} {warning.remedy} Until then, this run waits at a usage limit as if the fallback were off.</span></p>{/if}
      {#each unready as agent (agent.agentId)}<p class="message">{agent.readinessErrors!.join(" ")}</p>{/each}
      <p class="help">Listed models do not guarantee account access.</p>
    </div>
  </ModelsTab>
{/snippet}
{#snippet settingsTab()}<SettingsTab snapshot={shown} {connected} bind:saving changed={paused?.changed} onchange={() => { paused = undefined; }} />{/snippet}
{#snippet reviewTab()}<ReviewTab snapshot={shown} {connected} {now} refined={feedback.refined} />{/snippet}
{#snippet startCard(tab: PageTab)}<StartCard snapshot={shown} {connected} {tab} {saving} bind:refined={feedback.refined} bind:paused />{/snippet}
{#snippet accountsCard()}<AccountsCard snapshot={shown} {connected} {now} />{/snippet}
{#snippet below()}{#key snapshot.continuation?.acceptance?.newExecutionId}<ExecutionHistory {snapshot} {config} {connected} />{/key}{/snippet}

{#if snapshot.start}
  <PrdPage snapshot={shown} {connected} {now} {lastSeenAt} page="start" models={modelsTab} settings={settingsTab} review={snapshot.requirements?.atReview || snapshot.requirements?.review ? reviewTab : undefined} start={startCard} accounts={accountsCard} {below} />
{/if}

<style>
  .agents { display: flex; flex-direction: column; gap: 6px; font-size: 13px; line-height: 1.55; }
  p { margin: 0; overflow-wrap: anywhere; }
  strong { display: block; font-weight: 600; }
  .message { color: var(--amber); }
  .help { font-size: 12.5px; color: var(--dim); }
</style>
