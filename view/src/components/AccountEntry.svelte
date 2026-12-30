<script lang="ts">
  // One account in the Accounts card (Kiln Accounts and Usage AC-ACCT-02 to 05, AC-NEXT-01 to 03,
  // AC-READ-01, AC-READ-02, AC-PAY-01). `form` is what the card shows of it (Kiln Follow Your Run UI
  // AC-ACCOUNTS-01): in full or, for an account no choice names, one line
  // until Show usage. The separate-charges warning keeps any entry in full. Details stay closed until pressed. Everything drawn is the
  // server's: the tag, the limits' names and marks, the threshold, and the next and handed-over facts.
  // `plain` is Model defaults' form (AC-DEFAULTS-01; mockups 5 to 8): every entry in full, with
  // its place among the choices in place of a run tag, and no billing line, Details or billing warning, and the marks the page worked out itself.
  // Cursor CLI's entry carries its Always-approve tag in both forms (Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08),
  // and Antigravity CLI's where its terminal sandbox can't run (Kiln Antigravity CLI AC-RUN-02).
  import type { AccountEntry, AccountLimit } from "../../../src/engine/accounts-view.js";
  import { creditWords } from "../../../src/agents/usage-figures.js";
  import { billingHeading } from "../../../src/billing/cards.js";
  import { codexPlanName } from "../../../src/billing/codex.js";
  import { ACCOUNT_OF, alwaysApproveOf, closenessWords, failedLine, fallsLine, handedOverLine, headlineLine, identityLine, thresholdCaption, noAccountLine, resetWords, tagText } from "../lib/accounts.js";
  import { clockTime } from "../lib/time.js";
  import { fallsBackWords } from "../../../src/models/thresholds.js";
  import AlwaysApproveTag from "./AlwaysApproveTag.svelte";
  import CodeText from "./CodeText.svelte";
  import SeparateCharges from "./SeparateCharges.svelte";
  import SwitchAccountCommand from "./SwitchAccountCommand.svelte";

  // `opened` is Show usage's state and `details` Details': the page's own, closed to begin with (AC-ACCT-04, AC-ACCT-05).
  let { entry, now, connected, launched, form = "full", resumes = true, plain = false, role, approvalOnRunCard = false, opened = $bindable(false), details = $bindable(false) }: { entry: AccountEntry; now: number; connected: boolean; launched: boolean; form?: "full" | "other"; /** The PRD waits out a usage limit rather than stopping. */ resumes?: boolean; plain?: boolean; /** Its place among the choices, on Model defaults. */ role?: string; approvalOnRunCard?: boolean; opened?: boolean; details?: boolean } = $props();
  const nowDate = $derived(new Date(now));
  const alwaysApprove = $derived(alwaysApproveOf(entry));
  const billing = $derived(entry.billing);
  const separate = $derived(plain ? undefined : billing?.separate);
  const oneLine = $derived(form === "other" && !separate && !opened);
  const openedFromLine = $derived(form === "other" && !separate && opened);
  const compact = $derived(!plain && form === "full");
  const hasGeminiMeter = $derived(compact && entry.agentId === "antigravity" && entry.limits.some(limit => limit.scope?.name === "gemini" && limit.state === "read"));
  const secondary = (limit: AccountLimit) => hasGeminiMeter && limit.scope?.by === "group" && limit.scope.name === "claude_gpt";
  const primary = $derived(entry.limits.filter(limit => !secondary(limit)));
  const others = $derived(entry.limits.filter(secondary));
  const firstMeter = $derived(primary.find(limit => limit.state === "read" && limit.percent !== undefined));
  const caption = $derived(compact && firstMeter ? thresholdCaption(entry) : undefined);
  const parallel = $derived(entry.rule && Math.max(entry.rule.maximum, entry.rule.phases) > 1);
  const closeness = $derived(plain ? undefined : closenessWords(entry));
  const falls = $derived(plain ? entry.threshold !== undefined ? fallsBackWords(entry.threshold) : undefined : fallsLine(entry, resumes));
  let switching = $state(false);
  const summary = $derived(entry.billingSummary ?? entry.billingLine);
  const who = $derived(compact && entry.agentId === "codex" && entry.billingSummary !== undefined
    ? identityLine({ identity: entry.identity, plan: `ChatGPT ${entry.plan}` }) : identityLine(entry));
  const notes = $derived([
    ...(entry.failed ? [failedLine(entry.failed, nowDate)] : []),
    ...(entry.handedOver ? [handedOverLine(entry.handedOver, nowDate)] : []),
    ...(entry.phasesHandedOver ?? []).map(one => handedOverLine(one, nowDate)),
  ]);
  const history = $derived(launched ? billing?.lastLaunch : undefined);
  // Antigravity CLI links Google's own page for how the account pays: the plan's, or the Gemini API's for a key.
  const antigravityApi = $derived(entry.agentId === "antigravity" && entry.identity === "Gemini API key");
  const settingsUrl = $derived(entry.agentId === "antigravity" ? antigravityApi ? "https://aistudio.google.com/usage" : entry.usage === "separate" ? undefined : "https://one.google.com/ai"
    : billing?.settingsUrl ?? (entry.agentId === "claude_code" && billing?.reading?.route === "subscription" ? "https://claude.ai/settings/usage" : undefined));
  const settingsName = $derived(entry.agentId === "antigravity" ? antigravityApi ? "Gemini API billing" : "Google AI plan settings" : entry.agentId === "codex" ? "ChatGPT usage settings" : entry.agentId === "cursor" ? "Grok Build usage settings" : billing?.reading?.route === "subscription" ? "Claude usage settings" : `${billing?.title ?? entry.agent} billing settings`);
  const meterLabel = (limit: AccountLimit) => `${limit.label} used${limit.past && entry.threshold !== undefined ? `, past its ${entry.threshold}% threshold` : ""}`;
</script>

{#snippet nearing()}
  {#if closeness || entry.switchAccount}
    <div class="closeness" class:boxed={!!closeness} data-closeness={entry.closeness?.state}>
      {#if closeness}<span class="points">{closeness.headline}</span>{#if closeness.detail}<p>{closeness.detail}</p>{/if}{/if}
      <button type="button" class="button small" aria-expanded={switching} data-switch-account onclick={() => (switching = !switching)}>Use another {ACCOUNT_OF[entry.agentId]} account</button>
      {#if switching}<p>Run this in another terminal. New work uses whichever account is signed in.</p><SwitchAccountCommand agentId={entry.agentId} />{/if}
    </div>
  {/if}
{/snippet}

<div class="acct" class:plain class:compact data-account={entry.id} data-tag={plain ? undefined : entry.tag}>
  <div class="acct-head"><span class="aname-row"><span class="aname">{entry.agent}</span>{#if alwaysApprove}<AlwaysApproveTag explanation={alwaysApprove} />{/if}</span>{#if !plain}<span class="tag" class:on={entry.tag === "in_use"} class:dash={entry.tag === "not_used"}>{tagText(entry)}</span>{:else if role}<span class="tag" class:dash={role === "Not used"} data-role>{role}</span>{/if}</div>
  {#if entry.noAccount}
    <div class="bill" data-no-account={entry.noAccount.reason}><span class="headline"><CodeText text={noAccountLine(entry.noAccount)} /></span>{#if entry.reading}<span class="quiet" role="status">Reading…</span>{/if}</div>
  {:else if oneLine}
    <div class="bill"><span class="headline">{headlineLine(entry, nowDate)}</span><button type="button" class="linkbtn" aria-expanded="false" onclick={() => (opened = true)}>Show usage</button></div>
    {@render nearing()}
  {:else}
    {#if openedFromLine}
      <div class="bill"><span class="headline">{who || entry.agent}</span><button type="button" class="linkbtn" aria-expanded="true" onclick={() => (opened = false)}>Hide usage</button></div>
    {/if}
    <div class="body">
      {#if compact && (who || entry.billingLine || billing)}
        <div class="bill"><span><span class="aemail">{who}</span>{who && summary ? " · " : ""}{summary ?? ""}</span><button type="button" class="linkbtn" aria-expanded={details} onclick={() => (details = !details)}>{details ? "Hide details" : "Details"}</button></div>
      {:else if !openedFromLine && who}<span class="aemail">{who}</span>{/if}
      {#if entry.problem}<p class="note problem" data-problem><CodeText text={entry.problem} /></p>{/if}
      {#if !plain && billing?.unusable}<p class="note" data-unusable><CodeText text={billing.unusable.reason} /></p>{/if}
      {#if !plain && (billing?.checking || billing?.pending)}<p class="quiet" role="status">Checking how {entry.agent} is billed…</p>{/if}
      {#if separate && !approvalOnRunCard}<SeparateCharges {billing} {connected} reading={!!entry.reading} />{/if}
      {#if entry.usage === "separate"}{#if plain}<p class="note" data-no-limits>Charged separately from a subscription, so there is no usage limit to read.</p>{:else}<span class="quiet" data-no-limits>No usage limits: charged separately from a subscription.</span>{/if}{/if}
      {#if entry.limits.length}
        <div class="limits">
          {#each primary as limit (limit.label)}
            {@const reset = limit.state === "read" ? resetWords(limit, nowDate) : ""}
            <div class="limit" class:marked={!!caption && limit === firstMeter} data-limit={limit.label} data-state={limit.state} data-past={limit.past ? "" : undefined}>
              <div class="lhead"><span><span class="llabel">{limit.label}</span>{#if reset}{" "}<span class="lreset">{reset}</span>{/if}</span><span class="lpct" class:near={limit.state === "read" && limit.near} class:quiet={limit.state !== "read"}>{limit.state === "read" ? `${limit.percent}%` : limit.state === "unknown" ? "Unknown" : "Not reported"}</span></div>
              {#if limit.state === "read" && limit.percent !== undefined}
                {#if caption && limit === firstMeter && entry.threshold !== undefined}
                  <span class="caption" class:early={entry.threshold < 50} data-falls style:--mark="{entry.threshold}%">
                    {#if entry.threshold < 50}
                      <strong>{entry.threshold}%</strong> · {typeof entry.falls === "object" ? `Fall back to ${entry.falls.agent}` : entry.falls === "nowhere" ? "Eligible below this mark" : "Fallback threshold"}
                    {:else}
                      {caption} <strong>{entry.threshold}%</strong>
                    {/if}
                  </span>
                {/if}
                <div class="track">
                <span class="meter" role="meter" aria-label={meterLabel(limit)} aria-valuemin="0" aria-valuemax="100" aria-valuenow={limit.percent}><span class="fill" class:near={limit.near} style:width="{Math.min(100, Math.max(0, limit.percent))}%"></span>{#if entry.threshold !== undefined}<span class="tick" class:past={!!limit.past} data-threshold={entry.threshold} style:left="calc({entry.threshold}% - 1px)"></span>{/if}</span>
                </div>
              {/if}
            </div>
          {/each}
        </div>
        {#if others.length}
          <div class="minor"><span>Claude and GPT</span>
            {#each others as limit (limit.label)}
              <span data-limit={limit.label} data-state={limit.state} class:near={limit.near}>{limit.label.split(" · ")[0]} {limit.state === "read" ? `${limit.percent}%` : limit.state === "unknown" ? "Unknown" : "Not reported"}{#if limit.state === "read" && resetWords(limit, nowDate)} · {resetWords(limit, nowDate)}{/if}</span>
            {/each}
          </div>
        {/if}
      {:else if entry.usage === "unknown"}
        <span class="quiet">Usage unknown</span>
      {/if}
      {#if entry.usageProblem}<p class="quiet" data-usage-problem><CodeText text={entry.usageProblem} /></p>{/if}
      {#if falls && (!caption || parallel)}<span class="key" data-falls>{falls}</span>{/if}
      {@render nearing()}
      {#each notes as note (note)}<p class="note">{note}</p>{/each}
      {#if !plain && !compact}<div class="bill"><span>{entry.billingLine ?? ""}</span><button type="button" class="linkbtn" aria-expanded={details} onclick={() => (details = !details)}>{details ? "Hide details" : "Details"}</button></div>{/if}
      {#if details && !plain}
        <div class="facts" data-details>
          {#if compact && entry.billingSummary !== undefined}<span class="v">{entry.billingLine}</span>{/if}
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
            <span class="fact" data-last-launch><span>{connected ? "Billing at the last launch" : "Last known billing at the last launch"}</span><span class="v">{[heading.title, history.agentId === "codex" && history.plan ? codexPlanName(history.plan) : history.plan, history.email, history.orgId ? `organization ${history.orgId}` : undefined, history.accountId ? `account ${history.accountId}` : undefined].filter(Boolean).join(", ")}, read {clockTime(history.observedAt, nowDate, { afterWord: true })}. Settings are checked before the next launch.</span></span>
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
  .llabel { font-size: 13.5px; color: var(--text); min-width: 0; overflow-wrap: anywhere; }
  .lreset { font-size: 12.5px; color: var(--dim); margin-left: 3px; }
  .lpct { font-size: 13.5px; font-weight: 600; white-space: nowrap; color: var(--text); }
  .lpct.near { color: var(--amber); }
  .lpct.quiet { color: var(--dim); font-weight: 600; }
  .meter { position: relative; display: block; height: 6px; border-radius: 999px; background: rgba(237, 232, 221, 0.16); }
  .fill { display: block; height: 100%; border-radius: 999px; background: var(--muted); }
  .fill.near { background: var(--amber); }
  .tick { position: absolute; top: -3px; width: 2px; height: 12px; border-radius: 1px; background: var(--text); }
  .key { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--dim); }
  .compact { gap: 3px; padding: 10px 0; }
  .compact .body { gap: 6px; }
  .compact .bill { margin-bottom: 3px; }
  .compact .bill .linkbtn { min-height: 24px; }
  .compact .limits { container-type: inline-size; gap: 7px; }
  .compact .limit { display: grid; grid-template-columns: 36% 1fr max(42px, 4ch); gap: 10px; align-items: center; }
  .compact .lhead { display: contents; }
  .compact .lpct { text-align: right; grid-column: 3; grid-row: 1; }
  .compact .lpct.quiet { grid-column: 2 / 4; }
  .compact .track { grid-column: 2; grid-row: 1; position: relative; min-width: 0; }
  .compact .marked { row-gap: 0; }
  .compact .marked .lhead > span, .compact .marked .track { grid-row: 2; }
  .compact .marked .lhead > span:first-child { grid-column: 1; }
  .marked .tick { top: -5px; height: 14px; }
  .caption { grid-column: 2; grid-row: 1; text-align: right; margin-right: max(0px, 100% - var(--mark) - 13px); font-size: 12.5px; line-height: 18px; color: var(--muted); }
  .caption.early { text-align: left; margin-right: 0; margin-left: max(0px, var(--mark) - 13px); }
  .caption strong { color: var(--text); font-weight: 600; }
  .minor { display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: 12px; color: var(--dim); }
  .minor span:first-child { font-weight: 500; color: var(--muted); }
  .minor .near { color: var(--amber); }
  @container (max-width: 420px) {
    .compact .limit { grid-template-columns: 1fr auto; gap: 5px; }
    .compact .lpct, .compact .lpct.quiet { grid-column: 2; }
    .compact .track { grid-column: 1 / 3; grid-row: 2; }
    .compact .marked .lhead > span { grid-row: 1; }
    .compact .marked .track { grid-row: 3; }
    .caption { grid-row: 2; grid-column: 1 / 3; margin-block: 4px 8px; }
  }
  .note { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--amber); }
  .bill { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 14px; font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .headline { font-size: 13px; color: var(--dim); overflow-wrap: anywhere; }
  .linkbtn { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .linkbtn:hover { color: var(--text); }
  .facts { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--bg); }
  .fact { display: flex; flex-direction: column; gap: 1px; font-size: 12px; color: var(--dim); overflow-wrap: anywhere; }
  .fact .v { font-size: 12.5px; color: var(--muted); }
  .facts a { font-size: 12.5px; color: var(--muted); text-underline-offset: 3px; }
  .closeness { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
  .closeness.boxed { padding: 12px 14px; border: 1px solid var(--amber-border); border-radius: 12px; }
  .points { font-size: 13.5px; font-weight: 600; color: var(--amber); }
  .closeness p { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.55; }
</style>
