<script lang="ts">
  // What stands under the merge's card once the run is over (Kiln Follow Your Run UI AC-KEEP-01): what
  // is left for the person, first when it lists a critical finding, each pull request, the offer of new
  // phases, the repositories merged already, the early merges, the closing audits, the local base
  // branches, the delivery history and the earlier deliveries.
  import { untrack } from "svelte";
  import { awaitingMergeText } from "../../../src/engine/awaiting-merge.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { offersContinue } from "../../../src/engine/new-phases-wording.js";
  import { pullRequestsWait, pullsInOrder } from "../../../src/engine/run-state.js";
  import type { DeliveryEvent } from "../../../src/state/records.js";
  import type { PageConfig } from "../lib/api.js";
  import { deliveryGroups, deliveryTime } from "../lib/delivery-history.js";
  import type { NewPhasesCheck } from "../lib/new-phases-check.svelte.js";
  import { repositoryLabel } from "../lib/progress.js";
  import ClosingAudits from "./ClosingAudits.svelte";
  import CompletedPlanCheck from "./CompletedPlanCheck.svelte";
  import DevelopmentDelivery from "./DevelopmentDelivery.svelte";
  import ExecutionHistory from "./ExecutionHistory.svelte";
  import ForYou from "./ForYou.svelte";
  import Icon from "./Icon.svelte";
  import PullRequestPanel from "./PullRequestPanel.svelte";
  import TerminalCommand from "./TerminalCommand.svelte";

  // `newPhases`: the page's check for new phases, which the merge's card shares.
  let { snapshot, connected, now, config, newPhases }: { snapshot: Snapshot; connected: boolean; now: number; config: PageConfig; newPhases: NewPhasesCheck } = $props();
  const pulls = $derived(pullsInOrder(snapshot));
  const mergedBranches = $derived(snapshot.mergedBranches ?? []);
  // A critical finding moves For you directly below the merge's card.
  const criticalFirst = $derived(!!snapshot.delivered?.forYou.items.some(item => item.kind === "critical_next_step" || item.kind === "critical"));
  const histories = $derived(snapshot.deliveryHistory?.repositories.map(history => ({ ...history, ...deliveryGroups(history.events) })) ?? []);
  let expanded = $state<Record<string, boolean>>({});
  const labelOf = (repository: string) => repositoryLabel(snapshot, repository);

  const after = $derived(snapshot.afterDelivery);
  const complete = $derived(snapshot.feature.state === "complete");
  const mergeOpen = $derived(!!after?.merge && after.merge.state !== "done");
  const allMerged = $derived(pulls.length > 0 && !mergeOpen && !pullRequestsWait(snapshot));
  // While the delivery waits to merge (Kiln After Delivery AC-WAIT-02) there is no check to show, only one line on when there will be.
  const check = $derived(newPhases.latest);
  const awaiting = $derived(check?.status === "awaiting_merge" && !mergeOpen ? check.awaitingMerge : undefined);
  const acceptance = $derived(snapshot.continuation?.acceptance);
  const planPush = $derived(after?.planPush && after.planPush.state !== "done" ? after.planPush : undefined);
  const panelShown = $derived(complete && !planPush && (!!acceptance || !!check && check.status !== "awaiting_merge" && !after?.waiting && !(check.status === "checking" && !after && pulls.length > 0)));
  // Once everything is merged, no new phases is one quiet line (AC-WAIT-03).
  const quiet = $derived(allMerged && !acceptance && !offersContinue(check?.result ?? check?.earlierResult));
  // The page's one request when it loads, which reads GitHub first; an event-stream reconnect makes none.
  let asked = false;
  $effect(() => { if (complete && !asked) { asked = true; untrack(() => void newPhases.now(false)); } });
</script>

{#snippet historyRow(event: DeliveryEvent)}
  {@const time = deliveryTime(event.occurredAt, now)}
  <li>
    <div class="what">
      <a class="pr-title" href={event.url} target="_blank" rel="noopener noreferrer">{event.kind === "pull_request" ? `PR #${event.number}: ` : ""}{event.title}</a>
      <span class="pr-line">{event.kind === "pull_request" ? `Into ${event.target}` : `In ${event.target} history`} · {event.workCommits.length} recorded {event.workCommits.length === 1 ? "commit" : "commits"}{event.broader ? " · Also contains other commits" : ""}</span>
      {#if time}<time datetime={event.occurredAt} class="event-time">{event.kind === "pull_request" ? "Merged " : "Commit time: "}{time.relative}<span class="exact-time"> · {time.exact}</span></time>{:else}<span class="event-time">Date unavailable</span>{/if}
    </div>
  </li>
{/snippet}

<div class="delivered">
  {#if criticalFirst}<ForYou {snapshot} />{/if}
  {#each pulls as { pull, reading } (`${pull.repository}#${pull.number}`)}<PullRequestPanel {snapshot} {pull} openedAt={reading?.github?.openedAt} {now} />{/each}
  {#if planPush?.state === "accepting"}
    <section class="card" id="new-phases" aria-label="Checking for new phases"><h2>Checking for new phases</h2><p class="note">The plan is pushed. Kiln is checking for new phases again, and starts the build when the same phases are still ready.</p></section>
  {:else if panelShown}
    <div id="new-phases" class:quiet><CompletedPlanCheck inCard={quiet} {now} holds={snapshot.exit?.holds} loading={newPhases.checking} {acceptance} waits={!!snapshot.restart && acceptance?.state === "preparing"} paused={snapshot.continuation?.paused} pushModel={after?.planPushModel} labels={labelOf} {check} {config} {connected} prdDirectory={snapshot.feature.prdFolder.replace(/\/$/, "")} /></div>
  {:else if awaiting && complete}<p class="note under" data-awaiting-merge>{awaitingMergeText(awaiting)}</p>{/if}
  {#if mergedBranches.length && pulls.length}
    <section class="pr" aria-label="Already merged repositories">
      <h2>Some work is already merged</h2>
      <ul class="prs">
        {#each mergedBranches as branch (branch.repository)}
          <li>
            <div class="repo"><span class="mono repo-name">{labelOf(branch.repository)}</span></div>
            <div class="what"><span class="pr-title">Already merged into {branch.base}</span><span class="mono pr-branches">{branch.head}</span></div>
          </li>
        {/each}
      </ul>
      <p class="note">Kiln confirmed that the feature commits are already in their intended base branches. No additional pull request is needed for these repositories.</p>
    </section>
  {/if}
  <DevelopmentDelivery {snapshot} {connected} {config} part="record" />
  <ClosingAudits {snapshot} />
  {#if allMerged && after?.baseBranches?.length}
    <section class="card base" aria-labelledby="base-h" data-base-branches><h2 id="base-h">Your local base {after.baseBranches.length > 1 ? "branches" : "branch"}</h2>
      {#each after.baseBranches as said (said.repository)}<p class="note base-branch">{said.line}{#if said.command}{" "}To bring it up to date:{/if}</p>{#if said.command}<TerminalCommand command={said.command} />{/if}{/each}</section>
  {/if}
  {#if !criticalFirst}<ForYou {snapshot} />{/if}
  {#if mergedBranches.length || snapshot.deliveryHistory || snapshot.deliveryHistoryPending || snapshot.deliveryHistoryError}
  <section class="pr" id="delivery-history" aria-label="PRD delivery history">
    <h2>Delivery history</h2>
    <p class="note">Verified PRs, with merge links where no PR represents the work. Some releases also include other work.</p>
    {#if snapshot.deliveryHistoryPending}<p class="note">Reading delivery history…</p>{/if}
    {#if snapshot.deliveryHistoryError}<p class="history-gap">{snapshot.deliveryHistoryError}</p>{/if}
    {#if snapshot.deliveryHistory}
      {#each histories as history (history.repository)}
        <div class="history-repo">
          <div class="history-heading"><h3 class="mono repo-name">{labelOf(history.repository)}</h3><span class="sub">{history.primary.length} {history.primary.length === 1 ? "delivery" : "deliveries"} · Newest first</span></div>
          <ul class="prs primary-deliveries" id={`deliveries-${history.repository}`}>
            {#each history.primary.slice(0, expanded[history.repository] ? undefined : 3) as event (`${event.kind}:${event.number ?? event.commit}`)}
              {@render historyRow(event)}
            {/each}
          </ul>
          {#if history.primary.length > 3}
            <button class="history-toggle" type="button" aria-expanded={expanded[history.repository] === true} aria-controls={`deliveries-${history.repository}`} onclick={() => expanded[history.repository] = !expanded[history.repository]}>{expanded[history.repository] ? "Show fewer deliveries" : `Show all ${history.primary.length} deliveries`}</button>
          {/if}
          {#if history.other.length}
            <details class="other-merges">
              <summary><span class="merge-chevron"><Icon name="chevron" size={12} /></span>Other verified merges ({history.other.length})</summary>
              <p class="note">These merges carried work already represented by the PRs in this history.</p>
              <ul class="prs">{#each history.other as event (event.commit)}{@render historyRow(event)}{/each}</ul>
            </details>
          {/if}
          {#if history.events.length === 0}<p class="note">No delivery PR or merge could be reliably attributed from the available history.</p>{/if}
          {#if history.unattributedCommitCount}<p class="history-gap">{history.unattributedCommitCount} recorded {history.unattributedCommitCount === 1 ? "commit has" : "commits have"} no verified PR or merge link.</p>{/if}
          {#each history.problems as problem}<p class="history-gap">{problem}</p>{/each}
        </div>
      {/each}
    {:else if !snapshot.deliveryHistoryPending && !snapshot.deliveryHistoryError}
      <p class="note">Delivery history is not available yet.</p>
    {/if}
  </section>
  {/if}
  <!-- What this PRD delivered before the run on this page stands after what it delivered itself. -->
  {#key acceptance?.newExecutionId}<ExecutionHistory {snapshot} {config} {connected} />{/key}
</div>

<style>
  .delivered { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
  .history-repo .pr-title { overflow-wrap: anywhere; }
  .history-repo h3 { margin: 0; }
  .history-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; margin-bottom: 8px; min-width: 0; overflow-wrap: anywhere; }
  .event-time { font-size: 12.5px; color: var(--dim); }
  .exact-time { white-space: normal; }
  .history-toggle { background: transparent; border: 1px solid var(--line); border-radius: 20px; padding: 8px 14px; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; margin-top: 8px; }
  .other-merges { margin-top: 16px; }
  .other-merges summary { display: flex; align-items: center; gap: 7px; color: var(--muted); padding: 4px 0; }
  .merge-chevron { display: inline-flex; }
  .other-merges[open] .merge-chevron { transform: rotate(90deg); }
  .other-merges[open] { display: flex; flex-direction: column; gap: 12px; }
  .history-gap { font-size: 13.5px; color: var(--amber); margin: 6px 0; }
  details { font-size: 13px; color: var(--dim); }
  summary { cursor: pointer; }
  .pr { background: var(--panel); border: 1px solid rgba(156, 196, 154, 0.45); border-radius: 18px; padding: clamp(22px, 3.4vw, 36px); display: flex; flex-direction: column; gap: 18px; }
  .pr h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(30px, 3.6vw, 40px); line-height: 1.1; color: var(--text); }
  .note { font-size: 13.5px; color: var(--dim); }
  p.note { margin: 0; }
  .prs { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  .prs li { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 20px; padding: 14px 0; border-bottom: 1px solid var(--line); }
  .prs li:last-child { border-bottom: 0; }
  .repo { flex: 0 0 190px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .repo-name { font-size: 14px; color: var(--text); overflow-wrap: anywhere; }
  .what { flex: 1 1 min(340px, 100%); min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .pr-title { font-size: 15.5px; font-weight: 500; color: var(--text); }
  .pr-branches { font-size: 12.5px; }
  .sub { font-size: 13px; color: var(--dim); }
  .under { padding: 0 4px; }
  .quiet { padding: 0 4px; }
</style>
