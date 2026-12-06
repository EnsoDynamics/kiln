<script lang="ts">
  // The Accounts card on every page of a run (Kiln Accounts and Usage AC-ACCT-01 to 06; mockups 1
  // to 4 and 10 A to D): every signed-in account, in the order the server gives, under a heading
  // saying how long ago they were read, with the one Refresh that rereads them all. While a read a
  // Refresh started is in flight, the heading says Reading usage in place of both.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { refreshMetadata } from "../lib/api.js";
  import { closeToLimitLine } from "../lib/accounts.js";
  import { ago } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import AccountEntry from "./AccountEntry.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config } = viewContext();
  const uid = $props.id();
  const accounts = $derived(snapshot.accounts);
  const closeToLimit = $derived(closeToLimitLine(snapshot));
  const launched = $derived(snapshot.feature.state !== "not_started");
  let pressing = $state(false);
  let reason = $state<string | undefined>();

  async function refresh() {
    if (!connected || pressing) return;
    pressing = true;
    try {
      const answer = await refreshMetadata(config);
      reason = answer.ok ? undefined : answer.reason;
    } finally { pressing = false; }
  }
</script>

<section class="card accounts" aria-labelledby="{uid}-accounts-h" data-accounts>
  <div class="heading">
    <h2 id="{uid}-accounts-h" class="eyebrow">Accounts</h2>
    {#if accounts.reading}
      <span class="reading" role="status"><svg class="spin" aria-hidden="true" width="13" height="13" viewBox="0 0 16 16"><path d="M8 2a6 6 0 1 1-6 6"></path></svg>Reading usage</span>
    {:else}
      <span class="read"><span>{accounts.readAt ? `Read ${ago(accounts.readAt, new Date(now))}` : "Not read yet"}</span><button type="button" class="linkbtn" data-refresh disabled={!connected || pressing} onclick={refresh}>Refresh</button></span>
    {/if}
  </div>
  {#if reason}<p class="error" role="status">{reason}</p>{/if}
  {#each accounts.entries as entry (entry.id)}
    <AccountEntry {entry} {now} {connected} {closeToLimit} {launched} />
  {/each}
</section>

<style>
  /* The mockups draw the card about 380px wide; on the Running and Paused pages the side column already sets it. */
  .accounts { gap: 0; max-width: 400px; }
  .heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 12px; padding-bottom: 8px; }
  .read, .reading { display: inline-flex; align-items: center; gap: 12px; font-size: 12.5px; color: var(--dim); }
  .reading { gap: 8px; min-height: 36px; color: var(--muted); }
  .spin { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; transform-origin: center; animation: accounts-spin 1s linear infinite; }
  @keyframes accounts-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
  .linkbtn { display: inline-flex; align-items: center; min-height: 36px; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .linkbtn:hover { color: var(--text); }
  .linkbtn:disabled { opacity: 0.4; cursor: not-allowed; }
  .error { margin: 0 0 8px; font-size: 12.5px; color: var(--amber); }
</style>
