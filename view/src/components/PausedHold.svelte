<script lang="ts">
  // What a paused card holds (Kiln Follow Your Run UI AC-PAUSE-03; Kiln Pause Now, "The Paused
  // Page"). Below a planned-for-you card, in order of precedence: uncertain messages to acknowledge;
  // when the conversation can't be reopened, the carry-on and fresh-terminal cards; otherwise the note,
  // Resume, the session, and the command that carries it on in a terminal. No checks, Check again or Mark complete here: when Resume
  // finds the work already complete, the existing recovery page takes over with its advance choice.
  import { sameRecoveryTarget } from "../../../src/engine/phase-recovery.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { pausedSentence } from "../../../src/live/pause-now.js";
  import AttendedCard from "./AttendedCard.svelte";
  import { activityAgent, billingHolds, shortAgentName } from "../lib/agents.js";
  import BusyStatus from "./BusyStatus.svelte";
  import CarryOnCard from "./CarryOnCard.svelte";
  import CopyButton from "./CopyButton.svelte";
  import FreshTerminalCard from "./FreshTerminalCard.svelte";
  import Icon from "./Icon.svelte";
  import LiveMessages from "./LiveMessages.svelte";
  import RequestQuestions from "./RequestQuestions.svelte";
  import TerminalCommand from "./TerminalCommand.svelte";
  import { carryOn, reopenCheckAgain } from "../lib/api.js";
  import { resumePaused, type PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import { phaseName, shortQuote } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { viewContext } from "../lib/view-context.js";

  let { snapshot, now, page }: { snapshot: Snapshot; now: number; page: PhaseRecoveryPage } = $props();
  const { config, router, connection } = viewContext();
  // Ids stay unique with a card for each paused phase on one page.
  const uid = $props.id();
  const noteId = `${uid}-paused-note`;
  const stop = $derived(snapshot.needsYou!);
  const recovery = $derived(stop.phaseRecovery!);
  const live = $derived(snapshot.liveControl!);
  const pauseNow = $derived(live.pauseNow!);
  const id = $derived(pauseNow.activityKey);
  const name = $derived(phaseName(id, snapshot));
  // The carry-on and fresh-terminal cards keep today's labels ("Send reply & continue Phase 1"), as on the takeover page.
  // The card shows its agent's last message in full, so it isn't quoted here as well.
  const said = $derived(!!snapshot.work?.find(card => card.key === stop.phaseId)?.said);
  const cardName = $derived(/^Phase /.test(live.label) ? live.label : live.label.charAt(0).toLowerCase() + live.label.slice(1));
  // The session that ran, else the activity's own agent; Resume launches on the activity's (Kiln Phase Model Tiers AC-AGENTS-04).
  const nextAgent = $derived(activityAgent(snapshot, stop.phaseId));
  const agent = $derived(stop.agent ?? nextAgent.agent);
  // A session that never got a response is replaced by a new one on the activity's agent, so the note and status name that agent.
  const noteAgent = $derived(shortAgentName(stop.newSession ? nextAgent.agent : agent));
  const resumeStatus = $derived(stop.newSession ? `Checking the work, then starting a new ${nextAgent.agent} session.` : `Checking the work, then reopening the ${agent} conversation.`);
  const connected = $derived(connection?.connected ?? false);
  const reviewing = $derived(!!stop.sessionId && !!live.reviewRequired?.length);
  const heldCarryOn = $derived(!!live.takeover?.history && !!stop.carryOn && !!stop.reopen);
  // Which of the precedence list applies (technical design "The Paused Page"), each replacing what follows it.
  const shown = $derived(reviewing ? "review" : heldCarryOn ? "carry" : "card");
  const busy = $derived(!!page.pending || !!stop.checking || !connected || !!live.reviewRequired?.length);
  const resumeBlocked = $derived(busy || billingHolds(snapshot, nextAgent.agentId, stop.phaseId));
  const terminalInUse = $derived(pauseNow.obstacle?.code === "terminal_in_use");
  const terminalAgent = $derived(pauseNow.agent === "Antigravity" ? "Antigravity CLI" : pauseNow.agent ?? "Claude");
  const outputLink = $derived(phasePath(config.base, id));
  // A session's request for a repository sits below the paused facts and above the ways to resolve the stop (find repositories anywhere AC-SEE-05).
  const asks = $derived((stop.locate ?? []).some((question) => question.phaseFile === undefined));

  async function resume() {
    if (!resumeBlocked) await resumePaused(config, page, recovery.target, () => snapshot.needsYou?.phaseRecovery?.target);
  }

  /** The carry-on card's Send reply & continue and Check again (run restart AC-CARRY-06). */
  async function restartAction(action: "carry" | "reopen") {
    if (page.pending || !connected) return;
    const target = recovery.target;
    const state = page;
    state.pending = action; state.feedback = undefined;
    const answer = action === "carry" ? await carryOn(config, { ...(state.draft.trim() ? { note: state.draft } : {}), target: target.live ?? target }) : await reopenCheckAgain(config);
    state.pending = undefined;
    if (!sameRecoveryTarget(snapshot.needsYou?.phaseRecovery?.target, target)) return;
    if (!answer.ok) { state.feedback = answer.reason; state.unsent = !!state.draft; return; }
    if (answer.outcome === "already_complete") { state.choice = true; state.unsent = !!state.draft; }
  }
</script>

<div class="paused-hold embedded">
  {#if stop.attended !== undefined}<AttendedCard text={stop.attended} />{/if}
  {#if shown === "review"}
    <section class="card" aria-label="Messages to review">
      <LiveMessages sessionId={stop.sessionId!} {connected} view={live} review />
      <p>Review each uncertain message in the conversation before resuming {name}. Acknowledgement alone keeps the execution held.</p>
    </section>
  {:else if shown === "carry" && stop.carryOn && stop.reopen}
    <RequestQuestions {snapshot} />
    <h2>How would you like to resolve this?</h2>
    <p>Exit {agent} first if it is open on this conversation. While it is, or while work the paused session started is still running, neither choice below is available, and Kiln says why.</p>
    <div class="peer-choices">
      <CarryOnCard unique {agent} activity={cardName} work={stop.work} reopen={stop.reopen} control={stop.carryOn} bind:draft={page.draft} pending={page.pending === "carry"} checking={page.pending === "reopen"} disabled={!connected || !!page.pending} reason={page.feedback} onpress={() => restartAction("carry")} oncheck={() => restartAction("reopen")} />
      {#if stop.terminalSpendingReason}<p>{stop.terminalSpendingReason}</p>{:else}<FreshTerminalCard agent={nextAgent.agent} activity={cardName} command={stop.freshSessionCommand} prompt={stop.freshSessionPrompt} held blocked={live.takeover?.carryOnObstacle} />{/if}
    </div>
  {:else}
    <section class="card paused-card" aria-label="Paused partway">
      <!-- On a card, the card's own heading names the phase. -->
      <p>{pausedSentence(pauseNow)}{#if pauseNow.lastSaid && !said}{" "}Last thing {pauseNow.agent ?? "Claude"} said: <em>“{shortQuote(pauseNow.lastSaid)}”</em>{/if}</p>
      {#if pauseNow.obstacle && !terminalInUse}<p class="warning" role="status">{pauseNow.obstacle.reason}</p>{/if}
      {#if !asks}{@render ways(false)}{/if}
    </section>
    {#if asks}
      <RequestQuestions {snapshot} />
      <section class="card paused-card" aria-label="Ways to resolve the stop">{@render ways(true)}</section>
    {/if}
  {/if}
  {#if shown === "review"}<RequestQuestions {snapshot} />{/if}
  {#if shown !== "card" && stop.sessionId}<a class="output" href={outputLink} onclick={event => routedClick(event, router, outputLink)}>Full session output{#if stop.outputLineCount !== undefined}{" "}· {stop.outputLineCount} lines{/if}</a>{/if}
</div>

{#snippet ways(alone: boolean)}
  <div class="ways" class:alone>
    <label class="hidden" for={noteId}>Note for {noteAgent} (optional)</label>
    <textarea id={noteId} rows="1" maxlength="4000" placeholder="Add a note for when it resumes, if you want to" bind:value={page.draft}></textarea>
    {#if stop.newSession}<p>Resume starts a new {nextAgent.agent} session on this activity’s model, since it never got a response.</p>{/if}
    {#if page.unsent && page.draft}<p class="warning">Your note has not been sent.</p>{/if}
    <div class="actions">
      <button type="button" class="button solid" class:busy={page.pending === "resume" || page.pending === "reply"} aria-busy={page.pending === "resume" || page.pending === "reply"} disabled={resumeBlocked} onclick={resume}>Resume {name}</button>
      {#if stop.sessionId}<a class="button" href={outputLink} onclick={event => routedClick(event, router, outputLink)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
    </div>
    {#if page.feedback}<p class="warning" role="status">{page.feedback}</p>{/if}
    {#if page.pending === "resume" || page.pending === "reply"}<BusyStatus text={resumeStatus} />{/if}
  </div>
  <section class="terminal" aria-label="Carry it on in a terminal">
    <h3>Or carry it on in a terminal, then resume</h3>
    <!-- An activity that never got a response has no conversation to reopen, so its command starts a fresh session. -->
    {#if stop.resumeCommand || stop.newSession && stop.freshSessionCommand}<TerminalCommand command={stop.resumeCommand ?? stop.freshSessionCommand} label="Copy the command" />{/if}
    {#if terminalInUse}<p>{terminalAgent} is open on this conversation; exit it, then press Resume.</p>{/if}
    {#if stop.terminalSpendingReason}<p>{stop.terminalSpendingReason}</p>
    {:else}
      <details><summary>When you’re done there</summary>
        <p>Exit {terminalAgent}, then press <strong>Resume</strong>. If you finished {name} there, Kiln sees that and offers to move on instead.{#if pauseNow.agent === "Cursor"}{" "}Kiln waits for a Cursor terminal it can see on this conversation; one opened another way may not be seen, so exit it first.{/if}</p>
        <p>Changed the plan? Ask {pauseNow.agent ?? "Claude"} to record those decisions in the requirements before you exit. No special handoff phrase is needed.</p></details>
      <details><summary>Session won’t open? Start a fresh one</summary><pre>{stop.freshSessionCommand}</pre><CopyButton text={stop.freshSessionCommand} label="Copy terminal command" /><pre class="prompt">{stop.freshSessionPrompt}</pre><CopyButton text={stop.freshSessionPrompt} label="Copy fresh-session prompt" /></details>
    {/if}
  </section>
{/snippet}

<style>
  .embedded { display: flex; flex-direction: column; gap: 20px; container-type: inline-size; }
  h2, h3 { margin: 0; line-height: 1.35; } h2 { font-size: 20px; } h3 { font-size: 16px; }
  p { margin: 0; color: var(--muted); line-height: 1.6; font-size: 14px; }
  em { color: var(--text); }
  strong { color: var(--muted); }
  .paused-card { display: flex; flex-direction: column; min-width: 0; }
  .paused-card { gap: 14px; }
  .ways, .terminal { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .terminal { gap: 8px; border-top: 1px solid var(--line); padding-top: 14px; }
  .terminal h3 { font-size: 13.5px; font-weight: 500; color: var(--muted); }
  .hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  textarea { width: 100%; box-sizing: border-box; min-height: 44px; background: var(--field); color: var(--text); font: inherit; font-size: 14px; line-height: 22px; border: 1px solid var(--line-stronger); border-radius: 22px; padding: 10px 16px; resize: none; field-sizing: content; max-height: 320px; }
  textarea::placeholder { color: var(--dim); opacity: 1; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .actions a.button { flex: 1 1 auto; justify-content: center; }
  .button { white-space: normal; } .button:disabled { opacity: .45; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.6 var(--mono); padding: 14px; background: var(--deep); border: 1px solid var(--line); border-radius: 8px; margin: 0; color: var(--text); }
  details { font-size: 13.5px; color: var(--muted); } summary { cursor: pointer; text-decoration: underline; text-underline-offset: 3px; } details pre { margin: 12px 0; } pre.prompt { max-height: 22em; overflow-y: auto; }
  .peer-choices { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; }
  .warning { color: var(--amber); }
  .output { align-self: flex-start; }
  @container (max-width: 640px) { .peer-choices { grid-template-columns: 1fr; } }
</style>
