<script lang="ts">
  // What a paused card holds (Kiln Follow Your Run UI AC-PAUSE-03, AC-STOP-02; Kiln Pause Now, "The
  // Paused Page"). Below a planned-for-you note, in order of precedence: the choice to go on when Resume
  // found the work already complete; uncertain messages to acknowledge; when the conversation can't be
  // reopened, a reply to a new session; otherwise the note, Resume and the session. Above them all stands
  // what the person needs to know of the work (AC-KEEP-01). The command that
  // carries it on in a terminal stands under all but the first two. Once going on found the work isn't
  // done, Check again and going on without a fix stand last (Kiln Pause Now AC-PAUSE-06).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { pausedSentence } from "../../../src/live/pause-now.js";
  import { activityAgent, shortAgentName } from "../lib/agents.js";
  import { feedbackOf, type PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import { phaseName } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import type { StopActions } from "../lib/stop-actions.svelte.js";
  import { viewContext } from "../lib/view-context.js";
  import { workspaceNote } from "../lib/workspace.js";
  import AlreadyComplete from "./AlreadyComplete.svelte";
  import AttendedCard from "./AttendedCard.svelte";
  import BusyStatus from "./BusyStatus.svelte";
  import CarryOnCard from "./CarryOnCard.svelte";
  import CheckAgain from "./CheckAgain.svelte";
  import GoOnAnyway from "./GoOnAnyway.svelte";
  import Icon from "./Icon.svelte";
  import LiveMessages from "./LiveMessages.svelte";
  import RequestQuestions from "./RequestQuestions.svelte";
  import Shortened from "./Shortened.svelte";
  import StopNotes from "./StopNotes.svelte";
  import TerminalWays from "./TerminalWays.svelte";
  import UnsentReplies from "./UnsentReplies.svelte";

  let { snapshot, card, page, actions, now, reading = false }: { snapshot: Snapshot; card: WorkCardView; page: PhaseRecoveryPage; actions: StopActions; now: number; reading?: boolean } = $props();
  const { config, router, connection } = viewContext();
  const stop = $derived(snapshot.needsYou!);
  const live = $derived(snapshot.liveControl!);
  const pauseNow = $derived(live.pauseNow!);
  const name = $derived(phaseName(card.key, snapshot));
  const cardName = $derived(/^Phase /.test(live.label) ? live.label : live.label.charAt(0).toLowerCase() + live.label.slice(1));
  // The session that ran, else the activity's own agent; Resume launches on the activity's (Kiln Phase Model Tiers AC-AGENTS-04).
  const nextAgent = $derived(activityAgent(snapshot, stop.phaseId));
  const agent = $derived(stop.agent ?? nextAgent.agent);
  // A session that never got a response is replaced by a new one on the activity's agent, so the note and status name that agent.
  const noteAgent = $derived(shortAgentName(stop.newSession ? nextAgent.agent : agent));
  const resumeStatus = $derived(stop.newSession ? `Checking the work, then starting a new ${nextAgent.agent} session.` : `Checking the work, then reopening the ${agent} conversation.`);
  const connected = $derived(connection?.connected ?? false);
  const heldCarryOn = $derived(!!live.takeover?.history && !!stop.carryOn && !!stop.reopen);
  // Which of the precedence list applies, each replacing what follows it.
  const shown = $derived(page.choice ? "choice" : stop.sessionId && live.reviewRequired?.length ? "review" : heldCarryOn ? "carry" : "card");
  const terminalInUse = $derived(pauseNow.obstacle?.code === "terminal_in_use");
  const terminalAgent = $derived(pauseNow.agent === "Antigravity" ? "Antigravity CLI" : pauseNow.agent ?? "Claude");
  const outputLink = $derived(phasePath(config.base, card.key));
  const work = $derived(stop.workspace ? workspaceNote(stop.workspace, `Phase ${stop.phaseId}`, snapshot.feature.multiRepository) : undefined);
  const resuming = $derived(page.pending === "resume" || page.pending === "reply");
</script>

<div class="paused-hold">
  {#if stop.attended !== undefined}<AttendedCard text={stop.attended} />{/if}
  <StopNotes {snapshot} {card} {work} />
  <UnsentReplies {snapshot} {page} {actions} {name} />
  {#if shown === "choice"}
    <AlreadyComplete {snapshot} {page} {actions} name={live.label} />
  {:else if shown === "review"}
    <div class="frameless"><LiveMessages sessionId={stop.sessionId!} {connected} view={live} review /></div>
    <p>Review each uncertain message in the conversation before resuming {name}. Acknowledgement alone keeps the execution held.</p>
    <RequestQuestions {snapshot} />
  {:else}
    <!-- The messages it never got, said on the session's page where they were sent. -->
    {#if stop.sessionId && !reading}<div class="frameless"><LiveMessages sessionId={stop.sessionId} {connected} view={live} /></div>{/if}
    <div class="told"><Shortened text={pausedSentence(pauseNow)} lines={3} /></div>
    {#if pauseNow.lastSaid && !card.said}<div class="told last">Last thing {pauseNow.agent ?? "Claude"} said: <Shortened text={`“${pauseNow.lastSaid}”`} lines={3} /></div>{/if}
    {#if pauseNow.obstacle && !terminalInUse}<p class="warning" role="status">{pauseNow.obstacle.reason}</p>{/if}
    <RequestQuestions {snapshot} />
    {#if shown === "carry" && stop.carryOn && stop.reopen}
      <p>Exit {agent} first if it is open on this conversation. While it is, or while work the paused session started is still running, Kiln can’t go on with it, and says why.</p>
      <div class="frameless"><CarryOnCard unique {agent} activity={cardName} work={stop.work} reopen={stop.reopen} control={stop.carryOn} bind:draft={page.draft} pending={page.pending === "carry"} checking={page.pending === "reopen"} disabled={actions.carryBlocked} reason={page.feedback} onpress={actions.carry} oncheck={actions.reopenCheck} /></div>
    {:else}
      <div class="ways">
        <textarea rows="1" maxlength="4000" aria-label="Note for {noteAgent} (optional)" placeholder="Add a note for when it resumes, if you want to" bind:value={page.draft} disabled={!connected}></textarea>
        {#if stop.newSession}<p>Resume starts a new {nextAgent.agent} session on this activity’s model, since it never got a response.</p>{/if}
        {#if page.unsent && page.draft && !page.pending}<p class="warning">Your note has not been sent.</p>{/if}
        <div class="actions">
          <button type="button" class="button solid" class:busy={resuming} aria-busy={resuming} disabled={actions.resumeBlocked} onclick={actions.resume}>Resume {name}</button>
          {#if stop.sessionId && !reading}<a class="button" href={outputLink} onclick={event => routedClick(event, router, outputLink)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
        </div>
        {#if page.feedback && page.feedbackFrom !== "verify" && page.feedbackFrom !== "mark"}<p class="warning" role="status">{page.feedback}</p>{/if}
        {#if resuming}<BusyStatus text={resumeStatus} />{/if}
      </div>
    {/if}
  {/if}
  {#if shown !== "choice"}
    <TerminalWays answer={card.terminal} after={terminalInUse ? `${terminalAgent} is open on this conversation; exit it, then press Resume.` : undefined}>
      {#if card.terminal?.kind === "reopens"}
        <details><summary>When you’re done there</summary>
          <p>Exit {terminalAgent}, then press <strong>Resume</strong>. If you finished {name} there, Kiln sees that and offers to move on instead.{#if pauseNow.agent === "Cursor"}{" "}Kiln waits for a Cursor terminal it can see on this conversation; one opened another way may not be seen, so exit it first.{/if}</p>
          <p>Changed the plan? Ask {pauseNow.agent ?? "Claude"} to record those decisions in the requirements before you exit. No special handoff phrase is needed.</p></details>
      {/if}
    </TerminalWays>
  {/if}
  {#if card.stop && shown === "card"}
    <CheckAgain {snapshot} found={card.stop} {page} {actions} {now} name={cardName} />
    {#if actions.offer}<GoOnAnyway offer={actions.offer} pending={page.pending === "mark"} disabled={actions.busy} changes={page.markChanges} problem={page.markError ?? feedbackOf(page, card.stop, "mark")} onconfirm={actions.goOn} oncancel={() => { delete page.markChanges; delete page.markError; }} />{#if work}<p>{work.marking}</p>{/if}{/if}
  {/if}
  {#if shown !== "card" && stop.sessionId && !reading}<a class="button" href={outputLink} onclick={event => routedClick(event, router, outputLink)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
</div>

<style>
  .paused-hold, .ways { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .ways { gap: 12px; }
  p { margin: 0; color: var(--muted); line-height: 1.6; font-size: 14px; overflow-wrap: anywhere; }
  strong { color: var(--text); }
  .told { color: var(--muted); line-height: 1.6; font-size: 14px; }
  .last :global(.short) { color: var(--text); }
  /* On a phone a message shows in full. */
  @media (max-width: 640px) { .last :global(.short) { display: block; overflow: visible; } }
  textarea { width: 100%; box-sizing: border-box; min-height: 44px; background: var(--field); color: var(--text); font: inherit; font-size: 14px; line-height: 22px; border: 1px solid var(--line-stronger); border-radius: 22px; padding: 10px 16px; resize: none; field-sizing: content; max-height: 320px; }
  textarea::placeholder { color: var(--dim); opacity: 1; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .actions a.button { flex: 1 1 auto; justify-content: center; }
  .button { white-space: normal; }
  details { font-size: 13.5px; color: var(--muted); } summary { cursor: pointer; text-decoration: underline; text-underline-offset: 3px; } details p { margin-top: 8px; }
  .warning { color: var(--amber); }
  /* These have a card of their own elsewhere; here they stand in the work's. */
  .frameless :global(.card) { padding: 0; border: 0; background: none; box-shadow: none; }
  .frameless :global(h2) { font-size: 16px; }
</style>
