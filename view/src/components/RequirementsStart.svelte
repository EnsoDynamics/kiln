<script lang="ts">
  // The start page of a run whose requirements Kiln writes (Kiln Follow Your Run UI AC-START-01,
  // AC-START-02): before Start, with where the PRD stands and how it will run (Kiln Requirements
  // Stages AC-BEGIN-04, AC-BEGIN-08); the early review (AC-EARLY-02, AC-EARLY-03); and the final
  // review with Start the build (AC-FINAL-02, AC-FINAL-04, AC-FINAL-06), also while a review's
  // feedback is worked in or its pages are refreshed. It fills the shared page's tabs, its Review tab
  // and its start card.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AccountsCard from "./AccountsCard.svelte";
  import BusyStatus from "./BusyStatus.svelte";
  import CopyButton from "./CopyButton.svelte";
  import RequirementsFeedback from "./RequirementsFeedback.svelte";
  import RunCards from "./RunCards.svelte";
  import SettingsTab from "./SettingsTab.svelte";
  import UnreadableSettings from "./UnreadableSettings.svelte";
  import AfterFinalFeedbackBar from "./AfterFinalFeedbackBar.svelte";
  import ExecutionHistory from "./ExecutionHistory.svelte";
  import ModelsTab from "./ModelsTab.svelte";
  import PrdPage from "./PrdPage.svelte";
  import { inUseAgent } from "../lib/agents.js";
  import { continueReview, refreshMetadata, resumeNow, start, startBuild, type CommandAnswer, type PageConfig } from "../lib/api.js";
  import { agentsHoldStart, plural } from "../lib/documents-found.js";
  import { clockTime } from "../lib/time.js";

  let { snapshot, config, connected, now = Date.now(), lastSeenAt }: { snapshot: Snapshot; config: PageConfig; connected: boolean; now?: number; lastSeenAt?: number | undefined } = $props();
  const requirements = $derived(snapshot.requirements!);
  const review = $derived(requirements.review);
  const settings = $derived(snapshot.settings);
  /** A setting on its way: Start waits, so the run never begins on another than the page shows. */
  let savingSettings = $state(false);
  const origin = $derived(requirements.origin);
  const final = $derived(review?.kind === "final");
  const nowDate = $derived(new Date(now));
  const time = (iso: string) => clockTime(iso, nowDate, { afterWord: true });
  const fileName = (path: string) => path.split("/").at(-1) ?? path;
  const noPhasePlan = $derived(requirements.build?.noPhasePlan === true);
  const assumptions = $derived(review?.openAssumptions ?? 0);
  const overview = $derived(review?.overviewFile);
  let confirmed = $state(false);
  let reason = $state("");
  // Which button the reason answers, so a refused Start the build says why beside that button.
  let lastPress = $state<"start" | "build" | "continue" | undefined>(undefined);
  let busy = $state(false);
  let pressing = $state<"start" | "build" | "continue" | undefined>(undefined);

  // What holds Start, in the words Documents found uses for the same holds.
  const hold = $derived(!connected ? "Not connected to Kiln."
    : agentsHoldStart(snapshot) ?? settings.startBlockedBy
    // A taken branch name is explained beside its field, with its button; Start points there (AC-BEGIN-06).
    ?? (settings.fieldErrors.featureBranch && settings.branchSuggestion ? "The feature branch name is taken. Choose a free one in Settings." : Object.values(settings.fieldErrors)[0])
    ?? (settings.baseCheck === "ok" ? undefined : `Checking ${settings.baseBranch || "the base branch"} on origin…`));
  const buildHold = $derived(!connected ? "Not connected to Kiln."
    : noPhasePlan ? "The requirements finished without a phase plan. Kiln builds only from phase documents."
    : requirements.build?.checksFailed?.[0]
    ?? requirements.build?.routeHold
    ?? (requirements.build?.refinementConfirmation === "needed" && !confirmed ? "Confirm refinement to start." : undefined));

  // Feedback on a review being worked in, or its pages refreshed: the page stays the review's.
  const working = $derived(!review && requirements.atReview !== undefined);
  const workingWords = $derived.by(() => {
    const underway = snapshot.feature.state === "implementing";
    return requirements.feedback.some(one => one.state !== "applied") ? underway ? "Kiln is working your feedback in" : "Your feedback isn't in yet" : underway ? "Kiln is bringing the review up to date" : "The review isn't up to date yet";
  });
  const lead = $derived.by(() => {
    const first = requirements.standsAt ? `${requirements.standsAt}. Kiln continues from there.` : "No PRD yet.";
    const plan = requirements.plan.status;
    return plan === "reading" ? `${first} Kiln is still reading the plan, and you can start now.` : plan === "failed" ? `${first} Kiln couldn't read the plan, and you can still start.` : first;
  });

  // Check again beside Start the build, when the hold waits on an account reading that failed: every account is read again, as the Accounts card's Refresh does (AC-ROUTE-05).
  let checking = $state(false);
  let recheckFailed = $state("");
  async function checkAgain() {
    if (checking) return;
    checking = true;
    try { const answer = await refreshMetadata(config); recheckFailed = answer.ok ? "" : answer.reason; }
    finally { checking = false; }
  }

  async function act(action: () => Promise<CommandAnswer>, press?: "start" | "build" | "continue") {
    if (busy) return;
    busy = true;
    pressing = press;
    lastPress = press;
    try { const result = await action(); reason = result.ok ? "" : result.reason; }
    finally { busy = false; pressing = undefined; }
  }
</script>

{#snippet ownSession(text: string)}
  <div class="own" data-own-session>
    <span class="own-title">{noPhasePlan ? "Write the phase plan" : "Rather talk it through?"}</span>
    <span class="what">{text}</span>
    <!-- With no command its billing allows, the page says why instead of offering one (AC-SPEND-04). -->
    {#if !review!.resumeCommand && review!.terminalSpendingReason}<p class="what" data-terminal-reason>{review!.terminalSpendingReason}</p>{/if}
    <div class="command">{#if review!.resumeCommand || review!.freshSessionCommand}<span class="mono">{review!.resumeCommand ?? review!.freshSessionCommand}</span><CopyButton text={review!.resumeCommand ?? review!.freshSessionCommand} label="Copy" compact />{/if}<button type="button" class="button small" data-resume disabled={!connected || busy || review!.resumeAvailable === false} onclick={() => act(() => resumeNow(config))}>Recheck the documents</button></div>
  </div>
{/snippet}

{#snippet opensTab()}<svg class="opens-tab" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h4v4"></path><path d="M13 3 7 9"></path><path d="M11 9.5V13H3V5h3.5"></path></svg>{/snippet}

{#snippet reviewCard()}
  <section class="review" aria-labelledby="review-h" data-review={review!.kind}>
    {#if final}
      <div class="review-words final-words">
        <span class="eyebrow">{noPhasePlan ? "At the end of the requirements" : "After the design and the phase plan"} · {review!.refreshedAt ? `refreshed at ${time(review!.refreshedAt)} with your feedback` : `ready since ${time(review!.readySince)}`}</span>
        <h2 id="review-h">{review!.refreshedAt ? "Your final review, with your feedback in" : "Your final review is ready"}</h2>
        <p>{overview ? "Two pages, both made from the requirements as they now stand." : "The page from the early review, refreshed, as the requirements now stand."}</p>
      </div>
      <!-- The review for what is being built, the overview for how, side by side as equals (AC-FINAL-02). -->
      <div class="pages">
        <div class="page" data-page="review">
          <span class="eyebrow">What will be built</span>
          <h3>Stakeholder review</h3>
          <span class="what">The requirements in plain language, with every assumption still open. Only what is still open since the early review.</span>
          <div class="fact"><b>{assumptions}</b><span>{assumptions === 1 ? "assumption" : "assumptions"} not yet confirmed{assumptions ? ". The build can go ahead on them." : ""}</span></div>
          <div class="page-open"><a class="button solid large" href={config.base + "/stakeholder-review"} target="_blank" rel="noopener" data-open-review>Open the stakeholder review{@render opensTab()}</a><span class="mono file">{fileName(review!.file)}</span></div>
        </div>
        {#if overview}
          <div class="page" data-page="overview">
            <span class="eyebrow">How it will be built</span>
            <h3>Technical design overview</h3>
            <span class="what">The technical design on one page: how the new work runs, where its data lives, its interfaces and the choices that are costly to change later.</span>
            <div class="page-open"><a class="button solid large" href={config.base + "/technical-design-overview"} target="_blank" rel="noopener" data-open-overview>Open the technical design overview{@render opensTab()}</a><span class="mono file">{fileName(overview)}</span></div>
          </div>
        {/if}
      </div>
    {:else}
      <div class="review-top">
        <div class="review-words">
          <span class="eyebrow">Before the technical design · {review!.refreshedAt ? `refreshed at ${time(review!.refreshedAt)} with your feedback` : `ready since ${time(review!.readySince)}`}</span>
          <h2 id="review-h">The early stakeholder review{review!.refreshedAt ? ", with your feedback in" : " is ready"}</h2>
          <p>{review!.refreshedAt ? "The same page, refreshed from the PRD as your feedback left it. You get it again at the end, refreshed, as the last stop before the build."
            : "One page in plain language, made from the refined PRD alone. No design rests on it yet, so this is the cheapest moment to change what is being built. You get it again at the end, refreshed, as the last stop before the build."}</p>
        </div>
        <div class="open"><a class="button solid large" href={config.base + "/stakeholder-review"} target="_blank" rel="noopener" data-open-review>Open the stakeholder review{@render opensTab()}</a><span class="mono file">{fileName(review!.file)}</span></div>
      </div>
    {/if}
    <div class="choices">
      <RequirementsFeedback {snapshot} {connected} refinementConfirmed={confirmed} />
      <div class="choice">
        {#if !final}
          <div class="lead"><h3>Nothing to change</h3><span class="what">Or no time to read it now. Kiln carries on, and the review comes back at the end as the final review, showing only what is still open.</span></div>
          {@render ownSession("Open a session of your own on these documents. When you're done, commit your changes, exit it and press Recheck the documents. If your session changed the requirements, Kiln refreshes the review, then carries on to the technical design.")}
        {:else if noPhasePlan}
          {@render ownSession("The requirements finished without a phase plan, and Kiln builds only from phase documents. Open a session of your own on these documents and write the phase plan there. One phase document is enough for work that fits one session. When you're done, commit the phase plan, exit the session and press Recheck the documents. Kiln then shows this screen again with the phase plan, ready to start the build.")}
        {:else}
          <div class="lead"><h3>Nothing to change</h3><span class="what">The build runs the phases on the Plan tab, each on the model shown there.{assumptions ? ` It goes ahead on the ${plural(assumptions, "open assumption", "open assumptions")} unless you answer ${assumptions === 1 ? "it" : "them"}.` : ""}</span></div>
          {@render ownSession(`Open a session of your own on these documents. When you're done, commit your changes, exit it and press Recheck the documents. If your session changed the requirements, Kiln brings ${overview ? "both pages" : "the review"} up to date, then shows this screen again.`)}
        {/if}
      </div>
    </div>
    {#if reason && lastPress === undefined}<p class="problem" role="alert">{reason}</p>{/if}
  </section>
{/snippet}

{#snippet reviewTab()}
  {#if review}{@render reviewCard()}
  {:else}<RunCards {snapshot} {config} {connected} {now} />{/if}
{/snippet}

{#snippet modelsTab()}<ModelsTab {snapshot} {connected} />{/snippet}

{#snippet settingsTab()}<SettingsTab {snapshot} {connected} bind:saving={savingSettings} />{/snippet}

{#snippet startCard()}
  <section class="panel go-card" aria-labelledby="go-h">
    {#if working}
      <h2 id="go-h">{workingWords}</h2>
      {#if requirements.afterFinalFeedback}<AfterFinalFeedbackBar after={requirements.afterFinalFeedback} hasOverview={requirements.afterFinalFeedbackHasOverview} needsConfirmation={requirements.afterFinalFeedbackNeedsConfirmation} {connected} />
      {:else if requirements.atReview === "early"}<button type="button" class="start" data-action="continue" disabled>Continue to the technical design</button>{/if}
    {:else if final}
      <h2 id="go-h">Happy with it?</h2>
      {#if requirements.build?.refinementConfirmation === "needed"}
        <label class="refined"><input type="checkbox" bind:checked={confirmed} disabled={!connected || busy} /><span>I confirm the documents have been through requirements refinement.</span></label>
      {:else}<p class="what">Kiln ran the refinements, so it doesn't ask you to confirm the PRD has been refined.</p>{/if}
      <div class="go">
        <button type="button" class="start" class:ready={!buildHold} class:busy={pressing === "build"} aria-busy={pressing === "build"} data-action="start-build" disabled={!!buildHold || busy || savingSettings} onclick={() => act(() => startBuild(config, confirmed), "build")}>Start the build</button>
        {#if pressing === "build"}<BusyStatus text={`Starting the build and launching ${inUseAgent(snapshot)?.agent ?? "Claude Code"}.`} />{/if}
        {#if (reason && lastPress === "build") || requirements.build?.startRefusal}<div class="cant-start" role="alert" data-build-refusal><strong>Kiln didn't start the build</strong><span>{reason && lastPress === "build" ? reason : requirements.build!.startRefusal}</span></div>{/if}
        {#if buildHold && connected && (noPhasePlan || requirements.build?.checksFailed?.length)}<div class="cant-start" role="status"><strong>Can't start the build</strong>{#if noPhasePlan}<span>{buildHold}</span>{:else}{#each requirements.build?.checksFailed ?? [] as failure}<span>{failure}</span>{/each}{/if}</div>
        {:else if buildHold && requirements.build?.routeRecheck}<span class="caption recheck" data-build-recheck>{buildHold}<button type="button" class="linkbtn" data-action="check-account-again" disabled={!connected || busy || checking} onclick={checkAgain}>{checking ? "Checking…" : "Check again"}</button>{#if recheckFailed}<span role="alert">{recheckFailed}</span>{/if}</span>
        {:else if buildHold}<span class="caption">{buildHold}</span>
        {:else}<span class="caption">Starting the build is how you say the review is done. From here on, Kiln comes back to you only if a phase needs you.</span>{/if}
      </div>
    {:else if review}
      <h2 id="go-h">Happy with it?</h2>
      <div class="go">
        <button type="button" class="start ready" class:busy={pressing === "continue"} aria-busy={pressing === "continue"} data-action="continue" disabled={!connected || busy} onclick={() => act(() => continueReview(config), "continue")}>Continue to the technical design</button>
        {#if reason && lastPress === "continue"}<div class="cant-start" role="alert"><strong>Kiln didn't carry on</strong><span>{reason}</span></div>{/if}
        <span class="caption">The review comes back at the end as the final review, showing only what is still open.</span>
      </div>
    {:else}
      <h2 id="go-h">Ready to start?</h2>
      <p class="what">{lead}</p>
      {#if snapshot.settingsRows.unreadable}<UnreadableSettings unreadable={snapshot.settingsRows.unreadable} />{/if}
      <div class="go">
        <button type="button" class="start" class:ready={!hold} class:busy={pressing === "start"} aria-busy={pressing === "start"} data-action="start" disabled={!!hold || busy || savingSettings} onclick={() => act(() => start(config, false, requirements.start?.previewId), "start")}>Start</button>
        {#if pressing === "start"}<BusyStatus text={`Setting up the run and launching ${inUseAgent(snapshot)?.agent ?? "Claude Code"}.`} />{/if}
        {#if hold && connected && !hold.endsWith("…")}<div class="cant-start" role="alert"><strong>Can't start</strong><span>{hold}</span></div>
        {:else if hold}<span class="caption">{hold}</span>{/if}
        {#if reason && lastPress === "start"}<div class="cant-start" role="alert"><strong>Kiln didn't start</strong><span>{reason}</span></div>{/if}
        <span class="caption">{requirements.standsAt ? `Continues from where the PRD stands${requirements.start?.from === "existing" ? `, on ${settings.featureBranch}` : ""}.` : "Starts with the PRD."} Stops at the early review, and at the final review before the build. Only Start the build begins implementation.</span>
      </div>
    {/if}
  </section>
{/snippet}

{#snippet accountsCard()}<AccountsCard {snapshot} {connected} {now} />{/snippet}

{#snippet below()}{#key snapshot.continuation?.acceptance?.newExecutionId}<ExecutionHistory {snapshot} {config} {connected} />{/key}{/snippet}

<PrdPage {snapshot} {connected} {now} {lastSeenAt} page="start" models={modelsTab} settings={settingsTab} review={review || working ? reviewTab : undefined} start={startCard} accounts={accountsCard} {below} />

<style>
  .recheck { display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 10px; }
  .linkbtn { display: inline-flex; align-items: center; min-height: 36px; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .linkbtn:hover { color: var(--text); }
  .linkbtn:disabled { opacity: 0.4; cursor: not-allowed; }
  .panel { min-width: 0; background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: clamp(20px, 3vw, 28px); box-sizing: border-box; display: flex; flex-direction: column; gap: 20px; }
  .file { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .go-card { gap: 14px; padding: 20px 22px; }
  .go-card h2 { margin: 0; font-size: 18px; font-weight: 600; color: var(--text); }
  .go-card .what { margin: 0; }
  label { font-size: 13px; font-weight: 500; color: var(--muted); }
  input:disabled { opacity: 0.6; }
  .refined { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 0 12px; align-items: start; cursor: pointer; }
  .refined input { width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--red); }
  .refined { margin-top: 4px; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--amber-border); }
  .refined input { accent-color: var(--amber); }
  .refined span { font-size: 14.5px; font-weight: 400; color: var(--text); }
  .go { display: flex; flex-direction: column; gap: 10px; }
  .start { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; padding: 0 24px; border-radius: 999px; font-family: var(--sans); font-size: 15.5px; font-weight: 600; box-sizing: border-box; background: transparent; color: var(--dim); border: 1px solid var(--line-strong); width: 100%; cursor: not-allowed; }
  .start.ready { background: var(--text); color: var(--bg); border-color: var(--text); cursor: pointer; }
  .caption { font-size: 12.5px; color: var(--dim); line-height: 1.55; text-align: center; }
  .cant-start { display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border: 1px solid var(--amber-border); border-radius: 14px; background: rgba(230, 180, 80, 0.06); font-size: 13.5px; line-height: 1.55; overflow-wrap: anywhere; }
  .cant-start strong { font-size: 14.5px; font-weight: 600; color: var(--amber); }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); line-height: 1.5; overflow-wrap: anywhere; }

  /* The review card: the one thing the screen asks for, so it carries the accent. */
  .review { display: flex; flex-direction: column; gap: 28px; padding: clamp(22px, 3vw, 32px); border-radius: 18px; background: var(--deep); border: 1px solid rgba(226, 105, 79, 0.55); }
  .review-top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 20px 32px; }
  .review-words { flex: 1 1 420px; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .review-words h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(30px, 4vw, 40px); line-height: 1.1; color: var(--text); }
  .review-words p { margin: 0; max-width: 560px; color: var(--muted); }
  .open { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
  .pages { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 20px; }
  .page { min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 22px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line-strong); box-sizing: border-box; }
  .page h3 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 28px; line-height: 1.1; color: var(--text); }
  .page-open { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin-top: auto; padding-top: 6px; }
  .page-open .file { overflow-wrap: anywhere; }
  /* In the card's column the words take their own height, not the side-by-side basis the early review gives them. */
  .final-words { flex: none; }
  .page-open .button { max-width: 100%; white-space: normal; text-align: center; height: auto; padding-top: 10px; padding-bottom: 10px; }
  .opens-tab { margin-left: 10px; flex: 0 0 auto; }
  .button.large { min-height: 52px; padding: 0 26px; font-size: 15px; }
  .fact { display: flex; align-items: baseline; gap: 10px; font-size: 13.5px; color: var(--muted); }
  .fact b { font-family: var(--serif); font-weight: 400; font-size: 32px; line-height: 1; color: var(--text); }
  .choices { display: flex; flex-wrap: wrap; gap: 20px; align-items: stretch; }
  .choice { flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 14px; padding: 22px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); box-sizing: border-box; }
  .lead { display: flex; flex-direction: column; gap: 4px; }
  .lead h3 { margin: 0; font-size: 17px; font-weight: 600; color: var(--text); }
  .what { font-size: 13.5px; color: var(--muted); line-height: 1.55; }
  .own { display: flex; flex-direction: column; gap: 8px; margin-top: auto; padding-top: 14px; border-top: 1px solid var(--line); }
  .own:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
  .own-title { font-size: 14.5px; font-weight: 500; color: var(--text); }
  .own:first-child .own-title { font-size: 17px; font-weight: 600; }
  .command { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; background: var(--bg); border: 1px solid var(--line-strong); }
  .command .mono { flex: 1 1 180px; min-width: 0; font-size: 12.5px; color: var(--text); overflow-wrap: anywhere; white-space: pre-wrap; }

</style>
