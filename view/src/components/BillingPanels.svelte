<script lang="ts">
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { ReviewedCharge, SpendingKind } from "../../../src/billing/spending.js";
  import { SPENDING_WARNING } from "../../../src/billing/spending-warning.js";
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
  async function choose(kind: SpendingKind, readingId: string, decisionId?: string) {
    if (!execution || !connected || busy) return;
    busy = true;
    try {
      const result = await billingApproval(config, decisionId ? "clear" : "approval", decisionId ? { executionId: execution, decisionId } : { executionId: execution, readingId, kind, approved: true });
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
      <details><summary>How to manage charges</summary><p>{charge.instructions} <a href={charge.settingsUrl} target="_blank" rel="noreferrer">Open account settings ↗</a></p></details>
      {#if charge.required === "included"}
        <p>Ready. The provider enforces included-only use.</p>
      {:else}
        {#if charge.required === "warning"}
          <label><input type="checkbox" checked={!!charge.warningId} disabled={!connected || busy || !charge.warningId && !group.canApprove} onclick={(event) => { event.preventDefault(); void choose("warning", charge.readingId, charge.warningId); }} />{SPENDING_WARNING}</label>
        {/if}
        <label><input type="checkbox" checked={!!charge.paidId} disabled={!connected || busy || !charge.paidId && !group.canApprove} onclick={(event) => { event.preventDefault(); void choose("paid", charge.readingId, charge.paidId); }} />Allow {payer} to pay for this execution. {charge.trigger}. {charge.exposure}.</label>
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
      {#each decisions as d (d.id)}<p>{d.terms.payer} · {d.terms.trigger} · {d.terms.exposure} · {d.kind} <button disabled={!connected || busy} onclick={() => choose(d.kind, d.termsId, d.id)}>Withdraw</button></p>{/each}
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
