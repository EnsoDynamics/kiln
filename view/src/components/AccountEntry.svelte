<script lang="ts">
  // One account in the Accounts card (Kiln Accounts and Usage AC-ACCT-02 to 05, AC-NEXT-01 to 03,
  // AC-READ-01, AC-READ-02, AC-PAY-01; mockups 1 to 4 and 10 A to D). An entry not used by this
  // run is one line until Show usage, unless its billing card carries the separate-charges
  // warning, which keeps it in full. Details stay closed until pressed. Everything drawn is the
  // server's: the tag, the limits' names and marks, the threshold, and the next and handed-over facts.
  // `plain` is Model defaults' form (AC-DEFAULTS-01; mockups 5 to 8): every entry in full, with no
  // run tag, billing line, Details or billing warning, and the marks the page worked out itself.
  // Cursor CLI's entry carries its Always-approve tag in both forms (Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08).
  import type { AccountEntry, AccountLimit } from "../../../src/engine/accounts-view.js";
  import { creditWords } from "../../../src/agents/usage-figures.js";
  import { billingHeading } from "../../../src/billing/cards.js";
  import { billingApproval } from "../lib/api.js";
  import { failedLine, handedOverLine, headlineLine, identityLine, nextLine, noAccountLine, resetWords, tagText } from "../lib/accounts.js";
  import { usedByWords } from "../lib/models.js";
  import { clockTime } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import AlwaysApproveTag from "./AlwaysApproveTag.svelte";
  import CodeText from "./CodeText.svelte";
  import SwitchAccountCommand from "./SwitchAccountCommand.svelte";

  // `opened` is Show usage's state and `details` Details': the page's own, closed to begin with (AC-ACCT-04, AC-ACCT-05).
  let { entry, now, connected, closeToLimit, launched, plain = false, opened = $bindable(false), details = $bindable(false) }: { entry: AccountEntry; now: number; connected: boolean; closeToLimit: string; launched: boolean; plain?: boolean; opened?: boolean; details?: boolean } = $props();
  const { config } = viewContext();
  const nowDate = $derived(new Date(now));
  const billing = $derived(entry.billing);
  const separate = $derived(plain ? undefined : billing?.separate);
  let pressing = $state(false);
  let reason = $state<string | undefined>();
  const oneLine = $derived(!plain && entry.tag === "not_used" && !separate && !opened);
  const openedFromLine = $derived(!plain && entry.tag === "not_used" && !separate && opened);
  const who = $derived(identityLine(entry));
  const notes = $derived([
    ...(entry.failed ? [failedLine(entry.failed, nowDate)] : []),
    ...(entry.handedOver ? [handedOverLine(entry.handedOver, nowDate)] : []),
    ...(nextLine(entry, closeToLimit) ? [nextLine(entry, closeToLimit)!] : []),
  ]);
  const history = $derived(launched ? billing?.lastLaunch : undefined);
  // Antigravity CLI links Google's own page for how the account pays: the plan's, or the Gemini API's for a key.
  const antigravityApi = $derived(entry.agentId === "antigravity" && entry.identity === "Gemini API key");
  const settingsUrl = $derived(entry.agentId === "antigravity" ? antigravityApi ? "https://aistudio.google.com/usage" : entry.usage === "separate" ? undefined : "https://one.google.com/ai"
    : billing?.settingsUrl ?? (entry.agentId === "claude_code" && billing?.reading?.route === "subscription" ? "https://claude.ai/settings/usage" : undefined));
  const settingsName = $derived(entry.agentId === "antigravity" ? antigravityApi ? "Gemini API billing" : "Google AI plan settings" : entry.agentId === "codex" ? "ChatGPT usage settings" : entry.agentId === "cursor" ? "Cursor usage settings" : billing?.reading?.route === "subscription" ? "Claude usage settings" : `${billing?.title ?? entry.agent} billing settings`);
  const meterLabel = (limit: AccountLimit) => `${limit.label} used${limit.past && entry.threshold !== undefined ? `, past its ${entry.threshold}% threshold` : ""}`;

  async function accept() {
    if (!separate || !connected || pressing || entry.reading) return;
    pressing = true;
    try {
      const answer = await billingApproval(config, "approval", { executionId: separate.executionId, readingId: separate.readingId, kind: "paid", approved: true });
      reason = answer.ok ? undefined : answer.reason;
    } finally { pressing = false; }
  }
</script>

<div class="acct" class:plain data-account={entry.id} data-tag={plain ? undefined : entry.tag}>
  <div class="acct-head"><span class="aname-row"><span class="aname">{entry.agent}</span>{#if entry.agentId === "cursor"}<AlwaysApproveTag />{/if}</span>{#if !plain}<span class="tag" class:on={entry.tag === "in_use"} class:dash={entry.tag === "not_used"}>{tagText(entry)}</span>{/if}</div>
  {#if entry.noAccount}
    <div class="bill" data-no-account={entry.noAccount.reason}><span class="headline"><CodeText text={noAccountLine(entry.noAccount)} /></span>{#if entry.reading}<span class="quiet" role="status">Reading…</span>{/if}</div>
  {:else if oneLine}
    <div class="bill"><span class="headline">{headlineLine(entry, nowDate)}</span><button type="button" class="linkbtn" aria-expanded="false" onclick={() => (opened = true)}>Show usage</button></div>
  {:else}
    {#if openedFromLine}
      <div class="bill"><span class="headline">{who || entry.agent}</span><button type="button" class="linkbtn" aria-expanded="true" onclick={() => (opened = false)}>Hide usage</button></div>
    {/if}
    <div class="body">
      {#if !openedFromLine && who}<span class="aemail">{who}</span>{/if}
      {#if entry.problem}<p class="note problem" data-problem><CodeText text={entry.problem} /></p>{/if}
      {#if !plain && billing?.unusable}<p class="note" data-unusable><CodeText text={billing.unusable.reason} /></p>{/if}
      {#if !plain && (billing?.checking || billing?.pending)}<p class="quiet" role="status">Checking how {entry.agent} is billed…</p>{/if}
      {#if separate}
        <div class="warn" data-separate-charges>
          <span class="w">Charged separately from a subscription</span>
          <p>{separate.terms}</p>
          {#if separate.usedBy.length}<p>Used by: {usedByWords(separate.usedBy)}. They wait for this choice.</p>{/if}
          <p>{separate.instructions}{#if billing?.settingsUrl}{" "}<a href={billing.settingsUrl} target="_blank" rel="noreferrer">Open {billing.title} billing settings ↗</a>{/if}</p>
          <label><input type="checkbox" checked={!!separate.accepted} disabled={!!separate.accepted || !connected || pressing || !!entry.reading || !separate.canAccept}
            onclick={(event) => { event.preventDefault(); void accept(); }} />
            <span class:accepted={!!separate.accepted}>{separate.accepted ? "Accepted for this run." : "Allow separate charges for this run"}</span>
          </label>
          {#if reason}<p role="status" class="error">{reason}</p>{/if}
        </div>
      {/if}
      {#if entry.usage === "separate"}{#if plain}<p class="note" data-no-limits>Charged separately from a subscription, so there is no usage limit to read.</p>{:else}<span class="quiet" data-no-limits>No usage limits: charged separately from a subscription.</span>{/if}{/if}
      {#if entry.limits.length}
        <div class="limits">
          {#each entry.limits as limit (limit.label)}
            {@const reset = limit.state === "read" ? resetWords(limit, nowDate) : ""}
            <div class="limit" data-limit={limit.label} data-state={limit.state} data-past={limit.past ? "" : undefined}>
              <div class="lhead"><span><span class="llabel">{limit.label}</span>{#if reset}{" "}<span class="lreset">{reset}</span>{/if}</span><span class="lpct" class:near={limit.state === "read" && limit.near} class:quiet={limit.state !== "read"}>{limit.state === "read" ? `${limit.percent}%` : limit.state === "unknown" ? "Unknown" : "Not reported"}</span></div>
              {#if limit.state === "read" && limit.percent !== undefined}
                <span class="meter" role="meter" aria-label={meterLabel(limit)} aria-valuemin="0" aria-valuemax="100" aria-valuenow={limit.percent}><span class="fill" class:near={limit.near} style:width="{Math.min(100, Math.max(0, limit.percent))}%"></span>{#if entry.threshold !== undefined}<span class="tick" class:past={!!limit.past} data-threshold={entry.threshold} style:left="calc({entry.threshold}% - 1px)"></span>{/if}</span>
              {/if}
            </div>
          {/each}
        </div>
      {:else if entry.usage === "unknown"}
        <span class="quiet">Usage unknown</span>
      {/if}
      {#if entry.usageProblem}<p class="quiet" data-usage-problem><CodeText text={entry.usageProblem} /></p>{/if}
      {#if entry.threshold !== undefined}<span class="key"><span class="keytick" aria-hidden="true"></span>Falls back at {entry.threshold}%</span>{/if}
      {#each notes as note (note)}<p class="note">{note}</p>{/each}
      {#if entry.switchAccount && !plain}
        <div class="switch">
          <p>To switch accounts, run this in another terminal, then press Start. The next phase uses whichever account is signed in.</p>
          <SwitchAccountCommand agentId={entry.agentId} />
        </div>
      {/if}
      {#if !plain}<div class="bill"><span>{entry.billingLine ?? ""}</span><button type="button" class="linkbtn" aria-expanded={details} onclick={() => (details = !details)}>{details ? "Hide details" : "Details"}</button></div>{/if}
      {#if details && !plain}
        <div class="facts" data-details>
          {#if billing?.reading?.orgId}<span class="fact"><span>Organization</span><span class="v">{billing.reading.orgId}</span></span>{/if}
          {#if billing?.reading?.accountId}<span class="fact"><span>Account ID</span><span class="v">{billing.reading.accountId}</span></span>{/if}
          {#if billing?.reading?.email && billing.reading.email !== entry.identity}<span class="fact"><span>Billing account</span><span class="v">{billing.reading.email}</span></span>{/if}
          {#each billing?.reading?.credits ?? [] as credit (credit.bucketId)}
            <span class="fact"><span>{connected ? "Workspace credits" : "Last known workspace credits"} [{credit.bucketId}]</span><span class="v">{credit.balance !== undefined ? creditWords(credit.balance) : (credit.hasCredits ? "Available" : "None reported")} · workspace account {credit.accountId} · read {clockTime(credit.observedAt, nowDate)}</span></span>
          {/each}
          {#if entry.agentId === "claude_code" && billing?.reading?.overflow}<span class="fact"><span>Usage credits</span><span class="v">{billing.reading.overflow.enabled ? `On.${billing.reading.overflow.limit ? ` Monthly limit ${billing.reading.overflow.limit}.` : " Your account's spending limits apply."}` : "Off."}</span></span>{/if}
          {#if billing?.reading?.sources.length}<span class="fact"><span>Source</span><span class="v">{billing.reading.sources.join("; ")}</span></span>{/if}
          {#if billing?.reading?.credits?.length}<span class="fact"><span>Spending</span><span class="v">Your account's spending settings apply.</span></span>{/if}
          {#if launched && billing?.reading?.route === "metered" && !separate}<span class="fact"><span>Approval</span><span class="v">{billing.reading.approved ? "Billing approved for this PRD execution." : "Approval needed before AI work can start."}</span></span>{/if}
          {#if history}
            {@const heading = billingHeading(history)}
            <span class="fact" data-last-launch><span>{connected ? "Billing at the last launch" : "Last known billing at the last launch"}</span><span class="v">{[heading.title, history.plan, history.email, history.orgId ? `organization ${history.orgId}` : undefined, history.accountId ? `account ${history.accountId}` : undefined].filter(Boolean).join(", ")}, read {clockTime(history.observedAt, nowDate, { afterWord: true })}. Settings are checked before the next launch.</span></span>
            {#each history.credits ?? [] as credit (credit.bucketId)}
              <span class="fact"><span>{connected ? "Workspace credits at the last launch" : "Last known workspace credits at the last launch"} [{credit.bucketId}]</span><span class="v">{credit.balance !== undefined ? creditWords(credit.balance) : (credit.hasCredits ? "Available" : "None reported")} · workspace account {credit.accountId}</span></span>
            {/each}
          {:else if launched}
            <span class="fact"><span>Billing at the last launch</span><span class="v">{connected ? "Billing for the previous run is unavailable." : "Last known billing · previous run unavailable."}</span></span>
          {/if}
          {#if settingsUrl}<a href={settingsUrl} target="_blank" rel="noreferrer">{settingsName} ↗</a>{/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .acct { display: flex; flex-direction: column; gap: 10px; padding: 18px 0; border-top: 1px solid var(--line); }
  .acct.plain { padding: 0; border-top: 0; min-width: 0; }
  .acct-head { position: relative; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; }
  .aname-row { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .aname { font-size: 16px; font-weight: 600; }
  .tag { display: inline-flex; align-items: center; border-color: var(--line-stronger); color: var(--muted); }
  .tag.on { border-color: var(--text); background: var(--text); color: var(--bg); font-weight: 600; }
  .tag.dash { border-style: dashed; color: var(--dim); }
  .body { display: flex; flex-direction: column; gap: 10px; }
  .aemail { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .quiet { font-size: 12.5px; color: var(--dim); }
  p.quiet { margin: 0; }
  .limits { display: flex; flex-direction: column; gap: 12px; }
  .limit { display: flex; flex-direction: column; gap: 6px; }
  .lhead { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .llabel { font-size: 13.5px; color: var(--text); }
  .lreset { font-size: 12.5px; color: var(--dim); margin-left: 3px; }
  .lpct { font-size: 13.5px; font-weight: 600; white-space: nowrap; color: var(--text); }
  .lpct.near { color: var(--amber); }
  .lpct.quiet { color: var(--dim); font-weight: 600; }
  .meter { position: relative; display: block; height: 6px; border-radius: 999px; background: rgba(237, 232, 221, 0.16); }
  .fill { display: block; height: 100%; border-radius: 999px; background: var(--muted); }
  .fill.near { background: var(--amber); }
  .tick { position: absolute; top: -3px; width: 2px; height: 12px; border-radius: 1px; background: var(--text); }
  .key { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--dim); }
  .keytick { display: inline-block; width: 2px; height: 12px; border-radius: 1px; background: var(--text); }
  .note { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--amber); }
  .bill { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 14px; font-size: 12.5px; color: var(--dim); }
  .headline { font-size: 13px; color: var(--dim); }
  .linkbtn { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .linkbtn:hover { color: var(--text); }
  .facts { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--bg); }
  .fact { display: flex; flex-direction: column; gap: 1px; font-size: 12px; color: var(--dim); overflow-wrap: anywhere; }
  .fact .v { font-size: 12.5px; color: var(--muted); }
  .facts a { font-size: 12.5px; color: var(--muted); text-underline-offset: 3px; }
  .warn { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--amber-border); }
  .warn .w { color: var(--amber); font-weight: 600; font-size: 13.5px; }
  .warn p { margin: 0; font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
  .warn a { color: inherit; text-underline-offset: 3px; }
  .warn label { display: flex; align-items: center; gap: 9px; min-height: 36px; font-size: 13.5px; color: var(--text); cursor: pointer; }
  .warn input { width: 18px; height: 18px; margin: 0; accent-color: var(--red); flex: 0 0 auto; }
  .accepted { color: var(--green); font-weight: 600; }
  .error { color: var(--amber); }
  .switch { display: flex; flex-direction: column; gap: 8px; }
  .switch p { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.55; }
</style>
