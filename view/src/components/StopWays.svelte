<script lang="ts">
  // The ways on from a stop, on its work's card (Kiln Follow Your Run UI AC-STOP-01, AC-STOP-02,
  // AC-WAIVE-01): Resume, with or without a reply, then the terminal command with Check again beside it,
  // and going on without a fix once a check the person asked for still finds something missing. Above
  // them stands what else the person needs to know or answer first (AC-KEEP-01); below them, any other
  // choice this stop offers.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { activityAgent, choiceSourceLine, shortAgentName } from "../lib/agents.js";
  import { locateRepository } from "../lib/api.js";
  import { feedbackOf, type PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import { activityInSentence, capitalized } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import type { StopActions } from "../lib/stop-actions.svelte.js";
  import { atLimitLine } from "../lib/usage-limit.js";
  import { viewContext } from "../lib/view-context.js";
  import { workspaceNote } from "../lib/workspace.js";
  import AlreadyComplete from "./AlreadyComplete.svelte";
  import BusyStatus from "./BusyStatus.svelte";
  import CarryOnCard from "./CarryOnCard.svelte";
  import CatchUpOffer from "./CatchUpOffer.svelte";
  import CheckAgain from "./CheckAgain.svelte";
  import GoOnAnyway from "./GoOnAnyway.svelte";
  import Icon from "./Icon.svelte";
  import LiveMessages from "./LiveMessages.svelte";
  import PersonItems from "./PersonItems.svelte";
  import RefusedActions from "./RefusedActions.svelte";
  import RepositoryQuestion from "./RepositoryQuestion.svelte";
  import RequestQuestions from "./RequestQuestions.svelte";
  import StartAgainCard from "./StartAgainCard.svelte";
  import StopHelp from "./StopHelp.svelte";
  import TerminalWays from "./TerminalWays.svelte";

  // `snapshot` as this work sees it, so `needsYou` is its own stop. `reading`: the card is on the session's own page, which the link would lead to.
  let { snapshot, card, page, actions, connected, now, reading = false }: { snapshot: Snapshot; card: WorkCardView & { stop: NonNullable<WorkCardView["stop"]> }; page: PhaseRecoveryPage; actions: StopActions; connected: boolean; now: number; reading?: boolean } = $props();
  const { config, router } = viewContext();
  const stop = $derived(snapshot.needsYou!);
  const found = $derived(card.stop);
  const nowDate = $derived(new Date(now));
  const inSentence = $derived(activityInSentence(stop.phaseId, snapshot));
  const name = $derived(capitalized(inSentence));
  // What Resume launches on; the session that ran is `stop.agent`.
  const next = $derived(activityAgent(snapshot, stop.phaseId));
  const agent = $derived(stop.agent ?? next.agent);
  const said = $derived(shortAgentName(stop.newSession ? next.agent : agent));
  const path = $derived(phasePath(config.base, card.key));
  const preflight = $derived(card.kind === "preflight");
  const typed = $derived(!!page.draft.trim());
  const resuming = $derived(page.pending === "resume" || page.pending === "reply");
  const atLimit = $derived(stop.limit ? atLimitLine(stop.limit, nowDate) : undefined);
  const work = $derived(stop.workspace ? workspaceNote(stop.workspace, `Phase ${stop.phaseId}`, snapshot.feature.multiRepository) : undefined);
  // A repository Kiln couldn't place, named by the plan rather than asked for by a session.
  const places = $derived(stop.kind === "plan" ? (stop.locate ?? []).filter(question => question.phaseFile !== undefined) : []);
  const failing = $derived(stop.checks.filter(check => !check.passed).flatMap(check => check.facts).length);
  const feedback = (...from: PhaseRecoveryPage["feedbackFrom"][]) => feedbackOf(page, found, ...from);
  /** What to do once the terminal's work is done (Kiln Needs You Handoff AC-RESUME-02). */
  const after = $derived(card.terminal?.kind !== "reopens" ? undefined
    : `Exit ${shortAgentName(agent)} there before you press ${[...(found.resume ? ["Resume"] : []), ...(found.checkAgain ? ["Check again"] : [])].join(" or ")}.${preflight ? "" : " If you changed the plan, ask it to record that in the requirements first; no special handoff phrase is needed."}`);
  async function place(repository: string, folder: string) {
    const answer = await locateRepository(config, repository, folder);
    return answer.ok ? { ok: true } : { ok: false, reason: answer.reason };
  }
</script>

{#snippet goOn(lead: boolean)}
  {#if actions.offer}<GoOnAnyway offer={actions.offer} pending={page.pending === "mark"} disabled={actions.busy} changes={page.markChanges} problem={page.markError ?? feedback("mark")} {lead} onconfirm={actions.goOn} oncancel={() => { delete page.markChanges; delete page.markError; }} />{/if}
{/snippet}

<div class="ways" data-stop-ways>
  {#if stop.choiceSource && !found.items}<p class="quiet" data-choice-source>{choiceSourceLine(stop.choiceSource, stop)}</p>{/if}
  {#if card.kind !== "phase"}<PersonItems {snapshot} />{/if}
  {#if !stop.preflight}<RefusedActions actions={stop.refusedActions} />{/if}
  {#if work}<p class="quiet" data-own-place>{work.line}</p>{/if}
  {#if stop.work && "unknown" in stop.work}<p class="problem" role="status">{stop.work.unknown}</p>{/if}
  {#if actions.stillHeld && !actions.heldCarryOn}<p class="problem" role="status" data-still-held>{snapshot.liveControl?.takeover?.reason}</p>{/if}
  {#if snapshot.unsentReplies?.length}
    <section class="unsent" aria-label="Replies that were not sent">
      <h3>Replies that were not sent</h3>
      <p class="quiet">Kiln kept them because {inSentence} was already complete. Going on leaves them unsent.</p>
      {#each snapshot.unsentReplies as reply (reply.id)}<pre>{reply.text}</pre>{/each}
      {#if !page.choice && stop.phaseRecovery}<button type="button" class="button" class:busy={page.pending === "advance"} aria-busy={page.pending === "advance"} disabled={actions.busy} onclick={actions.advance}>Go on without sending them</button>{/if}
    </section>
  {/if}
  {#if stop.sessionId && snapshot.liveControl}<div class="frameless"><LiveMessages sessionId={stop.sessionId} {connected} view={snapshot.liveControl} review /></div>{/if}
  {#each places as question (question.repository)}
    {#key question.kind + question.checkouts.length}<RepositoryQuestion {question} disabled={actions.busy} onanswer={(folder) => place(question.repository, folder)} />{/key}
  {/each}
  {#if places.length}<p class="quiet">{#if places.length === 1 && failing === 1}Kiln then adds it to the workspace and starts phase {stop.phaseId}. Or clone it where the search reaches, and press Check again.{:else}Or clone {places.length === 1 ? "it" : "them"} where the search reaches, and press Check again. Phase {stop.phaseId} starts once nothing else holds this stop.{/if}</p>{/if}
  <RequestQuestions {snapshot} disabled={actions.busy} />

  {#if page.choice && stop.phaseRecovery}
    <AlreadyComplete {snapshot} {page} {actions} {name} />
  {:else}
    {#if stop.bookkeeping}{@render goOn(true)}{/if}
    {#if actions.offersCatchUp && (found.resume || stop.startAgain || stop.carryOn)}<CatchUpOffer offer={stop.catchUp!} where="stop" activity={inSentence} bind:ticked={actions.catchUp} disabled={actions.busy} />{/if}
    {#if found.resume}
      <div class="reply">
        <textarea class="field" rows="1" maxlength="4000" aria-label="Your reply to {said}" placeholder="Reply to {said}, if you want to" bind:value={page.draft} disabled={!connected}></textarea>
        {#if typed || stop.newSession}<p class="quiet">{stop.newSession ? `${typed ? "Your reply" : "Resume"} goes to a new ${said} session on this activity’s model, since it never got a response.` : `Your reply goes to the same ${said} session, with its full history.`}</p>{/if}
        {#if page.unsent && page.draft && !page.pending}<p class="problem">Your reply has not been sent.</p>{/if}
        <div class="row"><button type="button" class="button solid" class:busy={resuming} aria-busy={resuming} disabled={actions.resumeBlocked} data-resume onclick={actions.resume}>{typed ? "Send and resume" : "Resume"}</button>
          {#if atLimit}<span class="problem">{atLimit}</span>{/if}</div>
        {#if resuming}<BusyStatus text={stop.newSession ? `Checking the work, then starting a new ${next.agent} session.` : `Checking the work, then reopening the ${agent} conversation.`} />{/if}
        {#if feedback("resume", "reply")}<p class="problem" role="status">{feedback("resume", "reply")}</p>{/if}
      </div>
    {:else if stop.resumeError}<p class="quiet">{stop.resumeError}</p>{/if}

    <TerminalWays answer={card.terminal} {after} />

    <!-- While a hold stands on work whose conversation is gone, Kiln refuses both until the carry-on ends it (Kiln Run Restart AC-CARRY-06). -->
    {#if found.checkAgain && !actions.heldCarryOn}
      <CheckAgain {snapshot} {found} {page} {actions} {now} name={inSentence} solid={!found.resume && !stop.bookkeeping}>
        {#if card.session && !reading}<a class="button read" href={path} onclick={(event) => routedClick(event, router, path)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
      </CheckAgain>
    {:else if card.session && !reading}<div class="row"><a class="button read" href={path} onclick={(event) => routedClick(event, router, path)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a></div>{/if}
    {#if !stop.bookkeeping && !actions.heldCarryOn}{@render goOn(false)}{/if}
    {#if work && actions.offer}<p class="quiet">{work.marking}</p>{/if}

    {#if stop.startAgain && preflight}
      <div class="other">
        <h3>Or start the preflight again</h3><p class="quiet">Kiln starts a fresh preflight session, which changes nothing in the repository.</p>
        <button type="button" class="button" class:busy={page.pending === "start"} aria-busy={page.pending === "start"} disabled={actions.busy || !stop.startAgain.available} onclick={actions.startAgain}>{page.pending === "start" ? "Starting…" : "Start the preflight again"}</button>
        {#if page.pending === "start"}<BusyStatus text="Launching a fresh preflight session." />{/if}
        {#if !stop.startAgain.available && stop.startAgain.reason}<p class="problem">{stop.startAgain.reason}</p>{/if}
        {#if feedback("start")}<p class="problem" role="status">{feedback("start")}</p>{/if}
      </div>
    {:else if stop.startAgain}
      <div class="other frameless"><StartAgainCard activity={card.kind === "stage" ? "the requirements stage" : inSentence} requirementsStage={card.kind === "stage"} work={stop.work} control={stop.startAgain} pending={page.pending === "start"} disabled={actions.busy} reason={feedback("start")} onpress={actions.startAgain} /></div>
    {:else if stop.carryOn && stop.reopen}
      <div class="other frameless"><CarryOnCard unique {agent} activity={inSentence} work={stop.work} reopen={stop.reopen} control={stop.carryOn} bind:draft={page.draft} pending={page.pending === "carry"} checking={page.pending === "reopen"} disabled={actions.carryBlocked} reason={feedback("carry", "reopen")} onpress={actions.carry} oncheck={actions.reopenCheck} /></div>
    {/if}
    {#if stop.accountCheckFailed}<StopHelp />{/if}
  {/if}
</div>

<style>
  .ways, .reply, .unsent, .other { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .reply, .unsent, .other { gap: 8px; }
  .other { border-top: 1px solid var(--line); padding-top: 14px; }
  /* These have a card of their own elsewhere; here they stand in the work's. */
  .frameless :global(.card) { padding: 0; border: 0; background: none; box-shadow: none; }
  .frameless :global(h2) { font-size: 16px; }
  .field { width: 100%; box-sizing: border-box; min-height: 44px; max-height: 320px; padding: 10px 16px; border-radius: 22px; border: 1px solid var(--line-stronger); background: var(--field); color: var(--text); font: inherit; font-size: 14px; line-height: 22px; resize: none; field-sizing: content; }
  .field::placeholder { color: var(--dim); opacity: 1; }
  .field:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .read { flex: 1 1 auto; justify-content: center; }
  h3 { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.45; color: var(--text); }
  .quiet, .problem { margin: 0; font-size: 13px; line-height: 1.55; color: var(--dim); overflow-wrap: anywhere; }
  .problem { color: var(--amber); }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.6 var(--mono); padding: 10px 12px; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; }
  .unsent .button, .other > .button { align-self: flex-start; }
</style>
