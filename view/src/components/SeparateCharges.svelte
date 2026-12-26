<script lang="ts">
  import type { BillingCard } from "../../../src/billing/cards.js";
  import { billingApproval } from "../lib/api.js";
  import { usedByWords } from "../lib/models.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";

  let { billing, connected, reading }: { billing: BillingCard | undefined; connected: boolean; reading: boolean } = $props();
  const lock = instructionLock();
  const { config } = viewContext();
  const separate = $derived(billing?.separate);
  let pressing = $state(false);
  let reason = $state<string | undefined>();

  async function accept() {
    if (!separate || !connected || pressing || reading) return;
    pressing = true;
    try {
      const answer = await billingApproval(config, "approval", { executionId: separate.executionId, readingId: separate.readingId, kind: "paid", approved: true });
      reason = answer.ok ? undefined : answer.reason;
    } finally { pressing = false; }
  }
</script>

{#if separate}
  <div class="warn" data-separate-charges>
    <span class="w">Charged separately from a subscription</span>
    <p>{separate.terms}</p>
    {#if separate.usedBy.length}<p>Used by: {usedByWords(separate.usedBy)}. They wait for this choice.</p>{/if}
    <p>{separate.instructions}{#if billing?.settingsUrl}{" "}<a href={billing.settingsUrl} target="_blank" rel="noreferrer">Open {billing.title} billing settings ↗</a>{/if}</p>
    <label><input type="checkbox" checked={!!separate.accepted} disabled={lock.held || !!separate.accepted || !connected || pressing || reading || !separate.canAccept}
      onclick={(event) => { event.preventDefault(); void accept(); }} />
      <span class:accepted={!!separate.accepted}>{separate.accepted ? "Accepted for this run." : "Allow separate charges for this run"}</span>
    </label>
    {#if reason}<p role="status" class="error">{reason}</p>{/if}
  </div>
{/if}

<style>
  .warn { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--amber-border); }
  .warn .w { color: var(--amber); font-weight: 600; font-size: 13.5px; }
  .warn p { margin: 0; font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
  .warn a { color: inherit; text-underline-offset: 3px; }
  .warn label { display: flex; align-items: center; gap: 9px; min-height: 36px; font-size: 13.5px; color: var(--text); cursor: pointer; }
  .warn input { width: 18px; height: 18px; margin: 0; accent-color: var(--red); flex: 0 0 auto; }
  .accepted { color: var(--green); font-weight: 600; }
  .error { color: var(--amber); }
</style>
