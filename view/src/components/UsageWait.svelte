<script lang="ts">
  // Work waiting for its agent's usage to reset, on its card (Kiln Follow Your Run UI AC-STOP-04): which
  // limit is used up, when it resets and that the work then goes on by itself, with Resume now and the
  // command that signs in to another account. While the run is paused or waits for Resume Kiln, resuming
  // starts the wait again, and there is no Resume now.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { UsageWaitView, WorkCardView } from "../../../src/engine/work-cards.js";
  import { activityAgent, billingHolds } from "../lib/agents.js";
  import { resumeNow } from "../lib/api.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { atLimitLine, waitWords } from "../lib/usage-limit.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import BusyStatus from "./BusyStatus.svelte";
  import Icon from "./Icon.svelte";
  import TerminalWays from "./TerminalWays.svelte";

  // `part`: what it says stands above what the agent is doing; the ways on below.
  let { snapshot, card, wait, connected, now, reading = false, part }: { snapshot: Snapshot; card: WorkCardView; wait: UsageWaitView; connected: boolean; now: number; reading?: boolean; part: "says" | "ways" } = $props();
  const { config, router } = viewContext();
  const lock = instructionLock();
  const waiting = $derived(snapshot.waiting);
  const nowDate = $derived(new Date(now));
  const words = $derived(waitWords(wait, { now: nowDate, automatic: snapshot.settings.resumeAfterUsageLimit, checking: waiting?.checking === true }));
  const atLimit = $derived(wait.resumeNow ? atLimitLine(wait.limit, nowDate) : undefined);
  const next = $derived(activityAgent(snapshot, card.key));
  const path = $derived(phasePath(config.base, card.key));
  let pressing = $state(false);
  let reason = $state<string | undefined>();
  async function press() {
    pressing = true;
    const answer = await resumeNow(config);
    pressing = false;
    reason = answer.ok ? undefined : answer.reason;
  }
</script>

{#if part === "says"}
  <div class="box" data-usage-wait={wait.heldBy ?? "itself"}><p><strong>{words.limit}</strong> {words.then}</p>
    {#if waiting?.cleanupWarning}<p class="problem">{waiting.cleanupWarning}</p>{/if}</div>
{:else}
  <div class="ways">
    <div class="row">
      <!-- The amber line never holds Resume now; a resume or check under way does (Kiln Usage Limit Recovery AC-LIMIT-03). -->
      {#if wait.resumeNow}<button type="button" class="button solid" class:busy={pressing} aria-busy={pressing} disabled={!connected || lock.on || pressing || waiting?.checking === true || billingHolds(snapshot, next.agentId, card.key)} data-resume-now onclick={press}>Resume now</button>{/if}
      {#if card.session && !reading}<a class="button read" href={path} onclick={(event) => routedClick(event, router, path)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
    </div>
    {#if atLimit}<p class="problem">{atLimit}</p>{/if}
    {#if pressing}<BusyStatus text={waiting?.newSession ? `Checking the work, then starting a new ${next.agent} session.` : `Checking the work, then resuming the same ${next.agent} session.`} />{/if}
    {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
    <TerminalWays answer={card.terminal} />
  </div>
{/if}

<style>
  .box { padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-stronger); display: flex; flex-direction: column; gap: 4px; }
  p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
  strong { font-weight: 600; color: var(--text); }
  .problem { font-size: 13px; color: var(--amber); }
  .ways { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .row:empty { display: none; }
  .read { flex: 1 1 auto; justify-content: center; }
</style>
