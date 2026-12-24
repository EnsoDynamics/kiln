<script lang="ts">
  import RequirementsFeedback from "../components/RequirementsFeedback.svelte";
  import ModelChanges from "../components/ModelChanges.svelte";
  import BusyStatus from "../components/BusyStatus.svelte";
  import { tick } from "svelte";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { sameRecoveryTarget } from "../../../src/engine/phase-recovery.js";
  import type { PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import { carryOn, markComplete, reopenCheckAgain, resumePhase, startAgain, verifyPhase } from "../lib/api.js";
  import { caseHeadline } from "../lib/restart.js";
  import LaunchFound from "../components/LaunchFound.svelte";
  import StartAgainCard from "../components/StartAgainCard.svelte";
  import CarryOnCard from "../components/CarryOnCard.svelte";
  import CatchUpOffer from "../components/CatchUpOffer.svelte";
  import FreshTerminalCard from "../components/FreshTerminalCard.svelte";
  import NothingToCheck from "../components/NothingToCheck.svelte";
  import AttendedCard from "../components/AttendedCard.svelte";
  import WorkspaceNote from "../components/WorkspaceNote.svelte";
  import type { ItemChange } from "../../../src/engine/waivers.js";
  import { checksWord, countsOf, factLines, passedOf, secondsTime, verdict } from "../lib/waivers.js";
  import CheckFacts from "../components/CheckFacts.svelte";
  import MarkComplete from "../components/MarkComplete.svelte";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { endingFact } from "../lib/progress.js";
  import { clockTime, earlier } from "../lib/time.js";
  import { finalMessageHtml } from "../lib/markdown.js";
  import { atLimitLine, limitStopCopy } from "../lib/usage-limit.js";
  import LiveMessages from "../components/LiveMessages.svelte";
  import PausePanel from "../components/PausePanel.svelte";
  import AccountsCard from "../components/AccountsCard.svelte";
  import CodexSessionFacts from "../components/CodexSessionFacts.svelte";
  import RefusedActions from "../components/RefusedActions.svelte";
  import RequestQuestions from "../components/RequestQuestions.svelte";
  import CopyButton from "../components/CopyButton.svelte";
  import DevelopmentDelivery from "../components/DevelopmentDelivery.svelte";
  import LimitAccount from "../components/LimitAccount.svelte";
  import OutputRow from "../components/OutputRow.svelte";
  import StateHeader from "../components/StateHeader.svelte";
  import SwitchAccountCommand from "../components/SwitchAccountCommand.svelte";
  import { activityAgent, billingHolds, choiceSourceLine } from "../lib/agents.js";

  // `embedded`: the screen's facts and actions alone, on a phase's card on the run's page while phases run in parallel (Kiln Parallel Phases AC-PAGE-01): no header or page-wide cards.
  let { snapshot, now, page, embedded = false }: { snapshot: Snapshot; now: number; page: PhaseRecoveryPage; embedded?: boolean } = $props();
  const lock = instructionLock();
  const { config, router, connection } = viewContext();
  // Ids stay unique with a card for each stopped phase on one page.
  const uid = $props.id();
  const replyId = $derived(embedded ? `${uid}-phase-reply` : "phase-reply");
  const checksId = $derived(embedded ? `${uid}-phase-completion-checks` : "phase-completion-checks");
  const stop = $derived(snapshot.needsYou!);
  const recovery = $derived(stop.phaseRecovery!);
  const activity = $derived(snapshot.liveControl?.label ?? `Phase ${stop.phaseId}`);
  // Mid-sentence the activity reads as the mockup writes it: "Phase 3" keeps its capital, "delivery audit" and "final delivery" do not.
  const inSentence = $derived(/^Phase /.test(activity) ? activity : activity.charAt(0).toLowerCase() + activity.slice(1));
  // A Pause now that has paused stays paused through later observations (Kiln Pause Now, "When Paused begins").
  const pendingTakeover = $derived(snapshot.liveControl?.takeover?.state === "pending" && snapshot.liveControl.pauseNow?.phase !== "paused");
  const heldCarryOn = $derived(!!snapshot.liveControl && !!stop.carryOn);
  const savedUnsent = $derived(snapshot.unsentReplies ?? []);
  // The session that ran, else the activity's own agent; Resume launches on the activity's (Kiln Phase Model Tiers AC-AGENTS-04).
  const nextAgent = $derived(activityAgent(snapshot, stop.phaseId));
  const agent = $derived(stop.agent ?? nextAgent.agent);
  const connected = $derived(connection?.connected ?? false);
  // A held page whose conversation can't be reopened stays pending with its history, yet carries on
  // and advances from the carry-on's already-complete choice (run restart AC-CARRY-06).
  const busy = $derived(lock.on || !!page.pending || !!stop.checking || !connected || pendingTakeover && !heldCarryOn || !!snapshot.liveControl?.reviewRequired?.length);
  const resumeBlocked = $derived(busy || billingHolds(snapshot, nextAgent.agentId, stop.phaseId));
  const nowDate = $derived(new Date(now));
  const outputLink = $derived(phasePath(config.base, stop.phaseId));
  const ending = $derived(endingFact(stop));
  const limit = $derived(stop.limit ? limitStopCopy(stop.phaseId, stop.limit, stop.resumeOffered, nowDate, agent) : undefined);
  // Checking has its own section (AC-NEXT-02): when the checks ran, how many fail after a recheck,
  // and Mark complete, usable once a recheck still fails and shown unusable before one (AC-WAIVE-02). A pressed offer stays shown,
  // reading Checking…, while its rerun runs (AC-WAIVE-06).
  const counts = $derived(stop.counts ?? countsOf(stop.checks));
  const rechecked = $derived(stop.checkRun ? stop.checkRun.origin === "recheck" && stop.checkRun.finished : !!page.rechecked);
  // A recheck that could not finish keeps the earlier rows and their time, so it never reads Checked again.
  // Rows saved at the stop read Why Kiln stopped, with no passed count, until a check of the completion checks has run (AC-STOPCHECK-01, 03).
  const checkedLine = $derived(`${stop.checkedAt ? rechecked ? `Checked again ${secondsTime(stop.checkedAt)}` : stop.checkRun?.origin === "recheck" ? `Checked ${secondsTime(stop.checkedAt)}` : `Checked when Kiln stopped, ${secondsTime(stop.checkedAt)}` : "Not yet checked"}${stop.rowsAreCompletionChecks ? ` · ${passedOf(counts)}` : ""}`);
  const reasonRows = $derived(stop.checks.filter(check => verdict(check) === "failed"));
  const alsoRows = $derived(stop.checks.filter(check => verdict(check) !== "failed"));
  const stillFailing = $derived(rechecked && counts.failed > 0 && !page.markChanges?.length && !stop.checking && !page.pending);
  const offer = $derived(stop.markComplete?.offered ? stop.markComplete : page.pending === "mark" ? page.markOffer : undefined);
  // Before a recheck the button shows, unusable, saying to check again first.
  const waiting = $derived(!offer && stop.markComplete && !stop.markComplete.offered ? stop.markComplete.awaitingRecheck : undefined);
  const VERDICT = { passed: "Passed", waived: "Waived", failed: "Not yet" } as const;
  let choiceHeading: HTMLHeadingElement | undefined = $state();
  let replyField: HTMLTextAreaElement | undefined = $state();
  let resumeButton: HTMLButtonElement | undefined = $state();
  let lastAction: "reply" | "resume" | "carry" = $state("resume");
  // A stopped phase's case (run restart AC-CASE-01); a held page keeps today's headline.
  const restart = $derived(snapshot.liveControl ? undefined : caseHeadline(stop, activity, agent));
  // The catch-up offer, once above the ways to resolve the stop, covers every button that starts or resumes the phase (AC-CURRENT-01).
  let catchUpTicked = $state(true);
  const bringUpToDate = $derived(!snapshot.liveControl && !!stop.catchUp && catchUpTicked);

  /** Send reply & continue, Start again, or the carry-on card's Check again (run restart AC-CARRY-02, 05, AC-CASE-02). */
  async function restartAction(action: "carry" | "start" | "reopen") {
    if (busy && !(heldCarryOn && action !== "start" && !page.pending && connected)) return;
    const target = recovery.target;
    const state = page;
    state.pending = action; state.feedback = undefined;
    if (action === "carry") lastAction = "carry";
    const answer = action === "carry" ? await carryOn(config, { ...(state.draft.trim() ? { note: state.draft } : {}), target: target.live ?? target, ...(heldCarryOn ? {} : { bringUpToDate }) })
      : action === "start" ? await startAgain(config, bringUpToDate) : await reopenCheckAgain(config);
    state.pending = undefined;
    if (!sameRecoveryTarget(snapshot.needsYou?.phaseRecovery?.target, target)) return;
    if (!answer.ok) { state.feedback = answer.reason; state.unsent = !!state.draft; return; }
    if (answer.outcome === "already_complete") { state.choice = true; state.unsent = !!state.draft; await tick(); choiceHeading?.focus(); }
  }

  async function act(action: "reply" | "resume" | "verify" | "advance") {
    if (busy || (action === "reply" || action === "resume") && resumeBlocked) return;
    const target = recovery.target;
    const state = page;
    state.pending = action;
    state.feedback = undefined;
    state.feedbackControl = action === "reply" || action === "resume" ? action : undefined;
    if (action === "reply" || action === "resume") lastAction = action;
    if (action === "verify") { state.markChanges = undefined; state.markError = undefined; }
    const answer = action === "reply" || action === "resume"
      ? await resumePhase(config, target, action === "reply" ? state.draft : undefined, bringUpToDate)
      : await verifyPhase(config, target, action);
    state.pending = undefined;
    if (answer.ok && answer.outcome === "advanced" && connection && connection.snapshot?.agents.some(one => one.billing?.executionId === target.executionId)) {
      return;
    }
    // An old response cannot put a choice or draft onto another stopped session.
    if (!sameRecoveryTarget(snapshot.needsYou?.phaseRecovery?.target, target)) return;
    if (!answer.ok) { state.feedback = answer.reason; state.unsent = !!state.draft; return; }
    if (answer.outcome === "already_complete") {
      state.choice = true;
      state.unsent = !!state.draft;
      await tick(); choiceHeading?.focus();
    } else if (answer.outcome === "still_stopped") {
      state.choice = false;
      state.rechecked = true;
    } else if (answer.outcome === "resume_requested") {
      state.feedback = "Resume requested. Kiln is checking launch readiness; reply delivery is not yet confirmed.";
    }
  }

  /** Mark complete (AC-WAIVE-03, AC-WAIVE-04): one click, on the check run it was offered on. */
  async function mark() {
    const current = stop.markComplete;
    if (busy || !current?.offered) return;
    const target = recovery.target;
    const state = page;
    state.pending = "mark"; state.markOffer = current;
    state.markChanges = undefined; state.markError = undefined; state.feedback = undefined;
    const answer = await markComplete(config, { checkRunId: current.checkRunId, ...(target.live ? { target: target.live } : {}), ...(savedUnsent.length ? { withoutSendingReply: true as const } : {}) });
    state.pending = undefined; state.markOffer = undefined;
    if (!sameRecoveryTarget(snapshot.needsYou?.phaseRecovery?.target, target)) return;
    if (!answer.ok) { state.markError = answer.reason; return; }
    if (answer.outcome === "check_results_changed") state.markChanges = (answer.changes as ItemChange[] | undefined) ?? [];
    else if (answer.outcome === "check_unavailable") state.markError = String(answer.reason ?? "The checks could not finish. Nothing was marked complete.");
  }

  async function back() {
    page.choice = false; page.unsent = !!page.draft;
    await tick();
    if (lastAction === "reply") replyField?.focus(); else resumeButton?.focus();
  }
</script>

<svelte:element this={embedded ? "div" : "main"} class={embedded ? "handoff embedded" : "page-main roomy handoff"}>
  {#if !embedded}<StateHeader {snapshot} {connected} {now} />{/if}
  {#if stop.attended !== undefined}<AttendedCard text={stop.attended} />{/if}
  <h1>{snapshot.liveControl?.takeover && snapshot.liveControl.takeover.kind !== "delivery_recovery" ? pendingTakeover ? `Pausing ${inSentence}.` : `Paused in ${inSentence}.` : restart?.headline ?? `${activity} needs your input.`}</h1>
  {#if stop.kind === "done_check" && stop.case === "needs_input" && !snapshot.liveControl && !page.choice && reasonRows.length}
    <div class="stop-reasons">
      <strong>{activity} is waiting on {checksWord(reasonRows.length)}.</strong>
      {#each reasonRows as check (check.name)}
        {@const fact = factLines(check).find(line => !line.item?.waiver)}
        <p>{check.name}{#if fact} · {fact.text}{/if}</p>
      {/each}
      <a href="#{checksId}">Review completion checks</a>
    </div>
  {:else}
    <p>{restart?.line ?? "Answer here, or talk it through in your terminal."}</p>
  {/if}
  <!-- Where the stopped session's choice came from and where to change it (Kiln Phase Model Tiers AC-PICK-06). -->
  {#if stop.choiceSource}<p data-choice-source>{choiceSourceLine(stop.choiceSource, stop)}</p>{/if}
  <WorkspaceNote {snapshot} />
  {#if stop.launchFailure}<LaunchFound failure={stop.launchFailure} now={nowDate} />{/if}
  {#if stop.launchFailure && stop.conversationMessage}
    <section class="card message" aria-label="Earlier conversation">
      {#if stop.conversationMessage.finalMessage !== undefined}
        <span class="eyebrow">Last message from {agent}</span>
        <div class="final">{@html finalMessageHtml(stop.conversationMessage.finalMessage)}</div>
      {:else if stop.conversationMessage.lastLines?.length}
        <span class="eyebrow">Last output from {agent}</span>
        <div class="lines mono">{#each stop.conversationMessage.lastLines as line (line.line)}<OutputRow {line} now={nowDate} />{/each}</div>
      {/if}
      <div class="facts mono">{agent} · Session ended · {clockTime(stop.conversationMessage.endedAt, nowDate)}</div>
    </section>
  {/if}
  {#if !stop.launchFailure}
  <section class="card message" aria-label="Stopped session">
    {#if stop.finalMessage !== undefined}
      <span class="eyebrow">Last message from {agent}</span>
      <div class="final">{@html finalMessageHtml(stop.finalMessage)}</div>
    {:else if stop.lastLines?.length}
      <span class="eyebrow">Last output from {agent}</span>
      <div class="lines mono">{#each stop.lastLines as line (line.line)}<OutputRow {line} now={nowDate} />{/each}</div>
    {:else}<p>No final message was recorded. Review the session facts and recovery evidence below.</p>{/if}
    <div class="facts mono">{agent} · {ending ?? "Session ended"} · {clockTime(stop.stoppedAt, nowDate)}{#if stop.lastSkill} · last skill: {stop.lastSkill.name}, {earlier(stop.lastSkill.at, stop.stoppedAt)}{/if}</div>
    {#if stop.spawnError}<p class="warning">{stop.spawnError.message}</p>{/if}
    <!-- Codex's is in its own details below; last lines already hold it. -->
    {#if stop.failure && stop.agentId !== "codex" && stop.finalMessage !== undefined}<p class="warning" data-session-failure>{stop.failure}</p>{/if}
    {#if stop.sessionId}<a href={outputLink} onclick={event => routedClick(event, router, outputLink)}>Full session output{#if stop.outputLineCount !== undefined} · {stop.outputLineCount} lines{/if}</a>{/if}
  </section>
  {/if}
  <CodexSessionFacts facts={stop} />
  <RefusedActions actions={stop.refusedActions} />
  <RequestQuestions {snapshot} disabled={busy} />
  {#if stop.limit && limit}
    <section class="card">
      <p>{limit.reported} {limit.reset ?? ""}</p>
      {#if limit.refusedAgain}<p>{limit.refusedAgain}</p>{/if}
      <p>{limit.waitText}</p>
      <SwitchAccountCommand agentId={nextAgent.agentId} />
      <LimitAccount limit={stop.limit} footnote={limit.footnote} />
      <p>{atLimitLine(stop.limit, nowDate) ?? ""}</p>
    </section>
  {/if}
  {#if savedUnsent.length}
    <section class="card" aria-label="Preserved unsent replies">
      <h2>Replies that were not sent</h2>
      <p>These replies were preserved because {inSentence} was already complete. Advancing will leave them unsent.</p>
      {#each savedUnsent as reply (reply.id)}<pre>{reply.text}</pre>{/each}
      {#if !page.choice}<button class="button solid" class:busy={page.pending === "advance"} aria-busy={page.pending === "advance"} disabled={busy} onclick={() => act("advance")}>Verify and advance without sending replies</button>{#if page.pending === "advance"}<BusyStatus text={`Checking ${inSentence} again, then advancing.`} />{/if}{/if}
    </section>
  {/if}
  {#if (pendingTakeover || page.choice) && stop.sessionId && snapshot.liveControl && !(heldCarryOn && !page.choice)}<LiveMessages sessionId={stop.sessionId} {connected} view={snapshot.liveControl} />{/if}
  {#if snapshot.liveControl?.takeover}<PausePanel {snapshot} {connected} />{/if}
  {#if heldCarryOn && !page.choice && stop.carryOn && stop.reopen}
    <!-- A held phase whose conversation can't be reopened (run restart AC-CARRY-06): the carry-on and terminal cards in place of the wait text. -->
    {#if stop.sessionId && snapshot.liveControl?.messages?.some(m => m.delivery === "uncertain")}<section class="card" aria-label="Messages to review"><LiveMessages sessionId={stop.sessionId} {connected} view={snapshot.liveControl} review /></section>{/if}
    <h2>How would you like to resolve this?</h2>
    <p>Exit {agent} first if it is open on this conversation. While it is, or while work the paused session started is still running, neither choice below is available, and Kiln says why.</p>
    <div class="peer-choices">
      <CarryOnCard unique={embedded} {agent} activity={inSentence} work={stop.work} reopen={stop.reopen} control={stop.carryOn} bind:draft={page.draft} pending={page.pending === "carry"} checking={page.pending === "reopen"} disabled={!connected || !!page.pending} reason={page.feedback} onpress={() => restartAction("carry")} oncheck={() => restartAction("reopen")} />
      {#if stop.terminalSpendingReason}<p>{stop.terminalSpendingReason}</p>{:else}<FreshTerminalCard agent={nextAgent.agent} activity={inSentence} command={stop.freshSessionCommand} prompt={stop.freshSessionPrompt} held blocked={snapshot.liveControl?.takeover?.carryOnObstacle} />{/if}
    </div>
  {:else if pendingTakeover && !page.choice}<section class="card"><h2>Wait before opening {snapshot.liveControl?.agent ?? "Claude"}</h2><p>{snapshot.liveControl?.takeover?.reason}</p><p>Keep viewing the latest output. Kiln will not force the operation to stop.</p>{#if snapshot.liveControl?.takeover?.reason.includes("conversation is missing")}<h3>Saved conversation recovery</h3><p>The original conversation cannot be resumed. After resolving release and ownership checks, use this fresh-session guidance.</p><pre>{stop.freshSessionCommand}</pre><pre class="prompt">{stop.freshSessionPrompt}</pre><CopyButton text={stop.freshSessionPrompt} label="Copy fresh-session prompt" />{/if}</section>
  {:else if page.choice}
    <section class="card choice" aria-live="polite">
      <h2 tabindex="-1" bind:this={choiceHeading}>{activity} is already complete.</h2>
      <p>The completion checks passed. No conversation was resumed and the plan has not advanced. Advancing checks the evidence again.</p>
      {#if page.draft}<p class="warning">Your reply has not been sent. It is preserved when you return. Advancing proceeds without sending it.</p>{/if}
      <div class="actions">
        <button class="button solid" class:busy={page.pending === "advance"} aria-busy={page.pending === "advance"} disabled={busy} onclick={() => act("advance")}>{page.pending === "advance" ? "Checking…" : (page.draft || savedUnsent.length) ? "Advance without sending reply" : "Advance to the next step"}</button>
        <button class="button" disabled={busy} onclick={back}>Back to recovery page</button>
      </div>
      {#if page.pending === "advance"}<BusyStatus text={`Checking ${inSentence} again, then advancing.`} />{/if}
    </section>
  {:else if stop.case === "could_not_start" && stop.startAgain}
    {@render catchUp()}
    <StartAgainCard activity={inSentence} work={stop.work} control={stop.startAgain} pending={page.pending === "start"} disabled={busy} reason={page.feedback} onpress={() => restartAction("start")} />
    {@render checkSection()}
  {:else if stop.carryOn && stop.reopen}
    <h2>How would you like to resolve this?</h2>
    {@render catchUp()}
    <div class="peer-choices">
      <CarryOnCard unique={embedded} {agent} activity={inSentence} work={stop.work} reopen={stop.reopen} control={stop.carryOn} bind:draft={page.draft} pending={page.pending === "carry"} checking={page.pending === "reopen"} disabled={busy} reason={page.feedback} onpress={() => restartAction("carry")} oncheck={() => restartAction("reopen")} />
      {#if stop.terminalSpendingReason}<p>{stop.terminalSpendingReason}</p>{:else}<FreshTerminalCard agent={nextAgent.agent} activity={inSentence} command={stop.freshSessionCommand} prompt={stop.freshSessionPrompt} held={false} />{/if}
    </div>
    {@render checkSection()}
  {:else}
    <h2>How would you like to resolve this?</h2>
    <!-- A failed work read is named on every stopped page (run restart "A Stopped Phase's Facts", Work). -->
    {#if stop.work && "unknown" in stop.work}<p class="warning" role="status">{stop.work.unknown}</p>{/if}
    {#if stop.resumeOffered}{@render catchUp()}{/if}
    <div class="peer-choices">
      <section class="card">
        {#if stop.resumeOffered}
          <h2>Reply here and let Kiln finish</h2>
          <p>For a straightforward answer. {#if stop.newSession}Your reply goes to a new {nextAgent.agent} session, since this phase never got a response, and Kiln resumes {inSentence}.{:else}Your reply goes to the same {agent} conversation, and Kiln resumes {inSentence}.{/if}</p>
          <label for={replyId}>Your reply to {agent}</label>
          <textarea id={replyId} bind:this={replyField} bind:value={page.draft} rows="4" maxlength="4000" placeholder="Your answer or instructions for the remaining work"></textarea>
          {#if page.unsent && page.draft}<p class="warning">Your reply has not been sent.</p>{/if}
          <button class="button solid" class:busy={page.pending === "reply"} aria-busy={page.pending === "reply"} disabled={resumeBlocked || !page.draft.trim()} onclick={() => act("reply")}>Send reply &amp; resume {inSentence}</button>
          {#if page.feedbackControl === "reply"}{@render actionFeedback()}{/if}
          {#if page.pending === "reply"}<BusyStatus text={`Checking the work, then reopening the ${agent} conversation.`} />{/if}
          <p class="hint">Kiln handles the remaining work, then follows the plan. Routine work continues unattended; an explicit hold or material decision can return control to you.</p>
        {:else}
          <h2>Conversation recovery unavailable</h2>
          <p>{stop.resumeError ?? "Kiln cannot safely resume this saved conversation. Review the recovery evidence and use the terminal instructions."}</p>
        {/if}
      </section>
      <section class="card">
        {#if stop.resumeCommand}
          <h2>Talk it through in your terminal</h2>
          <p>For a back-and-forth with {agent}. The full conversation comes with you.</p>
          <pre>{stop.resumeCommand}</pre><CopyButton text={stop.resumeCommand} label="Copy resume command" />
        {:else if stop.terminalSpendingReason}<p>{stop.terminalSpendingReason}</p>
        {:else}
          <h2>Start a fresh session in your terminal</h2>
          <p>The saved conversation cannot be opened. Start {nextAgent.agent} in the recorded workspace and supply the recovery prompt.</p>
          <pre>{stop.freshSessionCommand}</pre><CopyButton text={stop.freshSessionCommand} label="Copy terminal command" />
        {/if}
        {#if stop.freshSessionCommand}<details><summary>{stop.resumeCommand ? "Session cannot be opened? Use a fresh session" : "Fresh-session recovery prompt"}</summary><pre>{stop.freshSessionPrompt}</pre><CopyButton text={stop.freshSessionPrompt} label="Copy fresh-session prompt" /></details>{/if}
        <p class="hint"><strong>Changed the plan?</strong> Ask {agent} to record those decisions in the requirements before you exit. Put follow-up work in an open phase and keep completed phase documents as accepted. No special handoff phrase is needed.</p>
        {#if stop.resumeOffered}
          <p>Got it back on track? Exit {agent}, then:</p>
          <button bind:this={resumeButton} class="button solid" class:busy={page.pending === "resume"} aria-busy={page.pending === "resume"} disabled={resumeBlocked} onclick={() => act("resume")}>Have Kiln resume {inSentence}</button>
          {#if page.feedbackControl === "resume"}{@render actionFeedback()}{/if}
          {#if page.pending === "resume"}<BusyStatus text={`Checking the work, then reopening the ${agent} conversation.`} />{/if}
          <p class="hint">Kiln picks up the same conversation, including your terminal discussion, and finishes {inSentence}.</p>
        {:else}<p>Resume is unavailable. Use the terminal recovery instructions to finish {inSentence}, then check it again below.</p>{/if}
      </section>
    </div>
    {#if stop.sessionId && snapshot.liveControl}
      <section class="card" aria-label="Messages to review">
        <LiveMessages sessionId={stop.sessionId} {connected} view={snapshot.liveControl} review />
        {#if snapshot.liveControl.reviewRequired?.length}<p>Review each uncertain message in the conversation before resuming, checking again or marking {inSentence} complete. Acknowledgement alone keeps the execution held.</p>{/if}
      </section>
    {/if}
    {@render checkSection()}
  {/if}
  {#snippet checkSection()}
    {#if stop.nothingToCheck}
      <NothingToCheck {snapshot} activity={inSentence} pending={page.pending === "verify"} disabled={busy} warning={recovery.checkError ? `Could not refresh: ${recovery.checkError.reason}` : undefined} onpress={() => act("verify")} />
    {:else}
    <section id={checksId} class="card return" aria-label={`Is ${inSentence} already done?`}>
      <h2>Is {inSentence} already done?</h2>
      <p>If you finished it yourself, or think Kiln got it wrong, check again. If every check passes, Kiln closes out {inSentence} and moves to the next step. Nothing is committed or pushed for you.</p>
      <div class="between"><span class="eyebrow">{stop.rowsAreCompletionChecks ? "Completion checks" : "Why Kiln stopped"}</span><span class="hint" role="status">{checkedLine}</span></div>
      {@render rows(stop.rowsAreCompletionChecks ? stop.checks : reasonRows, stop.rowsAreCompletionChecks ? `${activity} completion checks` : "Why Kiln stopped")}
      {#if !stop.rowsAreCompletionChecks && alsoRows.length}
        <span class="eyebrow">Also checked when Kiln stopped</span>
        {@render rows(alsoRows, "Also checked when Kiln stopped")}
      {/if}
      <div class="actions"><button class="button" class:busy={page.pending === "verify"} aria-busy={page.pending === "verify"} disabled={busy} onclick={() => act("verify")}>{page.pending === "verify" ? "Checking…" : `Check ${inSentence} again`}</button>{#if !stop.rowsAreCompletionChecks && stop.recheckRunsAll}<span class="hint">Check again runs all of {inSentence}’s completion checks.</span>{/if}</div>
      {#if page.pending === "verify"}<BusyStatus text={`Running ${inSentence}'s completion checks.`} />{/if}
      {#if recovery.checkError}<p class="warning" role="alert">Could not refresh: {recovery.checkError.reason} Earlier results keep their previous check time. Nothing advanced; check {inSentence} again to retry.</p>{/if}
      {#if stillFailing}<p class="feedback" role="status"><strong>{activity} still has {checksWord(counts.failed).replace("check", "failing check")}.</strong>{#if stop.resumeOffered} If the work isn’t finished, have Kiln resume it above.{/if}</p>{/if}
      {#if offer}<MarkComplete {offer} pending={page.pending === "mark"} disabled={busy} changes={page.markChanges} error={page.markError} onmark={mark} />{:else if waiting}<MarkComplete {waiting} />{/if}
    </section>
    {/if}
  {/snippet}
  {#snippet rows(list: NonNullable<Snapshot["needsYou"]>["checks"], label: string)}
    <ul class="checks" aria-label={label} aria-busy={!!stop.checking}>
      {#each list as check, index (index)}
        {@const state = verdict(check)}
        <li><div><strong>{check.name}</strong><span class={state}>{VERDICT[state]}</span></div><CheckFacts {snapshot} {check} changes={page.markChanges} /></li>
      {/each}
    </ul>
  {/snippet}
  {#snippet actionFeedback()}
    {#if page.feedback}<p class="warning" role="status">{page.feedback}</p>{/if}
  {/snippet}
  {#if !stop.carryOn && !stop.startAgain && (!page.feedbackControl || !stop.resumeOffered || page.choice || pendingTakeover)}
    {@render actionFeedback()}
  {/if}
  {#if !embedded}
  <ModelChanges {snapshot} phaseId={snapshot.needsYou?.phaseId} {connected} />
  <AccountsCard {snapshot} {connected} {now} />
  <DevelopmentDelivery {snapshot} {config} {connected} />
  <!-- Feedback is taken here too (Kiln Requirements Stages AC-TALK-02). -->
  {#if snapshot.requirements && !snapshot.requirements.beforePrd}<RequirementsFeedback {snapshot} connected={true} />{/if}
  {/if}
</svelte:element>

{#snippet catchUp()}
  {#if stop.catchUp && !snapshot.liveControl}<CatchUpOffer offer={stop.catchUp} where="stop" activity={inSentence} bind:ticked={catchUpTicked} disabled={busy} />{/if}
{/snippet}

<style>
  .handoff.embedded { margin: 0; }
  .handoff { max-width: 1120px; margin: auto; display: flex; flex-direction: column; gap: 20px; }
  h1 { font-family: var(--serif); font-weight: 400; font-size: clamp(30px, 4vw, 40px); margin: 0; }
  h2, h3 { margin: 0; line-height: 1.35; } h2 { font-size: 20px; } h3 { font-size: 16px; }
  p { margin: 0; color: var(--muted); line-height: 1.6; }
  .stop-reasons { overflow-wrap: anywhere; }
  .message { border-left: 3px solid var(--amber); }
  .facts, .hint { font-size: 12.5px; color: var(--dim); }
  .actions .hint { align-self: center; }
  .peer-choices { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; }
  .card, .peer-choices > section { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
  .between { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 8px; }
  .feedback { font-size: 13px; border-left: 3px solid var(--amber); padding: 8px 12px; background: var(--deep); }
  .feedback strong { color: var(--text); }
  textarea { width: 100%; box-sizing: border-box; background: var(--deep); color: var(--text); font: inherit; border: 1px solid var(--line); border-radius: 8px; padding: 12px; resize: vertical; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.6 var(--mono); padding: 14px; background: var(--deep); border: 1px solid var(--line); border-radius: 8px; margin: 0; }
  .final { overflow-wrap: anywhere; line-height: 1.65; }
  .final :global(pre) { white-space: pre-wrap; } .final :global(p:first-child) { margin-top: 0; }
  .checks { list-style: none; padding: 0; margin: 0; }
  .checks li { padding: 12px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
  .checks li > div { display: flex; justify-content: space-between; gap: 12px; }
  .checks :global(p) { font-size: 12px; overflow-wrap: anywhere; }
  .checks li > div > span { color: var(--amber); white-space: nowrap; }
  .checks li > div > .passed { color: var(--green); } .checks li > div > .waived { font-weight: 600; } .warning { color: var(--amber); }
  .actions { display: flex; flex-wrap: wrap; gap: 12px; }
  .button { white-space: normal; align-self: flex-start; } .button:disabled { opacity: .45; }
  .lines { display: grid; grid-template-columns: max-content max-content minmax(0, 1fr); gap: 4px 10px; overflow-wrap: anywhere; font-size: 12px; }
  summary { cursor: pointer; } details pre { margin: 12px 0; } details pre, pre.prompt { max-height: 22em; overflow-y: auto; }
  .embedded .peer-choices { grid-template-columns: 1fr; }
  @media(max-width: 680px) { .peer-choices { grid-template-columns: 1fr; } }
</style>
