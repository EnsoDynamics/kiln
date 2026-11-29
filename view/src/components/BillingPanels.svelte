<script lang="ts">
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { ReviewedCharge } from "../../../src/billing/spending.js";
  import { billingApproval, refreshMetadata } from "../lib/api.js";
  import BillingPanel from "./BillingPanel.svelte";
  import { viewContext } from "../lib/view-context.js";
  let { snapshot, connected = true }: { snapshot: Snapshot; connected?: boolean } = $props();
  const { config } = viewContext();
  const agents = $derived(snapshot.agents.filter(a => a.billing));
  const rows = $derived(agents.flatMap(agent => (agent.spendingRoutes ?? []).map(route => ({ ...route, agent: agent.agent }))));
  const payers = $derived([...new Set(rows.flatMap(r => r.billing.next?.spending?.charges.map(c => c.payer) ?? []))]);
  const decisions = $derived(agents.flatMap(a => a.billing?.decisions ?? []));
  const execution = $derived(agents[0]?.billing?.executionId);
  let busy = $state(false);
  let reason = $state("");
  function forPayer(payer: string) {
    const charges = new Map<string, { charge: ReviewedCharge; routes: Set<string>; canApprove: boolean }>();
    for (const row of rows) for (const charge of row.billing.next?.spending?.charges ?? []) {
      if (charge.payer !== payer) continue;
      const group = charges.get(charge.readingId) ?? { charge, routes: new Set<string>(), canApprove: !!row.billing.next?.canApprove };
      group.routes.add(`${row.activity} · ${row.agent} · ${row.model}`);
      charges.set(charge.readingId, group);
    }
    return [...charges.values()];
  }
  async function choose(readingId: string) {
    if (!execution || !connected || busy) return;
    busy = true;
    try {
      const result = await billingApproval(config, "approval", { executionId: execution, readingId, kind: "paid", approved: true });
      reason = result.ok ? "" : result.reason;
    } finally { busy = false; }
  }
  async function refresh() {
    busy = true;
    try { const result = await refreshMetadata(config); reason = result.ok ? "" : result.reason; }
    finally { busy = false; }
  }
</script>

{#each agents.filter(a => a.agentId !== "cursor") as agent (agent.agentId)}
  <BillingPanel {snapshot} {agent} {connected} />
{/each}

{#if rows.length || decisions.length}
<section class="card spending" aria-label="Spending review">
  <h2>Spending for this execution</h2>
  {#if !connected}<p>Disconnected. Showing the last spending check.</p>{/if}
  {#each rows.filter(row => row.slot !== undefined) as row}
    <p>{row.activity} · {row.slot ? `Fallback ${row.slot}` : "First choice"} · {row.agent} · {row.model} · {row.skipped ? `Skipped: ${row.skipped}` : row.required ? "Required" : "Alternative"}
      {#if row.agent === "Cursor CLI"}
        · {row.meter ? `${row.meter.label}: ${row.meter.percent}% at ${row.meter.observedAt}` : "Applicable usage unknown"}
      {/if}
    </p>
  {/each}
  {#each payers as payer}
    <h3>{payer}</h3>
    {#each forPayer(payer) as group (group.charge.readingId)}
      {@const charge = group.charge}
      <p><strong>{charge.plan} · {charge.route}</strong></p>
      <p>{[...group.routes].join(" · ")}</p>
      {#if charge.required === "subscription"}<p>{charge.trigger}. {charge.exposure}.</p>{/if}
      <details><summary>How to manage charges</summary><p>{charge.instructions} <a href={charge.settingsUrl} target="_blank" rel="noreferrer">Open account settings ↗</a></p></details>
      {#if charge.required === "subscription"}
        <p>Ready. Your subscription’s spending settings apply.</p>
      {:else if charge.required === "included"}
        <p>Ready. The provider enforces included-only use.</p>
      {:else if charge.required === "paid"}
        <p>{charge.trigger}. {charge.exposure}.</p>
        <label><input type="checkbox" checked={!!charge.paidId} disabled={!!charge.paidId || !connected || busy || !group.canApprove}
          onclick={(event) => { event.preventDefault(); void choose(charge.readingId); }} />
          {charge.paidId ? "Accepted for this execution." : "Allow separate charges for this run."}
        </label>
      {/if}
    {/each}
  {/each}
  {#each rows.filter(r => !r.billing.next?.spending || r.billing.next.spending.unavailable) as row}
    <p><strong>{row.agent} · {row.model} · {row.activity}</strong><br />{row.billing.next?.spending?.unavailable ?? "Checking spending terms…"}</p>
  {/each}
  {#each agents.filter(a => a.agentId === "cursor" && a.billing?.lastLaunch) as a}
    {@const last = a.billing!.lastLaunch!}
    <details><summary>Billing used at the last {a.agent} launch</summary><p>{last.email ?? last.accountId ?? last.provider ?? "Payer unavailable"} · {last.plan ?? last.route} · {last.observedAt}</p>
      {#each last.spending?.charges ?? [] as c}<p>{c.payer} · {c.trigger} · {c.exposure}</p>{/each}
    </details>
  {/each}
  {#if decisions.length}
    <details><summary>Saved spending decisions</summary>
      {#each decisions as d (d.id)}<p>{d.terms.payer} · {d.terms.trigger} · {d.terms.exposure} · {d.kind}</p>{/each}
    </details>
  {/if}
  <button class="button small" disabled={!connected || busy} onclick={refresh}>Recheck spending</button>
  {#if reason}<p role="status">{reason}</p>{/if}
</section>
{/if}
<style>
  .spending { gap: .65rem; margin-block: 1rem; }
  h2, h3, p { margin: 0; }
  h3 { margin-top: .5rem; }
  label { display: flex; align-items: baseline; gap: .55rem; }
  details, p, label { font-size: .875rem; line-height: 1.5; overflow-wrap: anywhere; }
</style>
