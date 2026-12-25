<script lang="ts">
  // The line at the top of the Models and Settings tabs, with Save as my defaults and Go back to my
  // defaults beside it while each applies (Kiln Follow Your Run UI AC-DEFAULTS-01, AC-DEFAULTS-02),
  // and what else the tab leads to.
  import type { Snippet } from "svelte";
  import type { TabStanding } from "../../../src/engine/setting-rows.js";
  import { tabLine } from "../lib/tab-line.js";
  import Icon from "./Icon.svelte";

  let { tab, standing, justSaved, underway, busy = false, problem, onsave, onback, children }: {
    tab: "models" | "settings"; standing: TabStanding; justSaved: boolean; underway: boolean; busy?: boolean;
    /** Why the last press of either button changed nothing. */ problem?: string | undefined;
    onsave: () => void; onback: () => void; children?: Snippet;
  } = $props();
  const line = $derived(tabLine(tab, standing, { justSaved, underway }));
</script>

<div class="scope" data-standing={justSaved ? "saved" : standing.standing}>
  <span class="line" role="status" data-tab-line>{#if line.done}<span class="done"><Icon name="check" size={14} strokeWidth={2} /></span>{/if}<span>{line.text}</span></span>
  {#if standing.canSave || standing.canGoBack || children}
    <span class="ways">
      {#if standing.canSave}<button type="button" class="way" disabled={busy} onclick={onsave}>Save as my defaults</button>{/if}
      {#if standing.canGoBack}<button type="button" class="way" disabled={busy} onclick={onback}>Go back to my defaults</button>{/if}
      {@render children?.()}
    </span>
  {/if}
</div>
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}

<style>
  .scope { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 20px; min-height: 44px; border-bottom: 1px solid var(--line); font-size: 14px; color: var(--muted); }
  .line { display: inline-flex; align-items: center; gap: 8px; flex: 1 1 280px; min-width: 0; padding: 6px 0; line-height: 1.45; }
  .done { display: inline-flex; flex: none; color: var(--green); }
  .ways { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 18px; }
  .way, .ways :global(a) { display: inline-flex; align-items: center; min-height: 40px; padding: 0; border: 0; background: none; color: var(--muted); font: inherit; font-size: 13.5px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .way:hover:not(:disabled), .ways :global(a:hover) { color: var(--text); }
  .way:disabled { opacity: 0.4; cursor: not-allowed; }
  .problem { margin: 8px 0 0; font-size: 13px; line-height: 1.5; color: var(--amber); overflow-wrap: anywhere; }
</style>
