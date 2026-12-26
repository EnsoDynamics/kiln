<script lang="ts">
  // The run page (Kiln Follow Your Run UI AC-START-02, AC-KEEP-01): what is in progress, stopped or
  // delivered in cards above the tabs, the plan open under them, and the accounts beside them with the
  // line about Kiln's terminal. A build has it from its first step to the merge, and a requirements run
  // whenever it isn't at a review.
  import { delivered } from "../../../src/engine/run-state.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AccountsCard from "../components/AccountsCard.svelte";
  import ExecutionHistory from "../components/ExecutionHistory.svelte";
  import ModelsTab from "../components/ModelsTab.svelte";
  import PrdPage from "../components/PrdPage.svelte";
  import RunCards from "../components/RunCards.svelte";
  import SettingsTab from "../components/SettingsTab.svelte";
  import type { PageConfig } from "../lib/api.js";
  import { terminalLine } from "../lib/progress.js";

  let { snapshot, config, connected, now, lastSeenAt }: { snapshot: Snapshot; config: PageConfig; connected: boolean; now: number; lastSeenAt?: number | undefined } = $props();
  // A finished run has its earlier deliveries last of what was delivered, above the tabs.
  const finished = $derived(delivered(snapshot));
</script>

{#snippet runCards()}<RunCards {snapshot} {config} {connected} {now} />{/snippet}

{#snippet modelsTab()}<ModelsTab {snapshot} {connected} />{/snippet}

{#snippet settingsTab()}<SettingsTab {snapshot} {connected} />{/snippet}

{#snippet accountsCard()}
  <AccountsCard {snapshot} {connected} {now} />
  {#if connected}<p class="terminal" data-kiln-terminal>{#each terminalLine(snapshot).split("kiln run") as part, index (index)}{#if index > 0}<span class="code-inline">kiln run</span>{/if}{part}{/each}</p>{/if}
{/snippet}

{#snippet below()}
  {#if !finished}{#key snapshot.continuation?.acceptance?.newExecutionId}<ExecutionHistory {snapshot} {config} {connected} />{/key}{/if}
{/snippet}

<PrdPage {snapshot} {connected} {now} {lastSeenAt} page="run" cards={runCards} models={modelsTab} settings={settingsTab} accounts={accountsCard} {below} />

<style>
  .terminal { margin: 0; padding: 0 4px; font-size: 13px; color: var(--dim); line-height: 1.55; text-wrap: pretty; }
</style>
