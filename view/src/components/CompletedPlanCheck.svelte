<script lang="ts">
  // The check for new phases on a finished run, once the delivery has merged (Kiln After Delivery
  // AC-BACK-01, AC-BACK-03, AC-BACK-04; mockup state 5): one of two answers, no new phases or the
  // phases added after Kiln finished, with where they came from and Continue. While the delivery
  // waits to merge the page shows no panel; the pull request card carries the one line (AC-WAIT-02).
  // When a branch holds later work, Start from chooses between those branches and, where the base
  // holds unfinished phases, a new branch from it; a branch's offer lists what is closed there and
  // each audit run by hand, says how the work ends, and Continue names the step it goes on to (Kiln
  // Pick Up Work Built by Hand AC-PICKUP-01, AC-PICKUP-06, mockup docs/changes/
  // kiln-pick-up-work-built-by-hand/mockups/kiln-pick-up-work-built-by-hand.html, states 1, 3, 5).
  import BusyStatus from "./BusyStatus.svelte";
  import type { CompletedPlanCheck } from "../../../src/engine/completed-plan-discovery.js";
  import { branchNote, branchOf, choiceWords, continueLine, continueWords, labelOfOffer, lastCheckedLine, noNewPhasesInCardLine, notReadLine, offerHeading, offerRows, offersContinue, originLine, sameChoice, uncommittedLine, worktreeLine } from "../../../src/engine/new-phases-wording.js";
  import { mergeAllowedLine, NEVER_LINE } from "../../../src/engine/authority-statement.js";
  import type { StartPause } from "../../../src/engine/start-from.js";
  import { authorizeContinuation, checkForNewPhases, chooseStartFrom, continueFeature, type PageConfig } from "../lib/api.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { ModelView } from "../../../src/engine/activity-models.js";
  import RowModel from "./RowModel.svelte";
  import { instructionLock } from "../lib/view-context.js";
  // inCard: once every pull request has merged, the answer sits in the pull request card beside Exit Kiln (AC-WAIT-03, mockup state 3).
  // `holds`: an exit hold's reason, which keeps Continue and Retry unavailable (Kiln Home Status and Navigation, "Exit after the current step").
  let { check, config, connected, acceptance, prdDirectory, inCard = false, now, loading = false, holds, paused, mergeAgent = "your agent", autoMerge = false, pushModel, resume, labels = name => name }: { /** Resume Kiln, while an accepted continuation waits for it after a held instruction was released (Kiln Run It Again AC-HOLD-03). */ resume?: { press: () => void; busy: boolean; problem?: string | undefined } | undefined; holds?: string | undefined; paused?: StartPause | undefined; mergeAgent?: string; /** Auto merge when done is on, and carries into the build Continue starts (Kiln After Delivery AC-MERGE-10). */ autoMerge?: boolean; /** What the push Continue makes first would run on now. */ pushModel?: ModelView | undefined; labels?: (repository: string) => string; check?: CompletedPlanCheck; config?: PageConfig; connected: boolean; acceptance?: NonNullable<Snapshot["continuation"]>["acceptance"]; prdDirectory: string; inCard?: boolean; now?: number; loading?: boolean } = $props();
  const lock = instructionLock();
  // loading: the page's own check as it opens (AC-FIND-01), which the screen starts; it reads as checking here until it answers.
  let refreshing = $state(false);
  const pending = $derived(refreshing || loading);
  let continuing = $state(false);
  // Continue and Retry preparation, not the early-merge tick, show the busy spinner.
  let accepting = $state(false);
  let dismissed = $state<string>();
  let error = $state<string>();
  let refreshFailure = $state<string>();
  const earlier = $derived(pending || !!refreshFailure || check?.status === "failed" || check?.status === "checking");
  const result = $derived(earlier ? check?.earlierResult ?? check?.result : check?.result);
  const external = $derived(result?.leaves?.filter(row => row.classification === "externally_verified" || row.classification === "externally_unverified") ?? []);
  // In the Merged card, no new phases is one line with its check time, as mockup state 3 shows it.
  const cardLine = $derived(inCard && !earlier && check?.status === "unchanged" && result ? noNewPhasesInCardLine(result.source.branch, check.attemptedAt, now === undefined ? undefined : new Date(now)) : undefined);
  const notes = $derived(result ? [notReadLine(result), uncommittedLine(result, prdDirectory)].filter((line): line is string => !!line) : []);
  const offers = $derived(offersContinue(result));
  const branch = $derived(result && branchOf(result));
  const startFrom = $derived(result?.startFrom);
  const chosen = $derived(startFrom?.choices.find(choice => sameChoice(choice, startFrom.selected)));
  const chosenBranch = $derived(chosen && "branch" in chosen ? chosen : undefined);
  const base = $derived(result?.proposal?.repositories[0]?.baseBranch ?? (branch ? "the base branch" : result?.source.branch ?? "the base branch"));
  // Whether this run may merge early is its own offer's to say: a new run never takes the finished run's permission.
  const early = $derived((result?.proposal?.authorization?.targets.length ?? 0) > 0);
  const pullRequests = $derived(result?.proposal?.branchView?.repositories.filter(row => row.pullRequest !== undefined) ?? []);
  const severalRepositories = $derived((result?.proposal?.repositories.length ?? 1) > 1);
  const setupText = $derived(branch ? `Setting up ${branch}.` : "Preparing the workspace for the new phases.");
  // A choice is saved and read at once; the answer shows before the next snapshot (AC-PICKUP-06).
  let choosing = $state(false);
  async function choose(event: Event & { currentTarget: HTMLSelectElement }) {
    const choice = startFrom?.choices[event.currentTarget.selectedIndex];
    if (!choice || !config || !connected || pending || choosing || continuing) return;
    choosing = true; refreshing = true; error = undefined;
    try {
      const answer = await chooseStartFrom(config, "branch" in choice ? { branch: choice.branch } : { newFromBase: true });
      if (answer.check) { check = answer.check; refreshFailure = undefined; }
      else error = answer.reason ?? "Could not change where Kiln starts from. Try again.";
    } catch (failure) { error = (failure as Error).message; }
    finally { choosing = false; refreshing = false; }
  }
  // Check for new phases is a person's press (AC-WAIT-01).
  async function refresh() {
    if (!config || !connected || pending) return;
    refreshing = true; error = undefined;
    try {
      const answer = await checkForNewPhases(config, true);
      if (!answer.check || !["unchanged", "available", "blocked", "failed", "awaiting_merge"].includes(answer.check.status)) throw new Error(answer.reason ?? "Could not check the current plan. Try again.");
      // Apply the HTTP observation before releasing pending; SSE may arrive later.
      check = answer.check;
      refreshFailure = undefined;
    } catch (failure) { refreshFailure = (failure as Error).message; }
    finally { refreshing = false; }
  }
  async function grant(target: import("../../../src/state/development-delivery.js").MergeTarget) {
    if (!config || !connected || !result?.proposal || continuing) return;
    continuing = true; error = undefined;
    try { const answer = await authorizeContinuation(config, result.proposal.completedExecutionId, result.proposal.id, result.proposal.authorization?.revision ?? 0, target); if (!answer.ok) error = answer.reason; }
    finally { continuing = false; }
  }
  async function accept(retry = false) {
    if (!config || !connected || continuing) return;
    const proposal = result?.proposal;
    if (!retry && !proposal || retry && !acceptance) return;
    continuing = true; accepting = true; error = undefined;
    try {
      const answer = await continueFeature(config, retry ? acceptance!.completedExecutionId : proposal!.completedExecutionId, retry ? { acceptanceId: acceptance!.id } : { proposalId: proposal!.id });
      // A paused press is told above Continue, on the offer that took its place.
      if (!answer.ok && !answer.paused) error = answer.reason;
    } finally { continuing = false; accepting = false; }
  }
</script>

<section class="plan-check" class:in-card={inCard} class:on-branch={!!branch} aria-label="Current plan check" aria-live="polite">
  {#if cardLine}<p class="answer">{cardLine} <button class="link" type="button" onclick={refresh} disabled={lock.on || !connected || !config || pending}>Check for new phases</button></p>{:else}
  <h2>{check?.status === "checking" || pending ? (connected ? "Checking for new phases" : "Last known: checking for new phases") : refreshFailure || check?.status === "failed" ? "Could not check for new phases" : result && offers ? offerHeading(result) : check?.status === "unchanged" ? "No new phases found" : "Check for new phases"}</h2>{/if}
  {#if refreshFailure}<p role="alert">{refreshFailure}</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if earlier}<p>Showing earlier results. The current phase count is unknown.</p>{/if}
  {#each check?.errors ?? [] as problem}<p class="problem">{problem}</p>{/each}
  {#if acceptance && ["preparing", "blocked"].includes(acceptance.state)}
    <h3>{resume ? "Additional work waits for Resume Kiln" : acceptance.state === "preparing" ? (connected ? "Preparing additional work" : "Last known: preparing additional work") : "Preparation needs attention"}</h3>
    {#if acceptance.reason}<p class="problem">{acceptance.reason}</p>{/if}
    {#each acceptance.repositories as repository}<p>{repository.label}: {repository.ready ? "Workspace ready" : "Waiting for setup"} · {repository.worktreePath}</p>{/each}
    {#if acceptance.state === "blocked"}<button class="button" class:busy={accepting} aria-busy={accepting} disabled={lock.on || !connected || continuing || pending || !!holds} onclick={() => accept(true)}>Retry preparation</button>{#if accepting}<BusyStatus text={setupText} />{/if}{/if}
    {#if resume}
      <p>Kiln starts nothing by itself until you press Resume Kiln, which sets up the workspace for the accepted work and starts its first step.</p>
      <div class="actions"><button class="button solid" type="button" disabled={lock.on || !connected || !config || resume.busy || pending || !!holds} onclick={resume.press}>{resume.busy ? "Resuming…" : "Resume Kiln"}</button></div>
      {#if resume.problem}<p class="problem" role="alert">{resume.problem}</p>{/if}
    {/if}
    <p>The accepted plan is retained. Earlier delivery remains complete while preparation is reconciled.</p>
  {/if}
  {#if result && dismissed === result.proposal?.id}
    <p>Additional work is available when you are ready.</p>
    <button class="button" onclick={() => { dismissed = undefined; }}>Show continuation offer</button>
  {:else if result}
    {#if offers}
      <ul class="added">{#each offerRows(result) as row}<li><span class="name">{row.name}</span> · <span class="planned">{row.says}</span></li>{/each}</ul>
      {#if originLine(result)}<p>{originLine(result)}</p>{/if}
      {#if result.origin?.kind === "unpushed" && pushModel}<div data-push-model><strong>The push session</strong><RowModel model={pushModel} underway={true} {connected} label="Push model" /></div>{/if}
    {/if}
    {#if startFrom}
      <div class="start-from">
        <label for="continue-from">Start from</label>
        <select id="continue-from" class="mono" class:changed={paused?.changed.includes("branch")} disabled={lock.on || !connected || !config || pending || continuing || acceptance?.state === "preparing"} onchange={choose}>
          {#each startFrom.choices as choice}<option selected={sameChoice(choice, startFrom.selected)}>{choiceWords(choice, base)}</option>{/each}
        </select>
        {#if chosenBranch && worktreeLine(chosenBranch)}<span class="hint" class:changed={paused?.changed.includes("worktree")}>{worktreeLine(chosenBranch)}</span>{/if}
      </div>
    {/if}
    {#if branch && result.proposal && offers}
      <p class="box">{branchNote(result.proposal, branch, chosenBranch?.aheadOfOrigin ?? 0, early)}</p>
      <div class="lets">
        <strong>Starting lets Kiln</strong>
        <ul>
          <li><span class="yes" aria-hidden="true">✓</span> {severalRepositories ? "In each repository, commit" : "Commit"} and push to <span class="mono">{branch}</span></li>
          {#if early}<li><span class="yes" aria-hidden="true">✓</span> Early merges may happen on approved repository branches; remaining work stays open for review</li>{/if}
          {#each pullRequests as row}<li><span class="yes" aria-hidden="true">✓</span> {#if severalRepositories}In <span class="mono">{labels(row.name)}</span>, use{:else}Use{/if} its open pull request{#if !severalRepositories}{" "}into <span class="mono">{base}</span>{/if}, #{row.pullRequest}, once the audits are done</li>{/each}
          {#if severalRepositories}<li><span class="yes" aria-hidden="true">✓</span> In each repository it changes{pullRequests.length ? " without one" : ""}, open one pull request into its base branch once the audits are done</li>
          {:else if !pullRequests.length}<li><span class="yes" aria-hidden="true">✓</span> Open its pull request into <span class="mono">{base}</span> once the audits are done</li>{/if}
          <li><span class="yes" aria-hidden="true">✓</span> {mergeAllowedLine(mergeAgent, autoMerge)}</li>
          <li><span class="no" aria-hidden="true">✕</span> {early ? "Early merges only into approved repository branches; no unrelated or destructive actions" : NEVER_LINE}</li>
        </ul>
        <span class="hint">Kiln adds to {branch} and never rewrites it.</span>
      </div>
    {/if}
    {#if result.proposal && offers}
      {#if !branch}<h3>{earlier ? "Earlier readiness" : "Readiness"}: {result.proposal.readiness === "ready" ? "Ready" : "Not ready"}</h3>
      {#if result.proposal.firstEligiblePhase}<p>First phase to run: Phase {result.proposal.firstEligiblePhase}{#if result.proposal.readiness !== "ready"} — after the blockers below are resolved{/if}.</p>{/if}{/if}
      {#each result.proposal.preparation as preparation}
        <p>Phase {preparation.phaseId} preparation: integrate Phase {preparation.prerequisites.join(", ")} in {preparation.label ?? preparation.repository} from {preparation.sourceRef} at {preparation.sourceRevision} into {preparation.destination === "assigned_feature" ? "the fresh phase branch" : preparation.destination}.</p>
        <p>{preparation.authorization === "phase_preparation" ? "Continue authorizes this preparation." : "Requires the existing early-merge target authorization for the fresh run."} Verify before implementation: {preparation.checks.map(check => check.command).join("; ")}.</p>
      {/each}
      {#each result.proposal.prerequisites.filter(row => row.status === "preparation_available") as prerequisite}<p>Phase {prerequisite.phaseId}: awaiting planned preparation; not yet integrated.</p>{/each}
      {#if result.proposal.authorization?.superseded}<p>{result.followsPush ? `Pushing the plan moved ${result.source.branch}, so the earlier permission for early merges no longer applies. Authorize early merges again to continue.` : "Earlier target approval was superseded because the plan or its prerequisites changed."}</p>{/if}
      {#each result.proposal.authorization?.targets ?? [] as row}
        <p>Early merges to {row.target.repository} / {row.target.baseBranch} may run its existing CI/CD before the PRD finishes.</p>
        {#if row.granted}<p>Authorized for this run: {row.target.repository} / {row.target.baseBranch}</p>
        {:else}<label><input type="checkbox" checked={false} disabled={lock.on || !connected || !config || continuing || pending || !!holds || earlier || !result.proposal.grantEligible} onchange={event => { event.currentTarget.checked = false; void grant(row.target); }} /> Authorize early merges to {row.target.repository} / {row.target.baseBranch}</label>{/if}
      {/each}
      {#each result.problems as problem}<p class={branch ? "box stops" : "problem"}>{problem}</p>{/each}
      {#if paused && !earlier}
        <div class="box stops" role="alert"><strong>{paused.headline}</strong><br />{paused.detail}<br /><span class="hint">{paused.caution}</span></div>
      {/if}
      <div class="actions">
        <button class="button" class:solid={!!branch} type="button" disabled={lock.on || !connected || !config || continuing || pending || !!holds || earlier || result.proposal.readiness !== "ready" || acceptance?.state === "preparing"} class:busy={accepting} aria-busy={accepting} onclick={() => accept()}>{continueWords(labelOfOffer(result))}</button>
        <button class="button" type="button" disabled={!connected || continuing || pending || acceptance?.state === "preparing"} onclick={() => { dismissed = result.proposal!.id; }}>Not now</button>
      </div>
      {#if !branch}<p>{continueLine(result.added.length, result.source.branch)}</p>{/if}
      {#if accepting && !acceptance}<BusyStatus text={setupText} />{/if}
      {#if result.proposal.prerequisites.some(row => row.status === "preparation_available")}<p>Prerequisite preparation has not been performed and independently verified. Dependent implementation cannot start.</p>{/if}
    {/if}
    {#if external.length}
      <h3>Closed outside Kiln</h3>
      <ul>{#each external as phase}<li>
        <strong>Phase {phase.id} · {phase.title}</strong>
        <p>{phase.classification === "externally_verified" ? "Completion and integration verified" : "Not verified"}.</p>
        {#each phase.repositories as repository}<p class="source">{repository.label ?? repository.repository}: {repository.revision} · {repository.integration === "integrated_verified" ? "Verified in" : "Not verified in"} {repository.baseBranch} at {repository.baseRevision}</p>{/each}
      </li>{/each}</ul>
    {/if}
    {#each notes as note}<p class="note">{note}</p>{/each}
  {/if}
  {#if !cardLine}
    <button class="button" type="button" onclick={refresh} disabled={lock.on || !connected || !config || pending || check?.status === "checking"}>{pending || check?.status === "checking" ? "Checking…" : "Check for new phases"}</button>
    {#if check?.lastSuccessfulAt}<p class="source">{lastCheckedLine(check.lastSuccessfulAt)}</p>{/if}
  {/if}
</section>

<style>
  .plan-check { border: 1px solid var(--amber); border-radius: 16px; padding: 24px; margin: 24px 0; overflow-wrap: anywhere; }
  .plan-check.on-branch { border-color: var(--line); background: var(--panel); }
  .on-branch h2 { margin: 0 0 16px; }
  .on-branch .name { color: var(--text); }
  .on-branch .actions { display: flex; flex-wrap: wrap; gap: 10px; margin: 16px 0 14px; }
  h2 { font-family: var(--serif); font-weight: 400; font-size: 34px; }
  .plan-check.in-card { border: 0; border-top: 1px solid var(--line); border-radius: 0; padding: 16px 0 0; margin: 0; }
  .in-card h2 { font-size: 24px; margin: 0 0 8px; }
  .answer { margin: 0; font-size: 13.5px; }
  .link { background: none; border: 0; padding: 0 0 0 8px; font: inherit; font-weight: 600; color: var(--green); text-decoration: underline; cursor: pointer; }
  .link:disabled { color: var(--dim); cursor: default; }
  p, li { color: var(--muted); line-height: 1.6; }
  .source { font-size: 12px; }
  .problem { border-left: 3px solid var(--amber); padding-left: 12px; color: var(--text); }
  .note { border-left: 2px dashed var(--line); padding-left: 12px; }
  .added { list-style: none; padding: 0; }
  .planned { color: var(--dim); }
  .start-from { display: flex; flex-direction: column; gap: 6px; margin: 14px 0; }
  .start-from label { font-size: 12px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--dim); }
  select { width: 100%; box-sizing: border-box; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--line-stronger); background: var(--field); color: var(--text); font-family: var(--mono); font-size: 14px; }
  select.changed { border-color: var(--amber); }
  .hint { font-size: 13px; color: var(--dim); }
  .hint.changed { color: var(--amber); }
  .box { margin: 14px 0; padding: 12px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--bg); font-size: 13.5px; line-height: 1.6; color: var(--muted); }
  .stops { border-color: rgba(226, 105, 79, 0.5); }
  .lets ul { list-style: none; margin: 8px 0; padding: 0; font-size: 14px; }
  .yes { color: var(--green); }
  .no { color: var(--dim); }
</style>
