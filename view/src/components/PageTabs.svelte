<script lang="ts">
  // The tabs of the start page and the run page (Kiln Follow Your Run UI AC-START-02): Plan, Models
  // and Settings, always in that order, then Review while there is one. Every panel stays on the
  // page and only the open one shows, so text not sent yet survives a look at another tab.
  import type { Snippet } from "svelte";
  import type { PageTab } from "../lib/router.svelte.js";

  let { tabs, open, count, onOpen }: { tabs: { key: PageTab; body: Snippet }[]; open: PageTab; count?: string | undefined; onOpen: (tab: PageTab) => void } = $props();
  const NAMES: Record<PageTab, string> = { plan: "Plan", models: "Models", settings: "Settings", review: "Review" };
  let list = $state<HTMLElement | undefined>(undefined);
  function onKey(event: KeyboardEvent, index: number): void {
    const to = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : undefined;
    if (to === undefined) return;
    event.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    list?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  }
</script>

<div class="tabs" role="tablist" aria-label="This PRD" bind:this={list}>
  {#each tabs as tab, index (tab.key)}
    <button type="button" role="tab" id="tab-{tab.key}" class="tab" aria-selected={tab.key === open} aria-controls="panel-{tab.key}" tabindex={tab.key === open ? 0 : -1} onclick={() => onOpen(tab.key)} onkeydown={(event) => onKey(event, index)}>{NAMES[tab.key]}{#if tab.key === "plan" && count}{" "}<small>{count}</small>{/if}</button>
  {/each}
</div>
{#each tabs as tab (tab.key)}
  <div id="panel-{tab.key}" class="panel" role="tabpanel" aria-labelledby="tab-{tab.key}" hidden={tab.key !== open}>{@render tab.body()}</div>
{/each}

<style>
  .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); }
  .tab { min-height: 44px; margin-bottom: -1px; padding: 0 16px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--dim); font-size: 15px; font-weight: 500; white-space: nowrap; cursor: pointer; }
  .tab:hover { color: var(--text); }
  .tab[aria-selected="true"] { color: var(--text); font-weight: 600; border-bottom-color: var(--red); }
  .tab small { font-size: 13px; font-weight: 400; color: var(--dim); }
  .panel { min-width: 0; }
  .panel:not([hidden]) { display: flex; flex-direction: column; gap: 20px; }
  @media (max-width: 560px) {
    .tab { padding: 0 12px; }
    .tab small { display: none; }
  }
</style>
