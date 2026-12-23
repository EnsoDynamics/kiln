<script lang="ts">
  import RequirementsFeedback from "../components/RequirementsFeedback.svelte";
  import ModelChanges from "../components/ModelChanges.svelte";
  import BusyStatus from "../components/BusyStatus.svelte";
  import PhasesRunSettings from "../components/PhasesRunSettings.svelte";
  import AccountsCard from "../components/AccountsCard.svelte";
  // Waiting for usage (docs/changes/kiln-usage-limit-recovery/mockups/kiln-screen-waiting-for-usage.html):
  // the limit the session stopped at and its reset, counting down (usage-limit recovery
  // AC-LIMIT-01), how the session ended (v1 AC-STOP-02), how to go sooner on another account with
  // Resume now (AC-LIMIT-02), the account Kiln last read (AC-LIMIT-03), and the keep-awake and
  // "Resume after a usage limit" settings (AC-AUTO-03, AC-AUTO-04). Nothing is needed from the
  // person, so it is styled as Paused is. It is the screen alone, as Needs you is: no plan or
  // Claude account panel, no Check again, terminal hand-back or pause (AC-LIMIT-04).
  import DevelopmentDelivery from "../components/DevelopmentDelivery.svelte";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { Settings } from "../../../src/state/records.js";
  import Icon from "../components/Icon.svelte";
  import LimitAccount from "../components/LimitAccount.svelte";
  import OutputRow from "../components/OutputRow.svelte";
  import StateHeader from "../components/StateHeader.svelte";
  import SwitchAccountCommand from "../components/SwitchAccountCommand.svelte";
  import { changeSettings, resumeNow } from "../lib/api.js";
  import { finalMessageHtml } from "../lib/markdown.js";
  import { PR_ID } from "../lib/progress.js";
  import { activityKeyKind } from "../../../src/state/activity-keys.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { earlier, limitTime } from "../lib/time.js";
  import { atLimitLine, automaticResumeStatus, waitingCopy } from "../lib/usage-limit.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import { activityAgent, billingHolds, shortAgentName } from "../lib/agents.js";

  import type { PhaseInProgressView } from "../../../src/engine/snapshot.js";
  // `embedded`: the screen's facts and actions alone, on a phase's card on the run's page while phases run in parallel (Kiln Parallel Phases AC-PAGE-01): no header, settings or page-wide cards.
  // `heldBy`: what holds its automatic resume there, which makes the card say action is required (AC-LIMIT-02); under the restart review it has no Resume now of its own.
  let { snapshot, now, embedded = false, heldBy }: { snapshot: Snapshot; now: number; embedded?: boolean; heldBy?: PhaseInProgressView["resumeHeldBy"] } = $props();
  const lock = instructionLock();
  const { config, router, connection } = viewContext();
  const waiting = $derived(snapshot.waiting!);
  const settings = $derived(snapshot.settings);
  const nowDate = $derived(new Date(now));
  // The agent the activity goes on with, which the wait watches (Kiln Phase Model Tiers AC-AGENTS-04).
  const next = $derived(activityAgent(snapshot, waiting.phaseId));
  // Worked out from the view's clock, so the countdown keeps counting while the screen is open (AC-LIMIT-01).
  const copy = $derived(waitingCopy(waiting.phaseId, waiting.limit, nowDate, waiting.agent ?? next.agent));
  const atLimit = $derived(atLimitLine(waiting.limit, nowDate));
  const resume = $derived(automaticResumeStatus(waiting.limit, waiting.since, nowDate, settings.resumeAfterUsageLimit, waiting.checking === true));
  const ending = $derived(waiting.signal ?? (waiting.exitCode === undefined ? undefined : `exit ${waiting.exitCode}`));
  const outputLink = $derived(phasePath(config.base, waiting.phaseId));
  // A pull request or merge session's resume reads GitHub first (Kiln After Delivery, "At the stop").
  const reads = $derived(waiting.phaseId === PR_ID || activityKeyKind(waiting.phaseId) === "merge" ? "GitHub" : "Git");
  // On its card, a phase the restart review lists has no Resume now of its own: Resume Kiln acts on it (Kiln Parallel Phases, "Restart").
  const inReview = $derived(embedded && !!snapshot.restartReview?.phases?.some(one => one.activityKey === waiting.phaseId));
  let pressing = $state(false);
  let reason = $state<string | undefined>(undefined);
  let settingReason = $state<string | undefined>(undefined);

  async function pressResumeNow() {
    pressing = true;
    const answer = await resumeNow(config);
    pressing = false;
    reason = answer.ok ? undefined : answer.reason;
  }

  /** Why its automatic resume is held: action is required (AC-LIMIT-02). Resume now under the run's pause is the hand-back that ends it (STOP-002). */
  function heldLine(held: NonNullable<PhaseInProgressView["resumeHeldBy"]>): string {
    if (held.reason === "restart") return "Action required: the restart review holds its automatic resume. Resume Kiln above starts its wait again with a fresh reading.";
    if (held.reason === "billing") return `Action required: a billing decision for ${held.activityKey === waiting.phaseId ? "this phase" : `phase ${held.activityKey}`} holds its automatic resume.`;
    return "Action required: the run’s pause holds its automatic resume. Resume now ends the run’s pause and resumes this phase.";
  }

  async function save(change: Partial<Pick<Settings, "keepAwake" | "resumeAfterUsageLimit">>) {
    const answer = await changeSettings(config, change);
    settingReason = answer.ok ? undefined : answer.reason;
  }
</script>

<svelte:element this={embedded ? "div" : "main"} class={embedded ? "embedded" : "page-main roomy"}>
  {#if !embedded}<StateHeader {snapshot} connected {now} />{/if}
  <div class="columns-main">
    <div class="column-wide">
      <section class="card ended">
        <div class="headline">
          {#if heldBy}
            <p class="line act" data-resume-held={heldBy.reason}>{heldLine(heldBy)}</p>
          {:else}
          <h2>{resume.headline}</h2>
          <p class="line">{resume.detail}</p>
          {#if resume.progress !== undefined}
            <progress max="100" value={resume.progress} aria-label="Elapsed wait until automatic usage check">{Math.floor(resume.progress)}%</progress>
          {/if}
          {/if}
        </div>
        <div class="headline">
          <h3>{copy.headline}</h3>
          <p class="line">{copy.reported} {#if copy.reset}<strong>{copy.reset}</strong>{/if} {#if !heldBy}{copy.resumes}{/if}</p>
        </div>
        {#if waiting.cleanupWarning}<p class="line">{waiting.cleanupWarning}</p>{/if}
        {#if ending}
          <div class="facts mono"><span>{ending}</span><span>{limitTime(waiting.stoppedAt, nowDate)}</span>{#if waiting.lastSkill}<span>last skill seen: {waiting.lastSkill.name}, {earlier(waiting.lastSkill.at, waiting.stoppedAt)}</span>{/if}</div>
        {/if}
        {#if waiting.finalMessage !== undefined}
          <div class="message-block">
            <span class="eyebrow">Last message from {waiting.agent ?? next.agent}</span>
            <div class="final">{@html finalMessageHtml(waiting.finalMessage)}</div>
          </div>
        {:else if waiting.lastLines && waiting.lastLines.length > 0}
          <div class="lines mono">{#each waiting.lastLines as line (line.line)}<OutputRow {line} now={nowDate} />{/each}</div>
        {/if}
        {#if waiting.outputLineCount !== undefined}
          <a class="arrow-link" href={outputLink} onclick={(event) => routedClick(event, router, outputLink)}>Full session output · {waiting.outputLineCount.toLocaleString("en-US")} {waiting.outputLineCount === 1 ? "line" : "lines"}<Icon name="arrow" /></a>
        {/if}
      </section>

      {#if heldBy?.reason !== "restart" && !inReview}
      <section class="card sooner">
        <span class="eyebrow">Go sooner on another account</span>
        <ol>
          <li>
            <span class="number">1</span>
            <div class="step">
              <span class="step-title">Sign in to another {shortAgentName(next.agent)} account in a terminal</span>
              <p>Use an account that has usage left.</p>
              <SwitchAccountCommand agentId={next.agentId} />
            </div>
          </li>
          <li>
            <span class="number">2</span>
            <div class="step">
              <span class="step-title">Then press Resume now</span>
              <p>It resumes on whichever account is signed in, without waiting for Kiln’s next reading. Kiln checks {reads} first, then {waiting.newSession ? `starts a new ${next.agent} session, since this activity never got a response` : "picks up the same session"}. {#if !heldBy}If you don’t, Kiln resumes by itself {next.agentId === "codex" ? "when fresh provider permission allows an attempt" : next.agentId === "cursor" && waiting.limit.resetsAt !== undefined ? "when the limit resets" : "at the first reading that shows usage left"}.{/if}</p>
              <LimitAccount limit={waiting.limit} footnote={copy.footnote} />
              <div class="actions">
                <!-- The amber line never holds Resume now (AC-LIMIT-03); a resume or check under way does. -->
                <button type="button" class="button solid" class:busy={pressing} aria-busy={pressing} disabled={lock.on || pressing || waiting.checking === true || billingHolds(snapshot, next.agentId, waiting.phaseId)} onclick={pressResumeNow}><Icon name="play" size={15} />Resume now</button>
                {#if atLimit}<span class="at-limit">{atLimit}</span>{/if}
              </div>
              {#if pressing}<BusyStatus text={waiting.newSession ? `Checking ${reads}, then starting a new ${next.agent} session.` : `Checking ${reads}, then resuming the same ${next.agent} session.`} />{/if}
              {#if reason}<span class="reason">{reason}</span>{/if}
            </div>
          </li>
        </ol>
      </section>
      {/if}
    </div>

    {#if !embedded}
    <div class="column-side">
      <aside class="card settings">
        <span class="eyebrow">Settings for this PRD</span>
        <div class="setting">
          <div class="words">
            <span class="term">Keep awake</span><span class="value">While a session works or Kiln waits</span><span class="help">Closing the lid can still put the computer to sleep.</span>
            {#if settings.keepAwakeError}<span class="reason">{settings.keepAwakeError}</span>{/if}
          </div>
          <label class="toggle"><input disabled={lock.on} type="checkbox" checked={settings.keepAwake} aria-label="Keep this computer awake" onchange={(event) => save({ keepAwake: event.currentTarget.checked })} />{settings.keepAwake ? "On" : "Off"}</label>
        </div>
        <div class="setting next">
          <div class="words"><span class="term">Resume after a usage limit</span><span class="help wide">Switch off to finish the {snapshot.waiting?.phaseId.startsWith("req-") ? "stage" : "phase"} yourself; Needs you then shows how.</span></div>
          <label class="toggle"><input disabled={lock.on} type="checkbox" checked={settings.resumeAfterUsageLimit} aria-label="Resume after a usage limit" onchange={(event) => save({ resumeAfterUsageLimit: event.currentTarget.checked })} />{settings.resumeAfterUsageLimit ? "On" : "Off"}</label>
        </div>
        {#if snapshot.estimates}<PhasesRunSettings {snapshot} {config} disabled={!connection?.connected} editInline />{/if}
        {#if settingReason}<span class="reason">{settingReason}</span>{/if}
      </aside>
    </div>
    {/if}
  </div>
  {#if !embedded}
  <ModelChanges {snapshot} phaseId={snapshot.waiting?.phaseId} connected={connection?.connected ?? false} />
  <DevelopmentDelivery {snapshot} {config} connected={connection?.connected ?? false} />
  <AccountsCard {snapshot} connected={connection?.connected ?? false} {now} />
  <!-- Feedback is taken here too (Kiln Requirements Stages AC-TALK-02). -->
  {#if snapshot.requirements && !snapshot.requirements.beforePrd}<RequirementsFeedback {snapshot} connected={true} />{/if}
  {/if}
</svelte:element>

<style>
  .ended { gap: 18px; }
  .headline { display: flex; flex-direction: column; gap: 8px; }
  h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(30px, 3.6vw, 40px); line-height: 1.1; color: var(--text); }
  h3 { margin: 0; font-size: 17px; line-height: 1.4; font-weight: 500; color: var(--text); }
  progress { display: block; width: 100%; height: 8px; margin-top: 8px; border: 0; border-radius: 999px; overflow: hidden; appearance: none; background: var(--line); color: var(--text); }
  progress::-webkit-progress-bar { background: var(--line); border-radius: 999px; }
  progress::-webkit-progress-value { background: var(--text); border-radius: 999px; }
  progress::-moz-progress-bar { background: var(--text); border-radius: 999px; }
  .line { margin: 0; font-size: 15.5px; color: var(--muted); line-height: 1.6; text-wrap: pretty; }
  .line strong { color: var(--text); font-weight: 600; }
  .line.act { color: var(--text); font-weight: 500; }
  .embedded { display: flex; flex-direction: column; gap: 20px; }
  .facts { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12.5px; color: var(--dim); }
  .message-block { display: flex; flex-direction: column; gap: 10px; }
  /* The mockup's 72ch, as Inter's "0" measures it (see NeedsYou's message). */
  .final { font-size: 15px; color: var(--muted); line-height: 1.65; display: flex; flex-direction: column; gap: 10px; max-width: 45.4em; overflow-wrap: anywhere; }
  .final :global(p), .final :global(ul), .final :global(ol), .final :global(pre), .final :global(blockquote), .final :global(h1), .final :global(h2), .final :global(h3), .final :global(h4) { margin: 0; }
  .final :global(ul), .final :global(ol) { padding-left: 1.4em; }
  .final :global(h1), .final :global(h2), .final :global(h3), .final :global(h4) { font-size: 15px; font-weight: 600; color: var(--text); }
  .final :global(strong) { color: var(--text); font-weight: 600; }
  .final :global(code) { font-family: var(--mono); font-size: 0.88em; color: var(--text); }
  .final :global(pre) { white-space: pre-wrap; background: var(--deep); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; }
  .lines { font-size: 12.5px; line-height: 1.75; display: grid; grid-template-columns: minmax(70px, max-content) 66px minmax(0, 1fr); gap: 2px 12px; background: var(--deep); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
  .arrow-link { display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 600; color: var(--red); text-decoration: none; align-self: flex-start; }
  .sooner { gap: 18px; }
  ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 26px; }
  ol > li { display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: 0 16px; }
  .number { width: 36px; height: 36px; border-radius: 999px; border: 1px solid var(--line-stronger); display: inline-flex; align-items: center; justify-content: center; font-family: var(--serif); font-size: 20px; color: var(--text); box-sizing: border-box; }
  .step { display: flex; flex-direction: column; gap: 12px; padding-top: 5px; min-width: 0; }
  .step-title { font-size: 16px; font-weight: 600; color: var(--text); }
  .step p { margin: 0; font-size: 14.5px; color: var(--muted); line-height: 1.6; text-wrap: pretty; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
  .at-limit { font-size: 13px; color: var(--amber); }
  .reason { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
  .settings { gap: 18px; }
  .setting { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .setting.next { padding-top: 14px; border-top: 1px solid var(--line); }
  .words { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .term { font-size: 12.5px; color: var(--dim); }
  .value { font-size: 14.5px; color: var(--text); }
  .help { font-size: 12.5px; color: var(--dim); line-height: 1.5; }
  .help.wide { font-size: 13px; }
  .toggle { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); cursor: pointer; flex: 0 0 auto; }
  .toggle input { width: 18px; height: 18px; margin: 0; accent-color: var(--red); }
</style>
