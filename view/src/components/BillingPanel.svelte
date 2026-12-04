<script lang="ts">
  // One account's card: how it is billed for the next run and at the agent's last launch, Cursor
  // CLI's usage, and, for a route billed separately from a subscription, the warning, who would
  // use it and the acceptance (Kiln Home Status and Navigation AC-BILL-02 to AC-BILL-04, AC-BILL-06).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { BillingSummary } from "../../../src/billing/inspection.js";
  import { billingHeading, type BillingCard } from "../../../src/billing/cards.js";
  import { billingApproval, refreshMetadata } from "../lib/api.js";
  import { usedByWords } from "../lib/models.js";
  import { viewContext } from "../lib/view-context.js";
  let { snapshot, card, connected = true }: { snapshot: Snapshot; card: BillingCard; connected?: boolean } = $props();
  const { config } = viewContext();
  type Reading = Omit<BillingSummary, "spending"> & { spending?: BillingSummary["spending"] };
  const name = $derived(card.agentId === "codex" ? "Codex" : card.agentId === "cursor" ? "Cursor" : "Claude");
  const history = $derived(snapshot.feature.state !== "not_started" ? card.lastLaunch : undefined);
  let pressing = $state(false);
  let reason = $state<string | undefined>();
  const creditFacts = (s: Reading) => s.credits?.map(c => ({ bucketId: c.bucketId, accountId: c.accountId, balance: c.balance, hasCredits: c.hasCredits }));
  const nextDiffers = $derived(card.reading && (!history || ["agentId", "route", "provider", "email", "orgId", "accountId", "plan", "sources", "approved"].some(k => JSON.stringify((card.reading as Reading)[k as keyof Reading]) !== JSON.stringify(history[k as keyof BillingSummary])) || JSON.stringify(card.reading.overflow?.enabled) !== JSON.stringify(history.overflow?.enabled) || JSON.stringify(creditFacts(card.reading)) !== JSON.stringify(creditFacts(history))));
  async function recheck() {
    pressing = true; const answer = await refreshMetadata(config);
    reason = answer.ok ? undefined : answer.reason; pressing = false;
  }
  async function accept() {
    const separate = card.separate;
    if (!separate || !connected || pressing) return;
    pressing = true;
    try {
      const answer = await billingApproval(config, "approval", { executionId: separate.executionId, readingId: separate.readingId, kind: "paid", approved: true });
      reason = answer.ok ? undefined : answer.reason;
    } finally { pressing = false; }
  }
</script>

{#snippet facts(heading: ReturnType<typeof billingHeading>, s: Reading | undefined, launched: boolean)}
  <strong class="billing-title">{heading.title}</strong>
  {#if heading.identity}<span class="identity">{heading.identity}</span>{/if}
  {#if heading.organization}<span class="identity">Organization: {heading.organization}</span>{/if}
  {#if heading.plan}<p class="source">Plan: {heading.plan}</p>{/if}
  <p>{heading.line}</p>
  {#each s?.credits ?? [] as credit}
    <p class="credit">{connected ? "Available workspace credits" : "Last known workspace credits"} [{credit.bucketId}]: {credit.balance ?? (credit.hasCredits ? "Available" : "None reported")}<br /><span class="source">Workspace account: {credit.accountId} · observed {new Date(credit.observedAt).toLocaleString()}</span></p>
  {/each}
  {#if s?.credits?.length}<p class="source">Your account's spending settings apply.</p>{/if}
  {#if s?.agentId === "claude_code"}
    {#if s.sources.length}<p class="source">Source: {s.sources.join("; ")}</p>{/if}
    {#if s.overflow?.enabled}<p class="overflow">Paid usage is enabled in your Claude account. Your account's spending limits apply.<br /><a href="https://claude.ai/settings/usage" target="_blank" rel="noreferrer">Open Claude usage settings ↗</a></p>{/if}
    {#if launched && s.route === "metered" && !s.spending}<p class="source">{s.approved ? "Billing approved for this PRD execution." : "Approval needed before AI work can start."}</p>{/if}
    {#if s.diagnostics.length}<details><summary>Billing details</summary><p>Additional billing details are unavailable. Detected overrides still need approval. Diagnostic: {s.diagnostics.join(", ")}</p></details>{/if}
  {/if}
  {#if heading.settingsUrl}<p><a href={heading.settingsUrl} target="_blank" rel="noreferrer">Open {s?.agentId === "codex" ? "ChatGPT" : "Cursor"} usage settings ↗</a></p>{/if}
{/snippet}

<section class="card billing" aria-label="{name} billing" data-billing-card={card.id} data-billed={card.billed} class:held={card.held}>
  {#if history}
    <h2 class="eyebrow">{connected ? "Billing used to launch this session" : "Last known billing for this session"}</h2>
    {@render facts(billingHeading(history), history, true)}
    <p class="source">Observed {new Date(history.observedAt).toLocaleString()}. Settings are checked before the next launch.</p>
  {:else if snapshot.feature.state !== "not_started"}<p class="source">{connected ? "Billing for the previous run is unavailable." : "Last known billing · previous run unavailable."}</p>{/if}
  {#if card.pending || card.checking}<p role="status">Checking {card.agentId === "codex" ? "Codex information" : card.agentId === "cursor" ? "Cursor information" : "Claude settings"}…</p>{/if}
  {#if card.reading && (nextDiffers || !history)}
    <h2 class="eyebrow">{connected ? "Billing for the next run" : "Last known billing for the next run"}</h2>
    {@render facts({ title: card.title, line: card.line, ...(card.identity ? { identity: card.identity } : {}), ...(card.organization ? { organization: card.organization } : {}), ...(card.plan ? { plan: card.plan } : {}), ...(card.settingsUrl && !card.separate ? { settingsUrl: card.settingsUrl } : {}) }, card.reading, false)}
  {/if}
  {#each card.usage ?? [] as meter (meter.label)}
    <div class="limit" data-usage={meter.label}><span>{meter.label}</span><span>{meter.percent === null ? "Unknown" : `${meter.percent}%`}</span></div>
    {#if meter.percent !== null}
      <div class="meter" role="meter" aria-label="{meter.label} used" aria-valuemin="0" aria-valuemax="100" aria-valuenow={meter.percent}><span style:width="{Math.min(100, meter.percent)}%"></span></div>
      {#if meter.readAt}<p class="source">Read <time datetime={meter.readAt}>{new Date(meter.readAt).toLocaleString()}</time></p>{/if}
    {:else}<p class="source">{meter.unread}</p>{/if}
  {/each}
  {#if card.separate}
    {@const separate = card.separate}
    <div class="warn" data-separate-charges>
      <span class="warn-title">Charged separately from your subscription</span>
      <p>{separate.terms}</p>
      {#if separate.usedBy.length}<p>Used by: {usedByWords(separate.usedBy)}.</p>{/if}
      <p>{separate.instructions}{#if card.settingsUrl}{" "}<a href={card.settingsUrl} target="_blank" rel="noreferrer">Open {card.title} billing settings ↗</a>{/if}</p>
      <label><input type="checkbox" checked={!!separate.accepted} disabled={!!separate.accepted || !connected || pressing || !separate.canAccept}
        onclick={(event) => { event.preventDefault(); void accept(); }} />
        <span class:accepted={!!separate.accepted}>{separate.accepted ? "Accepted for this run." : "Allow separate charges for this run."}</span>
      </label>
    </div>
  {/if}
  {#if card.unusable}<p class="error" data-unusable>{card.unusable.reason}</p>{/if}
  {#if connected && (card.reading || card.checking)}
    <button type="button" class="button small" disabled={pressing || card.pending} onclick={recheck}>{card.agentId === "claude_code" ? "Recheck billing" : `Refresh ${name} information`}</button>
  {/if}
  {#if !connected}<p class="source">Disconnected. Billing information is last known; reconnect to review billing or continue work.</p>{/if}
  {#if reason}<p role="status" class="error">{reason}</p>{/if}
</section>
<style>
  .billing { gap: 8px; margin-block: 16px; }
  .held { border-color: var(--amber); }
  .billing-title { font-size: 17px; font-weight: 600; }
  .identity { font-size: 14px; overflow-wrap: anywhere; }
  p { margin: 3px 0 9px; font-size: 13px; line-height: 1.55; }
  .source, details { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
  .overflow, .error { color: var(--amber); }
  a { color: inherit; text-underline-offset: 3px; }
  .limit { display: flex; justify-content: space-between; font-size: 13px; color: var(--muted); }
  .meter { height: 4px; border-radius: 999px; background: var(--line); overflow: hidden; }
  .meter span { display: block; height: 100%; background: var(--text); border-radius: 999px; }
  .warn { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--amber); }
  .warn p { margin: 0; overflow-wrap: anywhere; }
  .warn-title { color: var(--amber); font-weight: 600; font-size: 13.5px; }
  .warn label { display: flex; align-items: baseline; gap: 9px; font-size: 13.5px; }
  .accepted { color: var(--green, inherit); font-weight: 600; }
</style>
