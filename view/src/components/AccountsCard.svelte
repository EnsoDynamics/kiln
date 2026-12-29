<script lang="ts">
  // The Accounts card on every page of a run (Kiln Accounts and Usage AC-ACCT-01 to 06; mockups 1
  // to 4 and 10 A to D): every signed-in account, in the order the server gives, under a heading
  // saying how long ago they were read, with the one Refresh that rereads them all. While a read a
  // Refresh started is in flight, the heading says Reading usage in place of both. All named accounts show their limits. Unused accounts
  // lists the accounts no choice names (Kiln Follow Your Run UI AC-ACCOUNTS-01).
  //
  // On Model defaults (`defaults`; AC-DEFAULTS-01, mockups 5 to 8) every entry is in full, in the
  // fixed agent order, tagged with its place among the choices, with no billing line or Details, marked against the thresholds in view
  // (none while the view reads Never, Always or one model). Its Refresh is the page's only one:
  // it also rereads the models each account offers, after which the page reads its view again
  // (`onrefreshed`), and it is unavailable while a save other than a threshold's is in flight.
  //
  //   <AccountsCard {snapshot} {connected} {now} defaults={{ thresholds: { claude_code: 95, codex: 95, cursor: 80 }, roles: { claude_code: "First choice" }, disabled: saving, onrefreshed: reread }} />
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { AgentId } from "../../../src/state/agent-ids.js";
  import { refreshMetadata } from "../lib/api.js";
  import { defaultsEntries } from "../lib/accounts.js";
  import { ago } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import AccountEntry from "./AccountEntry.svelte";

  // `every` is Unused accounts's state: the page's own, closed to begin with.
  let { snapshot, connected, now, every = $bindable(false), defaults }: { snapshot: Snapshot; connected: boolean; now: number; every?: boolean; defaults?: { thresholds?: Partial<Record<AgentId, number>> | undefined; /** Each provider's place among the choices; one with none isn't used. */ roles: Partial<Record<AgentId, string>>; disabled?: boolean; onrefreshed?: () => void } } = $props();
  const { config } = viewContext();
  const uid = $props.id();
  const accounts = $derived(snapshot.accounts);
  const entries = $derived(defaults ? defaultsEntries(accounts.entries, defaults.thresholds) : accounts.entries);
  const launched = $derived(snapshot.feature.state !== "not_started");
  const billingStopAgent = $derived(snapshot.runStops?.find(stop => stop.kind === "billing")?.billingAgentId);
  const kept = (entry: (typeof entries)[number]) => entry.shown !== "other" || !!entry.billing?.separate || !!entry.closeness;
  const unused = $derived(entries.filter(entry => !kept(entry)).length);
  let pressing = $state(false);
  let reason = $state<string | undefined>();

  async function refresh() {
    if (!connected || pressing) return;
    pressing = true;
    try {
      const answer = await refreshMetadata(config);
      reason = answer.ok ? undefined : answer.reason;
    } finally { pressing = false; }
    defaults?.onrefreshed?.();
  }
</script>

<section class="card accounts" class:defaults={!!defaults} aria-labelledby="{uid}-accounts-h" data-accounts>
  <div class="heading">
    <h2 id="{uid}-accounts-h" class="eyebrow">Accounts{!defaults && entries.length ? " · % used" : ""}</h2>
    {#if connected && accounts.reading}
      <span class="reading" role="status"><svg class="spin" aria-hidden="true" width="13" height="13" viewBox="0 0 16 16"><path d="M8 2a6 6 0 1 1-6 6"></path></svg>Reading usage</span>
    {:else}
      <span class="read"><span>{accounts.readAt ? `Read ${ago(accounts.readAt, new Date(now))}` : "Not read yet"}</span><button type="button" class="linkbtn" data-refresh disabled={!connected || pressing || !!defaults?.disabled} onclick={refresh}>Refresh</button></span>
    {/if}
  </div>
  {#if reason}<p class="error" role="status">{reason}</p>{/if}
  {#if defaults}
    <div class="grid">
      {#each entries as entry (entry.id)}<AccountEntry {entry} {now} {connected} {launched} plain role={defaults.roles[entry.agentId] ?? "Not used"} />{/each}
    </div>
  {:else}
    {#each entries.filter(entry => every || kept(entry)) as entry (entry.id)}
      <AccountEntry {entry} {now} {connected} {launched} form={entry.shown === "other" ? "other" : "full"} resumes={snapshot.settings.resumeAfterUsageLimit} approvalOnRunCard={connected && entry.agentId === billingStopAgent} />
    {/each}
    {#if unused}<button type="button" class="linkbtn every" aria-expanded={every} data-every-limit onclick={() => (every = !every)}>{every ? "Hide unused accounts" : `Unused accounts (${unused})`}</button>{/if}
  {/if}
</section>

<style>
  /* It fills its column: beside the cards, or across a narrow page. */
  .accounts { gap: 0; padding: 22px; }
  /* On Model defaults the card spans the page, its entries side by side (mockups 5 to 8). */
  .accounts.defaults { gap: 10px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 24px 36px; }
  .heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 12px; padding-bottom: 8px; }
  .read, .reading { display: inline-flex; align-items: center; gap: 12px; font-size: 12.5px; color: var(--dim); }
  .reading { gap: 8px; min-height: 36px; color: var(--muted); }
  .spin { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; transform-origin: center; animation: accounts-spin 1s linear infinite; }
  @keyframes accounts-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
  .linkbtn { display: inline-flex; align-items: center; min-height: 36px; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .every { width: 100%; border-top: 1px solid var(--line); padding-top: 10px; }
  .accounts:not(.defaults) { container-type: inline-size; padding-bottom: 16px; }
  @container (max-width: 340px) { .read { gap: 7px; font-size: 12px; } .eyebrow { letter-spacing: .04em; font-size: 11px; } .heading { gap: 4px; } }
  .linkbtn:hover { color: var(--text); }
  .linkbtn:disabled { opacity: 0.4; cursor: not-allowed; }
  .error { margin: 0 0 8px; font-size: 12.5px; color: var(--amber); }
</style>
