<script lang="ts">
  import RefusedActions from "../components/RefusedActions.svelte";
  import RequirementsFeedback from "../components/RequirementsFeedback.svelte";
  import { stagePosition } from "../lib/requirements.js";
  import ModelChanges from "../components/ModelChanges.svelte";
  import PersonItems from "../components/PersonItems.svelte";
  import BusyStatus from "../components/BusyStatus.svelte";
  import AccountsCard from "../components/AccountsCard.svelte";
  // Needs you (docs/design/mockups/kiln-screen-needs-you-ended-with-message.html and
  // kiln-screen-needs-you-crashed.html): how the session ended, word for word (PRD AC-STOP-02),
  // the command that reopens it (AC-STOP-05) or a fresh-session prompt (AC-STOP-06), each check
  // with the fact behind it (AC-STOP-03), Check again (AC-STOP-07), and a link to the full
  // output (AC-WATCH-10). The stops nobody drew reuse this layout with UI-007's lines. Kiln
  // never gives a reason of its own (AC-STOP-04). It is the screen alone: no plan, settings or
  // account (UI-006). Each check's facts are one per line, each naming its repository for a
  // multi-repository PRD, with a fact for each applicable requirement (multi-repo AC-CHECK-02).
  // Where Kiln can pick the session back up, Resume and its optional note sit between how the
  // session ended and the steps, as docs/changes/kiln-usage-limit-recovery/mockups/
  // kiln-screen-needs-you-resume.html draws them (usage-limit recovery AC-RESUME-01 to 03).
  // A session stopped by a usage limit (kiln-screen-needs-you-usage-limit.html) says which limit
  // and when it resets, and Resume's card becomes the two ways to carry on, waiting for the reset
  // or switching accounts, with the account Kiln last read (AC-LIMIT-01 to 03); after Kiln's own
  // resume was refused again it says so (AC-AUTO-05). With no Resume, the limit and the account
  // stay and step 1's fresh session waits for the reset or another account (technical design, "Screens").
  // A selection stop precedes a new conversation: offer settings and sign-in repair instead
  // of session recovery (Codex support technical design, "Local API and snapshot changes").
  // A `loop_limit` stop saved by Kiln 1.3.0 shows one line and Check again only, which always
  // clears it (Kiln Deliver When Audit Loops Run Out AC-STOP-04, technical design "Upgrade").
  import DevelopmentDelivery from "../components/DevelopmentDelivery.svelte";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { Settings } from "../../../src/state/records.js";
  import CodexSessionFacts from "../components/CodexSessionFacts.svelte";
  import { activityAgent, billingHolds, choiceSourceLine, shortAgentName } from "../lib/agents.js";
  import CodeText from "../components/CodeText.svelte";
  import CopyButton from "../components/CopyButton.svelte";
  import Icon from "../components/Icon.svelte";
  import LimitAccount from "../components/LimitAccount.svelte";
  import OutputRow from "../components/OutputRow.svelte";
  import StateHeader from "../components/StateHeader.svelte";
  import SwitchAccountCommand from "../components/SwitchAccountCommand.svelte";
  import { changeSettings, checkAgain, locateRepository, markComplete, resume } from "../lib/api.js";
  import RepositoryQuestion from "../components/RepositoryQuestion.svelte";
  import RequestQuestions from "../components/RequestQuestions.svelte";
  import type { ItemChange, MarkCompleteOffer } from "../../../src/engine/waivers.js";
  import { verdict } from "../lib/waivers.js";
  import CheckRows from "../components/CheckRows.svelte";
  import MarkComplete from "../components/MarkComplete.svelte";
  import { finalMessageHtml } from "../lib/markdown.js";
  import { activityInSentence, endingFact, needsYouCopy, phaseName, PR_ID } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { outputTail } from "../lib/session-view.js";
  import { clockTime, earlier } from "../lib/time.js";
  import { atLimitLine, limitStopCopy } from "../lib/usage-limit.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import { carryOn, reopenCheckAgain, startAgain } from "../lib/api.js";
  import { caseHeadline } from "../lib/restart.js";
  import LaunchFound from "../components/LaunchFound.svelte";
  import RunAuditAgainCard from "../components/RunAuditAgainCard.svelte";
  import { neverBeganLine } from "../lib/audit-again.js";
  import StartAgainCard from "../components/StartAgainCard.svelte";
  import CarryOnCard from "../components/CarryOnCard.svelte";
  import CatchUpOffer from "../components/CatchUpOffer.svelte";
  import FreshTerminalCard from "../components/FreshTerminalCard.svelte";
  import NothingToCheck from "../components/NothingToCheck.svelte";
  import PreflightStop from "../components/PreflightStop.svelte";
  import AttendedCard from "../components/AttendedCard.svelte";
  import WorkspaceNote from "../components/WorkspaceNote.svelte";
  import { activityKeyKind } from "../../../src/state/activity-keys.js";
  import { LOOP_STOP_LINE } from "../lib/audit-loops.js";

  // `embedded`: the screen's facts and actions alone, on a phase's card on the run's page while phases run in parallel (Kiln Parallel Phases AC-PAGE-01): no header or page-wide cards.
  let { snapshot, now, embedded = false }: { snapshot: Snapshot; now: number; embedded?: boolean } = $props();
  const lock = instructionLock();
  // Where a repository is (find repositories anywhere AC-ASK-07, AC-SEE-05; mockup state 8): the plan
  // stop's questions lead its card; a session's requests sit below the card for how the session ended.
  const { config, router, connection } = viewContext();
  const stop = $derived(snapshot.needsYou!);
  const nowDate = $derived(new Date(now));
  // An audit's items, or the hold stop's: one heading whichever step listed them (AC-ITEM-02).
  const itemCount = $derived(snapshot.items?.length ?? 0);
  const itemsHeadline = $derived(itemCount ? `Kiln needs you for ${itemCount === 1 ? "one thing" : `${itemCount} things`}` : undefined);
  // The agent the activity's next session launches on (Kiln Phase Model Tiers AC-AGENTS-04, AC-PICK-07);
  // `stop.agent` stays the session that ran.
  const next = $derived(activityAgent(snapshot, stop.phaseId));
  const ranOn = $derived(stop.agent ?? next.agent);
  const copy = $derived(needsYouCopy(stop, snapshot.settings, nowDate, snapshot.feature.multiRepository, snapshot.developmentDelivery?.authorization.enabled, next.agent, stagePosition(snapshot, stop.phaseId)?.row.title));
  const ending = $derived(endingFact(stop));
  const output = $derived(outputTail(stop.lastLines ?? []));
  const failure = $derived(stop.cleanupFailure ?? stop.failure);
  const accountAgent = $derived(shortAgentName(next.agent));
  // Worked out from the view's clock, so the countdown keeps counting while the screen is open (AC-LIMIT-01).
  const limitCopy = $derived(stop.limit ? limitStopCopy(stop.phaseId, stop.limit, stop.resumeOffered, nowDate, ranOn) : undefined);
  const atLimit = $derived(stop.limit ? atLimitLine(stop.limit, nowDate) : undefined);
  const file = $derived(snapshot.phases.find((phase) => phase.id === stop.phaseId)?.file);
  const outputLink = $derived(phasePath(config.base, stop.phaseId));
  const steps = $derived([...(copy.firstStep === "none" ? [] : ["first"]), "finish", "again"]);
  const planQuestions = $derived(stop.kind === "plan" ? (stop.locate ?? []).filter((question) => question.phaseFile !== undefined) : []);
  // Another fact beside the plan stop's questions: a failure the additions met, or another plan problem.
  const otherFacts = $derived(stop.checks.filter((check) => verdict(check) === "failed").flatMap((check) => check.facts).length > planQuestions.length);
  const phaseNumber = $derived(stop.phaseId);
  const isStage = $derived(activityKeyKind(stop.phaseId) === "requirements");
  async function answerQuestion(repository: string, folder: string) {
    const answer = await locateRepository(config, repository, folder);
    return answer.ok ? { ok: true } : { ok: false, reason: answer.reason };
  }
  // Any stop on a preflight key: no Pick it up yourself card and no fresh-prompt link, since a preflight run outside Kiln leaves its report unread (build preflight "Display Contract").
  const onPreflight = $derived(activityKeyKind(stop.phaseId) === "preflight");
  let showPrompt = $state(false);
  let pressing = $state(false);
  let reason = $state<string | undefined>(undefined);
  let note = $state("");
  let resuming = $state(false);
  // Which press set `pressing`: Check again shows the spinner.
  let checkPressed = $state(false);
  let resumeReason = $state<string | undefined>(undefined);
  // Mark complete sits below Check again, usable once a recheck still fails and shown unusable
  // before one (waivers AC-WAIVE-02); a pressed offer stays shown, reading Checking…, while its rerun runs (AC-WAIVE-06).
  let marking = $state(false);
  let markOffer = $state<Extract<MarkCompleteOffer, { offered: true }> | undefined>(undefined);
  let markChanges = $state<ItemChange[]>([]);
  let markError = $state<string | undefined>(undefined);
  const offer = $derived(stop.markComplete?.offered ? stop.markComplete : marking ? markOffer : undefined);
  // For a Mark complete whose failing checks aren't above it on the page.
  const besideChecks = (one: Extract<MarkCompleteOffer, { offered: true }>) => ({ ...one, sentence: one.sentence.map(line => line.replace(/ (failing checks?) above\b/, " $1")) });
  // Before a recheck the button shows, unusable, saying to check again first.
  const waiting = $derived(!offer && stop.markComplete && !stop.markComplete.offered ? stop.markComplete.awaitingRecheck : undefined);
  const connected = $derived(connection ? connection.connected : true);
  let restartPending = $state<"carry" | "start" | "reopen" | undefined>(undefined);
  // From a press of Resume, Check again or Mark complete until the session runs again or the
  // result is shown, none can be pressed (AC-RESUME-02, AC-WAIVE-06); a disconnected page submits nothing.
  const busyBesidesAudit = $derived(lock.on || pressing || resuming || marking || !!restartPending || stop.checking === true || !connected);
  let auditStarting = $state(false);
  const busy = $derived(busyBesidesAudit || auditStarting);
  // Until a check of the completion checks has run, the failing rows saved at the stop read Why Kiln stopped and any passing ones sit beneath (AC-STOPCHECK-01 to 03).
  const failedRows = $derived(stop.checks.filter(check => verdict(check) === "failed"));
  const passedRows = $derived(stop.checks.filter(check => verdict(check) !== "failed"));
  const reasonRows = $derived(stop.rowsAreCompletionChecks ? stop.checks : failedRows);
  const alsoRows = $derived(stop.rowsAreCompletionChecks ? [] : passedRows);
  // On the standard page the failing rows lead the main card, before the session's last message, so a narrow window doesn't put them at the foot of the page (Kiln Home Status and Navigation AC-WHY-02).
  const reasonsFirst = $derived(!stop.rowsAreCompletionChecks && reasonRows.length > 0);
  const checkedText = $derived(stop.checking ? "Checking…" : stop.checkedAt ? `${stop.checkRun?.origin === "recheck" ? stop.checkRun.finished ? "Checked again" : "Checked" : "Checked when Kiln stopped,"} ${clockTime(stop.checkedAt, nowDate, { afterWord: true })}.` : "Not yet checked");
  const runsAll = $derived(!stop.rowsAreCompletionChecks && stop.recheckRunsAll ? `Check again runs all of ${activityInSentence(stop.phaseId, snapshot)}’s completion checks.` : undefined);
  // A stopped phase's case (run restart AC-CASE-01): its own headline, first card and way forward.
  const retryStage = $derived(!!stop.startAgain && activityKeyKind(stop.phaseId) === "requirements");
  const activity = $derived(retryStage ? "the requirements stage" : `Phase ${stop.phaseId}`);
  const agentName = $derived(ranOn);
  const restart = $derived(stop.case ? caseHeadline(stop, activity, agentName) : undefined);
  let restartReason = $state<string | undefined>(undefined);
  let carryDraft = $state("");
  // The catch-up offer covers every button here that starts or resumes the phase (AC-CURRENT-01).
  let catchUpTicked = $state(true);
  const bringUpToDate = $derived(!snapshot.liveControl && !!stop.catchUp && catchUpTicked);
  async function restartAction(action: "carry" | "start" | "reopen") {
    if (busy || restartPending) return;
    restartPending = action; restartReason = undefined;
    const answer = action === "carry" ? await carryOn(config, { ...(carryDraft.trim() ? { note: carryDraft } : {}), bringUpToDate }) : action === "start" ? await startAgain(config, bringUpToDate) : await reopenCheckAgain(config);
    restartPending = undefined;
    restartReason = answer.ok ? answer.outcome === "already_complete" ? `${activity} is already complete. Check it again to advance.` : undefined : answer.reason;
  }

  async function copyFreshPrompt() {
    showPrompt = true;
    await navigator.clipboard.writeText(stop.freshSessionPrompt);
  }

  async function pressResume() {
    resuming = true;
    if (connection) connection.notice = undefined;
    const answer = await resume(config, note, bringUpToDate);
    resuming = false;
    resumeReason = answer.ok ? undefined : answer.reason;
    if (answer.ok && answer.noteSkipped && connection) connection.notice = "Your reply was not sent: the work was already complete, so Kiln continued the plan.";
  }

  async function pressCheckAgain() {
    pressing = true; checkPressed = true;
    markChanges = []; markError = undefined;
    const answer = await checkAgain(config);
    pressing = false; checkPressed = false;
    reason = answer.ok ? undefined : answer.reason;
  }
  async function pressMarkComplete() {
    const current = stop.markComplete;
    if (busy || !current?.offered) return;
    marking = true; markOffer = current; markChanges = []; markError = undefined;
    const answer = await markComplete(config, { checkRunId: current.checkRunId });
    marking = false; markOffer = undefined;
    if (!answer.ok) { markError = answer.reason; return; }
    if (answer.outcome === "check_results_changed") markChanges = (answer.changes as ItemChange[] | undefined) ?? [];
    else if (answer.outcome === "check_unavailable") markError = String(answer.reason ?? "The checks could not finish. Nothing was marked complete.");
  }
</script>

<svelte:element this={embedded ? "div" : "main"} class={embedded ? "embedded" : "page-main roomy"}>
  {#if !embedded}<StateHeader {snapshot} connected {now} />{/if}
  {#if stop.preflight}
  <PreflightStop {snapshot} />
  {:else if stop.kind === "loop_limit"}
  <section class="card ended loop-stop">
    <p class="line">{LOOP_STOP_LINE}</p>
    <div class="again">
      <button type="button" class="button solid" class:busy={checkPressed} aria-busy={checkPressed} disabled={busy} onclick={pressCheckAgain}><Icon name="check-again" size={15} />Check again</button>
      {#if reason}<span class="reason">{reason}</span>{/if}
    </div>
  </section>
  {:else if !retryStage && stop.case && (restart || stop.launchFailure || stop.startAgain || stop.carryOn)}
  <div class="restart">
    {#if stop.attended !== undefined}<AttendedCard text={stop.attended} />{/if}
    <div class="headline">
      <h2>{stop.ownStep ? copy.headline : restart?.headline ?? copy.headline}</h2>
      <p class="line">{stop.ownStep ? copy.line : restart?.line ?? copy.line}</p>
      {#if stop.choiceSource}<p class="line" data-choice-source>{choiceSourceLine(stop.choiceSource, stop)}</p>{/if}
    </div>
    <WorkspaceNote {snapshot} />
    {#if stop.launchFailure}<LaunchFound failure={stop.launchFailure} now={nowDate} />{/if}
    <RefusedActions actions={stop.refusedActions} />
    {@render requests()}
    {#if stop.catchUp && !snapshot.liveControl && (stop.startAgain || stop.carryOn)}<CatchUpOffer offer={stop.catchUp} where="stop" {activity} bind:ticked={catchUpTicked} disabled={busy || !!restartPending} />{/if}
    {#if stop.startAgain}
      <StartAgainCard {activity} work={stop.work} control={stop.startAgain} pending={restartPending === "start"} disabled={busy || !!restartPending} reason={restartReason} onpress={() => restartAction("start")} />
    {:else if stop.carryOn && stop.reopen}
      <div class="peer-choices">
        <CarryOnCard unique={embedded} agent={agentName} {activity} work={stop.work} reopen={stop.reopen} control={stop.carryOn} bind:draft={carryDraft} pending={restartPending === "carry"} checking={restartPending === "reopen"} disabled={busy || !!restartPending} reason={restartReason} onpress={() => restartAction("carry")} oncheck={() => restartAction("reopen")} />
        {#if stop.terminalSpendingReason}<p>{stop.terminalSpendingReason}</p>{:else}<FreshTerminalCard agent={next.agent} {activity} command={stop.freshSessionCommand} prompt={stop.freshSessionPrompt} held={false} />{/if}
      </div>
    {/if}
    {#if stop.nothingToCheck}
      <NothingToCheck {snapshot} {activity} pending={checkPressed} disabled={busy} warning={reason} onpress={pressCheckAgain} />
    {:else}
      <aside class="card side">
        <span class="eyebrow">{copy.sideHeading}</span>
        <CheckRows {snapshot} checks={reasonRows} changes={markChanges} accountCheckFailed={!!stop.accountCheckFailed} />
        {#if alsoRows.length}<span class="eyebrow">Also checked when Kiln stopped</span><CheckRows {snapshot} checks={alsoRows} changes={markChanges} accountCheckFailed={!!stop.accountCheckFailed} />{/if}
        <div class="again">
          <button type="button" class="button solid wide" class:busy={checkPressed} aria-busy={checkPressed} disabled={busy} onclick={pressCheckAgain}><Icon name="check-again" size={15} />Check {activity} again</button>
          <span class="checked">{checkedText}</span>
          {#if runsAll}<span class="checked">{runsAll}</span>{/if}
          {#if reason}<span class="reason">{reason}</span>{/if}
        </div>
        {#if offer}<MarkComplete {offer} pending={marking} disabled={busy} changes={markChanges} error={markError} onmark={pressMarkComplete} />{:else if waiting}<MarkComplete {waiting} />{/if}
      </aside>
    {/if}
  </div>
  {:else if planQuestions.length}
  <div class="columns-main">
    <div class="column-wide">
      {#if stop.attended !== undefined}<AttendedCard text={stop.attended} />{/if}
      <section class="card ended">
        <div class="headline">
          <h2>{copy.headline}</h2>
          {#if planQuestions.length === 1}
            <p class="line">Phase {phaseNumber} names <span class="mono code">{planQuestions[0]!.repository}</span>, and Kiln couldn’t add it to the workspace.</p>
          {:else}
            <p class="line">Phase {phaseNumber} names repositories Kiln couldn’t add to the workspace.</p>
          {/if}
        </div>
        {#each planQuestions as question (question.repository)}
          {#key question.kind + question.checkouts.length}<RepositoryQuestion {question} disabled={busy} onanswer={(folder) => answerQuestion(question.repository, folder)} />{/key}
        {/each}
        {#if planQuestions.length === 1 && !otherFacts}
          <p class="after">Kiln then adds it to the workspace and starts phase {phaseNumber}. Or clone it where the search reaches, and press Check again.</p>
        {:else}
          <p class="after">Or clone {planQuestions.length === 1 ? "it" : "them"} where the search reaches, and press Check again. Phase {phaseNumber} starts once nothing else holds this stop.</p>
        {/if}
      </section>
      {@render requests()}
    </div>
    <div class="column-side">
      <aside class="card side">
        <span class="eyebrow">{copy.sideHeading}</span>
        <CheckRows {snapshot} checks={reasonRows} changes={markChanges} accountCheckFailed={!!stop.accountCheckFailed} />
        <div class="again">
          <button type="button" class="button solid wide" class:busy={checkPressed} aria-busy={checkPressed} disabled={busy} onclick={pressCheckAgain}><Icon name="check-again" size={15} />Check again</button>
          <span class="checked">{stop.checking ? "Checking…" : `Searches again. Checked ${stop.checkedAt ? clockTime(stop.checkedAt, nowDate) : clockTime(stop.stoppedAt, nowDate)}.`}</span>
          {#if reason}<span class="reason">{reason}</span>{/if}
        </div>
        {#if offer}<MarkComplete {offer} pending={marking} disabled={busy} changes={markChanges} error={markError} onmark={pressMarkComplete} />{:else if waiting}<MarkComplete {waiting} />{/if}
      </aside>
    </div>
  </div>
  {:else if stop.audit}
  <!-- A stopped delivery or test audit, whatever stopped it (Kiln Run It Again AC-PAGE-01 to AC-PAGE-06): how it ended, the one way Kiln can carry it on, then the terminal steps folded away. -->
  <div class="columns-main" data-stopped-audit={stop.audit.mainCard}>
    <div class="column-wide">
      {#if stop.attended !== undefined}<AttendedCard text={stop.attended} />{/if}
      <section class="card ended">
        <div class="headline">
          <h2>{itemsHeadline ?? copy.headline}</h2>
          {#if stop.launchFailure}<p class="line" data-never-began>{neverBeganLine(stop.launchFailure.launches)}</p>{:else}<p class="line">{copy.line}</p>{/if}
          {#if stop.choiceSource}<p class="line" data-choice-source>{choiceSourceLine(stop.choiceSource, stop)}</p>{/if}
        </div>
        {#if failedRows.length}<div class="why" data-why-stopped><span class="eyebrow">Why Kiln stopped</span><CheckRows {snapshot} checks={failedRows} changes={markChanges} accountCheckFailed={!!stop.accountCheckFailed} /></div>{/if}
        <PersonItems {snapshot} />
        {#if failure}<p class="failure">{failure}</p>{/if}
        <RefusedActions actions={stop.refusedActions} />
        {#if stop.launchFailure}<LaunchFound failure={stop.launchFailure} now={nowDate} inside />
        {:else}
          {#if copy.showFacts && ending}
            <div class="facts mono"><span>{ending}</span><span>{clockTime(stop.stoppedAt, nowDate)}</span>{#if stop.lastSkill}<span>last skill seen: {stop.lastSkill.name}, {earlier(stop.lastSkill.at, stop.stoppedAt)}</span>{/if}</div>
          {/if}
          {#if stop.finalMessage !== undefined}{@render lastMessage(stop.finalMessage)}
          {:else if output.lines.length > 0}
            <div class="lines mono">{#each output.lines as line (line.line)}<OutputRow {line} now={nowDate} />{/each}</div>
            {#if output.hidden}<p class="excerpt-note">Excerpt shortened; full output is available below.</p>{/if}
          {/if}
          {#if stop.sessionId && stop.outputLineCount !== undefined}
            <a class="arrow-link" href={outputLink} onclick={(event) => routedClick(event, router, outputLink)}>Full session output · {stop.outputLineCount.toLocaleString("en-US")} {stop.outputLineCount === 1 ? "line" : "lines"}<Icon name="arrow" /></a>
          {/if}
        {/if}
        {#if stop.audit.earlierMessage !== undefined && (stop.launchFailure || stop.finalMessage === undefined)}{@render lastMessage(stop.audit.earlierMessage, stop.audit.earlierAgent)}{/if}
      </section>
      <WorkspaceNote {snapshot} />
      <CodexSessionFacts facts={stop} />
      {@render requests()}
      {#if stop.audit.mainCard === "reply" && stop.resumeOffered}{@render replyCard()}
      {:else if stop.audit.mainCard === "run_again" && stop.audit.runAgain}
        <RunAuditAgainCard {snapshot} audit={stop.audit} control={stop.audit.runAgain} disabled={busyBesidesAudit} bind:starting={auditStarting} />
      {/if}
      <section class="card pick" data-terminal-steps>
        <details>
          <summary><span class="chev"><Icon name="chevron" size={12} /></span>Or run it yourself in a terminal</summary>
          {@render terminalSteps()}
        </details>
      </section>
    </div>
    <div class="column-side">
      <aside class="card side">
        {#if passedRows.length}<span class="eyebrow">{stop.rowsAreCompletionChecks ? copy.sideHeading : "Also checked when Kiln stopped"}</span><CheckRows {snapshot} checks={passedRows} changes={markChanges} accountCheckFailed={!!stop.accountCheckFailed} />{/if}
        <div class="again">
          <button type="button" class="button wide" class:busy={checkPressed} aria-busy={checkPressed} disabled={busy} onclick={pressCheckAgain}><Icon name="check-again" size={15} />Check again</button>
          <span class="checked">{checkedText}</span>
          {#if runsAll}<span class="checked">{runsAll}</span>{/if}
          {#if reason}<span class="reason">{reason}</span>{/if}
        </div>
        {#if copy.footnote}<p class="footnote">{copy.footnote}</p>{/if}
        {#if offer}<MarkComplete offer={besideChecks(offer)} pending={marking} disabled={busy} changes={markChanges} error={markError} onmark={pressMarkComplete} />{:else if waiting}<MarkComplete {waiting} />{/if}
      </aside>
    </div>
  </div>
  {:else}
  <div class="columns-main">
    <div class="column-wide">
      {#if stop.attended !== undefined}<AttendedCard text={stop.attended} />{/if}
      <section class="card ended">
        <div class="headline">
          {#if limitCopy}
            <h2>{limitCopy.headline}</h2>
            {#if limitCopy.refusedAgain}<p class="line">{limitCopy.refusedAgain}</p>{/if}
            <p class="line">{limitCopy.reported} {#if limitCopy.reset}<strong>{limitCopy.reset}</strong>{/if}</p>
          {:else if itemsHeadline}
            <h2>{itemsHeadline}</h2>
          {:else if retryStage}
            <h2>{phaseName(stop.phaseId, snapshot)} stopped before its first response.</h2>
          {:else}
            <h2>{copy.headline}</h2>
            <p class="line">{copy.line}</p>
          {/if}
          <!-- Where the stopped session's choice came from and where to change it (Kiln Phase Model Tiers AC-PICK-06). -->
          {#if stop.choiceSource}<p class="line" data-choice-source>{choiceSourceLine(stop.choiceSource, stop)}</p>{/if}
        </div>
        {#if reasonsFirst}<div class="why" data-why-stopped><span class="eyebrow">{copy.sideHeading}</span><CheckRows {snapshot} checks={reasonRows} changes={markChanges} accountCheckFailed={!!stop.accountCheckFailed} /></div>{/if}
        <PersonItems {snapshot} />
        {#if failure}<p class="failure">{failure}</p>{/if}
        <RefusedActions actions={stop.refusedActions} />
        {#if copy.showFacts && ending}
          <div class="facts mono"><span>{ending}</span><span>{clockTime(stop.stoppedAt, nowDate)}</span>{#if stop.lastSkill}<span>last skill seen: {stop.lastSkill.name}, {earlier(stop.lastSkill.at, stop.stoppedAt)}</span>{/if}</div>
        {/if}
        {#if stop.bookkeeping}
          <!-- Only the record is out of date: no session ending to show. -->
        {:else if stop.finalMessage !== undefined && stop.kind !== "not_resumable"}{@render lastMessage(stop.finalMessage)}
        {:else if output.lines.length > 0}
          <div class="lines mono">{#each output.lines as line (line.line)}<OutputRow {line} now={nowDate} />{/each}</div>
          {#if output.hidden}<p class="excerpt-note">Excerpt shortened; full output is available below.</p>{/if}
        {/if}
        {#if stop.sessionId && stop.outputLineCount !== undefined && (stop.kind !== "billing" || stop.sessionStartedAt)}
          <a class="arrow-link" href={outputLink} onclick={(event) => routedClick(event, router, outputLink)}>Full session output · {stop.outputLineCount.toLocaleString("en-US")} {stop.outputLineCount === 1 ? "line" : "lines"}<Icon name="arrow" /></a>
        {/if}
      </section>

      {#if stop.launchFailure}<LaunchFound failure={stop.launchFailure} now={nowDate} />{/if}
      <WorkspaceNote {snapshot} />
      <CodexSessionFacts facts={stop} />
      {@render requests()}
      {#if stop.kind === "selection" && !itemCount}
        <section class="card">
          <!-- The stop's facts name the choice, where it came from and where to change it (Kiln Phase Model Tiers AC-PICK-06). -->
          <h2 class="eyebrow">{next.agent} · Model and readiness</h2>
          <SwitchAccountCommand agentId={next.agentId} />
        </section>
      {:else if stop.bookkeeping}
        <section class="card lead-mark">
          <!-- Here the checks sit beside or below the card, not above it. -->
          {#if offer}<MarkComplete offer={besideChecks(offer)} pending={marking} disabled={busy} changes={markChanges} error={markError} onmark={pressMarkComplete} />{:else if waiting}<MarkComplete {waiting} />{/if}
        </section>
      {:else}
      {#if stop.resumeOffered && stop.catchUp && !snapshot.liveControl && !(stop.case && (restart || stop.launchFailure || stop.startAgain || stop.carryOn))}<CatchUpOffer offer={stop.catchUp} where="stop" {activity} bind:ticked={catchUpTicked} disabled={busy} />{/if}
      {#if retryStage && stop.startAgain}
        <StartAgainCard {activity} requirementsStage work={stop.work} control={stop.startAgain} pending={restartPending === "start"} disabled={busy} reason={restartReason} onpress={() => restartAction("start")} />
      {/if}
      {#if stop.resumeOffered && stop.limit && limitCopy}
        <section class="card resume">
          <span class="eyebrow">Two ways to carry on</span>
          <ol>
            <li>
              <span class="number">1</span>
              <div class="step"><span class="step-title">{stop.limit.agentId === "codex" ? "Check Codex usage" : "Wait for the reset"}</span><p>{limitCopy.waitText}</p></div>
            </li>
            <li>
              <span class="number">2</span>
              <div class="step">
                <span class="step-title">Or switch to another {accountAgent} account now</span>
                <p>In another terminal, sign in with an account that has usage left, then press Resume. The session picks up on that account.</p>
                <SwitchAccountCommand agentId={next.agentId} />
              </div>
            </li>
          </ol>
          <LimitAccount limit={stop.limit} footnote={limitCopy.footnote} />
          <label class="note-field">
            <span class="note-label">Your reply to {accountAgent} <span class="optional">Optional</span></span>
            <textarea rows="3" placeholder={copy.notePlaceholder} maxlength={4000} bind:value={note}></textarea>
          </label>
          <p class="hint">{#if stop.newSession}Your reply goes to a new {accountAgent} session on this activity’s model, with the last recorded message and the work so far, since it never got a response.{:else}Your reply goes to the same {accountAgent} session, with its full history.{/if} It continues unattended unless your reply calls for an answer before proceeding or it needs a material decision. For a longer conversation, open the session in your terminal below. {isStage ? "Kiln checks the stage first; if its work is already done, your reply goes in as feedback before the next stage." : "Kiln checks completion first; if the work is already done, it continues without sending your reply."}</p>
          <div class="actions">
            <!-- The amber line never holds Resume (AC-LIMIT-03). -->
            <button type="button" class="button solid" class:busy={resuming} aria-busy={resuming} disabled={busy || !!snapshot.exit?.holds || billingHolds(snapshot, next.agentId, stop.phaseId)} onclick={pressResume}><Icon name="play" size={15} />{note.trim() ? "Send and resume" : "Resume"}</button>
            {#if atLimit}<span class="at-limit">{atLimit}</span>{/if}
          </div>
          {#if resuming}<BusyStatus text={stop.newSession ? `Checking the work, then starting a new ${accountAgent} session.` : `Checking the work, then reopening the ${accountAgent} session.`} />{/if}
          {#if resumeReason}<span class="reason">{resumeReason}</span>{/if}
        </section>
      {:else if stop.resumeOffered}
        {@render replyCard()}
      {/if}

      {#if onPreflight}
        {#if stop.startAgain}
          <section class="card pick">
            <span class="step-title">Start the preflight again</span>
            <p class="hint">Kiln starts a fresh preflight session, which changes nothing in the repository.</p>
            <div class="actions"><button type="button" class="button solid" class:busy={restartPending === "start"} aria-busy={restartPending === "start"} disabled={busy || !!restartPending || !stop.startAgain.available} onclick={() => restartAction("start")}>{restartPending === "start" ? "Starting…" : "Start the preflight again"}</button></div>
            {#if restartPending === "start"}<BusyStatus text="Launching a fresh preflight session." />{/if}
            {#if !stop.startAgain.available && stop.startAgain.reason}<span class="reason">{stop.startAgain.reason}</span>{/if}
            {#if restartReason}<span class="reason">{restartReason}</span>{/if}
          </section>
        {/if}
        {#if stop.resumeCommand}
          <section class="card pick">
            <span class="step-title">Open the preflight session in a terminal to work through an item with it:</span>
            <div class="block"><pre>{stop.resumeCommand}</pre><div class="actions"><CopyButton text={stop.resumeCommand} /></div></div>
            <p class="hint">When you're done there, press Check Preflight again.</p>
          </section>
        {/if}
      {:else if stop.accountCheckFailed}
        <!-- Nothing to finish by hand: what to try when the check keeps failing, closed until asked for (AC-ROUTE-05). -->
        <section class="card pick" data-account-help>
          <details>
            <summary><span class="chev"><Icon name="chevron" size={12} /></span>Still stuck? Three things to try</summary>
            <ol>
              <li><span class="number">1</span><div class="step"><span class="step-title">See if Claude Code answers</span><p>Run this in a terminal. If it takes more than a second or two, close some heavy work and press Check again.</p><div class="block"><pre>claude --version</pre><div class="actions"><CopyButton text="claude --version" /></div></div></div></li>
              <li><span class="number">2</span><div class="step"><span class="step-title">See who is signed in</span><p>Kiln needs a Pro or Max plan. To sign in again, run <span class="mono">claude auth login</span>.</p><div class="block"><pre>claude auth status</pre><div class="actions"><CopyButton text="claude auth status" /></div></div></div></li>
              <li><span class="number">3</span><div class="step"><span class="step-title">Restart Kiln</span><p>Press Exit Kiln, then start it again the way you did before. The run picks up where it stopped.</p></div></li>
            </ol>
          </details>
        </section>
      {:else}
      <section class="card pick">
        <span class="eyebrow">{stop.kind === "billing" ? "Continue this execution" : stop.resumeOffered ? "Or pick it up yourself" : "Pick it up yourself"}</span>
        {@render terminalSteps()}
      </section>
      {/if}
      {/if}
    </div>

    <div class="column-side">
      <aside class="card side">
        {#if !reasonsFirst}<span class="eyebrow">{copy.sideHeading}</span><CheckRows {snapshot} checks={reasonRows} changes={markChanges} accountCheckFailed={!!stop.accountCheckFailed} />{/if}
        {#if alsoRows.length}<span class="eyebrow">Also checked when Kiln stopped</span><CheckRows {snapshot} checks={alsoRows} changes={markChanges} accountCheckFailed={!!stop.accountCheckFailed} />{/if}
        <div class="again">
          <button type="button" class="button solid wide" class:busy={checkPressed} aria-busy={checkPressed} disabled={busy} onclick={pressCheckAgain}><Icon name="check-again" size={15} />Check again</button>
          <span class="checked">{checkedText}</span>
          {#if runsAll}<span class="checked">{runsAll}</span>{/if}
          {#if reason}<span class="reason">{reason}</span>{/if}
        </div>
        {#if copy.footnote}<p class="footnote">{copy.footnote}</p>{/if}
        {#if stop.bookkeeping}<!-- Mark complete leads the page instead. -->{:else if offer}<MarkComplete {offer} pending={marking} disabled={busy} changes={markChanges} error={markError} onmark={pressMarkComplete} />{:else if waiting}<MarkComplete {waiting} />{/if}
      </aside>
    </div>
  </div>
  {/if}
  {#if !embedded}
  <!-- Feedback is taken here too (Kiln Requirements Stages AC-TALK-02). -->
  {#if snapshot.requirements && !snapshot.requirements.beforePrd}<RequirementsFeedback {snapshot} connected={true} />{/if}
  <!-- Every stop, a preflight stop and one saved by Kiln 1.3.0 included: their own-controls rules cover session controls, and kiln model works there (Kiln Phase Model Tiers AC-PICK-03). -->
  <ModelChanges {snapshot} phaseId={snapshot.needsYou?.phaseId} {connected} />
  <DevelopmentDelivery {snapshot} {config} connected={connection?.connected ?? false} />
  <AccountsCard {snapshot} {connected} {now} />
  {/if}
</svelte:element>

{#snippet requests()}<RequestQuestions {snapshot} disabled={busy} />{/snippet}

{#snippet lastMessage(message: string, agent?: string)}
  <div class="message-block">
    <span class="eyebrow">Last message from {agent ?? ranOn}</span>
    <div class="final">{@html finalMessageHtml(message)}</div>
  </div>
{/snippet}

<!-- Today's reply card: Resume and an optional note, to the conversation Kiln can reopen. -->
{#snippet replyCard()}
        <section class="card resume">
          <span class="eyebrow">Let Kiln carry on</span>
          <div class="resume-head">
            <span class="step-title">Reply and continue in Kiln</span>
            <p>{copy.resumeText}</p>
          </div>
          <label class="note-field">
            <span class="note-label">Your reply to {accountAgent} <span class="optional">Optional</span></span>
            <textarea rows="3" placeholder={copy.notePlaceholder} maxlength={4000} bind:value={note}></textarea>
          </label>
          <p class="hint">{#if stop.newSession}Your reply goes to a new {accountAgent} session on this activity’s model, with the last recorded message and the work so far, since it never got a response.{:else}Your reply goes to the same {accountAgent} session, with its full history.{/if} It continues unattended unless your reply calls for an answer before proceeding or it needs a material decision. For a longer conversation, open the session in your terminal below. {isStage ? "Kiln checks the stage first; if its work is already done, your reply goes in as feedback before the next stage." : "Kiln checks completion first; if the work is already done, it continues without sending your reply."}</p>
          <div class="actions">
            <button type="button" class="button solid" class:busy={resuming} aria-busy={resuming} disabled={busy || !!snapshot.exit?.holds || billingHolds(snapshot, next.agentId, stop.phaseId)} onclick={pressResume}><Icon name="play" size={15} />{note.trim() ? "Send and resume" : "Resume"}</button>
            <span class="hint">Uses whichever {accountAgent} account is signed in now. Close the session first if you opened it in a terminal.</span>
          </div>
          {#if resuming}<BusyStatus text={stop.newSession ? `Checking the work, then starting a new ${accountAgent} session.` : `Checking the work, then reopening the ${accountAgent} session.`} />{/if}
          {#if resumeReason}<span class="reason">{resumeReason}</span>{/if}
        </section>
{/snippet}

<!-- The three steps for finishing the work by hand. -->
{#snippet terminalSteps()}
        <ol>
          {#each steps as step, index (step)}
            <li>
              <span class="number">{index + 1}</span>
              <div class="step">
                {#if step === "first" && copy.firstStep === "resume" && stop.resumeCommand}
                  <span class="step-title">Open the same {ranOn} session in a terminal</span>
                  <div class="block"><pre>{stop.resumeCommand}</pre><div class="actions"><CopyButton text={stop.resumeCommand} /><span class="hint">Full history, right where it stopped. Kiln stays out of it.</span></div></div>
                {:else if step === "first" && stop.terminalSpendingReason}<p>{stop.terminalSpendingReason}</p>
                {:else if step === "first"}
                  <span class="step-title">Start a fresh {next.agent} session in the {snapshot.feature.multiRepository ? "workspace" : "worktree"}</span>
                  {#if stop.limit}<p>{stop.limit.agentId === "codex" ? "Check usage in Codex before starting, or switch accounts." : "Start it after the reset, or after switching accounts."}</p><SwitchAccountCommand agentId={next.agentId} />{/if}
                  <div class="block">
                    <pre>{stop.freshSessionCommand}</pre>
                    <pre class="prompt">{stop.freshSessionPrompt}</pre>
                    <div class="actions"><CopyButton text={stop.freshSessionPrompt} label="Copy prompt" /><span class="hint">Points the new session at {stop.phaseId === PR_ID ? snapshot.developmentDelivery?.authorization.enabled ? "the remaining delivery finalization work" : "the pull request" : file ?? "the assigned audit"}.</span></div>
                  </div>
                {:else if step === "finish"}
                  <span class="step-title">{copy.finishTitle}</span>
                  <p><CodeText text={copy.finishText} /></p>
                {:else}
                  <span class="step-title">Come back and check again</span>
                  <p>{copy.checkAgainText}</p>
                {/if}
              </div>
            </li>
          {/each}
        </ol>
        {#if stop.limit && limitCopy && !stop.resumeOffered}
          <LimitAccount limit={stop.limit} footnote={limitCopy.footnote} />
          {#if atLimit}<span class="at-limit">{atLimit}</span>{/if}
        {/if}
        {#if copy.freshLink}
          <button type="button" class="fresh-link" onclick={copyFreshPrompt}>Session can’t be opened? <span>{showPrompt ? "Prompt copied" : "Copy a prompt for a fresh session instead"}</span></button>
          {#if showPrompt}<div class="block"><pre class="prompt">{stop.freshSessionPrompt}</pre><div class="actions"><CopyButton text={stop.freshSessionPrompt} label="Copy prompt" /></div></div>{/if}
        {/if}
{/snippet}

<style>
  .embedded { display: flex; flex-direction: column; gap: 20px; }
  .restart { display: flex; flex-direction: column; gap: 20px; max-width: 1120px; }
  /* Mark complete leads a bookkeeping stop in its own card, so it needs no rule above it. */
  .lead-mark :global(.mark-complete) { border-top: 0; padding-top: 0; }
  .peer-choices { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; }
  .embedded .peer-choices { grid-template-columns: 1fr; }
  @media(max-width: 680px) { .peer-choices { grid-template-columns: 1fr; } }
  .ended { border-color: rgba(230, 180, 80, 0.5); gap: 18px; }
  .loop-stop { max-width: 720px; }
  .after { margin: 0; font-size: 14.5px; color: var(--muted); line-height: 1.6; }
  .code { font-size: 14px; color: var(--text); overflow-wrap: anywhere; }
  .loop-stop .again { align-items: flex-start; }
  .headline { display: flex; flex-direction: column; gap: 8px; }
  h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(30px, 3.6vw, 40px); line-height: 1.1; color: var(--text); }
  .line { margin: 0; font-size: 15.5px; color: var(--muted); line-height: 1.6; text-wrap: pretty; }
  .line strong { color: var(--text); font-weight: 600; }
  .failure { margin: 0; color: var(--amber); font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
  .excerpt-note { margin: 0; color: var(--dim); font-size: 12.5px; }
  .facts { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12.5px; color: var(--dim); }
  .message-block { display: flex; flex-direction: column; gap: 10px; }
  /* The mockup's 72ch, as Inter's "0" measures it; with the bundled subset fonts `ch` falls back to 0.5em. */
  .final { font-size: 15px; color: var(--muted); line-height: 1.65; display: flex; flex-direction: column; gap: 10px; max-width: 45.4em; overflow-wrap: anywhere; }
  .final :global(p), .final :global(ul), .final :global(ol), .final :global(pre), .final :global(blockquote), .final :global(h1), .final :global(h2), .final :global(h3), .final :global(h4) { margin: 0; }
  .final :global(ul), .final :global(ol) { padding-left: 1.4em; }
  .final :global(h1), .final :global(h2), .final :global(h3), .final :global(h4) { font-size: 15px; font-weight: 600; color: var(--text); }
  .final :global(strong) { color: var(--text); font-weight: 600; }
  .final :global(code) { font-family: var(--mono); font-size: 0.88em; color: var(--text); }
  .final :global(pre) { white-space: pre-wrap; background: var(--deep); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; }
  .lines { font-size: 12.5px; line-height: 1.75; display: grid; grid-template-columns: minmax(70px, max-content) 66px minmax(0, 1fr); gap: 2px 12px; background: var(--deep); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
  .arrow-link { display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 600; color: var(--red); text-decoration: none; align-self: flex-start; }
  .resume { gap: 18px; }
  .resume-head { display: flex; flex-direction: column; gap: 8px; }
  .resume-head p { margin: 0; font-size: 14.5px; color: var(--muted); line-height: 1.6; text-wrap: pretty; }
  .note-field { display: flex; flex-direction: column; gap: 8px; }
  .note-label { font-size: 13.5px; color: var(--muted); }
  .optional { color: var(--dim); }
  textarea { width: 100%; box-sizing: border-box; resize: vertical; font-family: var(--sans); font-size: 14.5px; line-height: 1.6; color: var(--text); background: var(--deep); border: 1px solid var(--line-stronger); border-radius: 12px; padding: 12px 14px; }
  textarea::placeholder { color: var(--dim); }
  .pick { gap: 18px; }
  .pick summary { list-style: none; display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 14.5px; font-weight: 600; color: var(--muted); }
  .pick summary::-webkit-details-marker { display: none; }
  .chev { display: inline-flex; transition: transform 150ms; }
  .pick details[open] .chev { transform: rotate(90deg); }
  .pick details[open] summary { margin-bottom: 22px; }
  .pick details .fresh-link { margin-top: 18px; }
  ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 26px; }
  ol > li { display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: 0 16px; }
  .number { width: 36px; height: 36px; border-radius: 999px; border: 1px solid var(--line-stronger); display: inline-flex; align-items: center; justify-content: center; font-family: var(--serif); font-size: 20px; color: var(--text); box-sizing: border-box; }
  .step { display: flex; flex-direction: column; gap: 12px; padding-top: 5px; min-width: 0; }
  .step-title { font-size: 16px; font-weight: 600; color: var(--text); }
  .step p { margin: 0; font-size: 14.5px; color: var(--muted); line-height: 1.6; text-wrap: pretty; }
  .block { display: flex; flex-direction: column; gap: 10px; }
  pre { margin: 0; white-space: pre-wrap; font-family: var(--mono); font-size: 13px; line-height: 1.7; color: var(--text); background: var(--deep); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; overflow-wrap: anywhere; }
  pre.prompt { font-size: 12.5px; color: var(--muted); max-height: 22em; overflow-y: auto; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
  .hint { font-size: 13px; color: var(--dim); }
  .resume > p.hint { margin: 0; line-height: 1.6; }
  .at-limit { font-size: 13px; color: var(--amber); }
  .fresh-link { font: inherit; font-size: 13px; color: var(--dim); background: none; border: 0; padding: 0; cursor: pointer; text-align: left; align-self: flex-start; }
  .fresh-link span { color: var(--red); font-weight: 600; }
  .side { gap: 18px; }
  .why { display: flex; flex-direction: column; gap: 10px; }
  .again { display: flex; flex-direction: column; gap: 10px; }
  .checked { font-size: 12.5px; color: var(--dim); }
  .reason { font-size: 12.5px; color: var(--amber); }
  .footnote { margin: 0; font-size: 12.5px; color: var(--dim); line-height: 1.6; text-wrap: pretty; }
</style>
