<script lang="ts">
  // The stops of the whole run, on one card above the others (Kiln Follow Your Run UI AC-STOP-03): a
  // phase plan Kiln can't read, a feature branch that isn't current, a billing decision. It says what
  // Kiln found and, once, that nothing new starts and which phases carry on; each stop has its terminal
  // command, one Check again rechecks them all, and going on without a fix acts on the first.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { ItemChange } from "../../../src/engine/waivers.js";
  import { checkAgain, checkAgainRun, markComplete, markCompleteRun, verifyPhase } from "../lib/api.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import BusyStatus from "./BusyStatus.svelte";
  import CheckedLine from "./CheckedLine.svelte";
  import GoOnAnyway from "./GoOnAnyway.svelte";
  import Icon from "./Icon.svelte";
  import SeparateCharges from "./SeparateCharges.svelte";
  import StopFound from "./StopFound.svelte";
  import TerminalWays from "./TerminalWays.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  const stops = $derived(snapshot.runStops ?? []);
  // With no phase in progress the stop is the run's one stop, and its actions are that stop's.
  const beside = $derived(!!snapshot.inProgress?.length);
  const first = $derived(stops[0]);
  const offer = $derived(first?.markComplete?.offered ? first.markComplete : undefined);
  const checked = $derived(stops.find(stop => stop.found.checked)?.found.checked);
  const tried = $derived(stops.map(stop => stop.found.unfinished?.at).find(at => at !== undefined));
  const checkedAt = $derived(stops.map(stop => stop.checkedAt).filter(at => at !== undefined).sort().at(-1));
  let pending = $state<"check" | "mark" | undefined>();
  let reason = $state<string | undefined>();
  let changes = $state<ItemChange[] | undefined>();
  let problem = $state<string | undefined>();
  let pressed = $state<typeof offer>();
  const shown = $derived(offer ?? (pending === "mark" ? pressed : undefined));
  const busy = $derived(!connected || lock.on || !!pending || stops.some(stop => stop.checking));

  async function check() {
    if (busy) return;
    pending = "check"; reason = changes = problem = undefined;
    // A stop left by work whose session ran is checked by naming that conversation, as its own card would,
    // whatever else is in progress. The run's own stop and a billing decision name none.
    const own = snapshot.needsYou?.phaseId === first?.phaseId && first?.kind !== "billing";
    const target = own ? snapshot.needsYou?.phaseRecovery?.target : undefined;
    const answer = await (target ? verifyPhase(config, target, "verify") : beside ? checkAgainRun(config) : checkAgain(config));
    pending = undefined;
    // What a check that couldn't finish met stands with what it found.
    reason = answer.ok || stops.some(stop => stop.found.unfinished?.reason === answer.reason) ? undefined : answer.reason;
  }
  async function goOn() {
    if (busy || !offer) return;
    pending = "mark"; pressed = offer; reason = changes = problem = undefined;
    const answer = await (beside ? markCompleteRun(config, offer.checkRunId) : markComplete(config, { checkRunId: offer.checkRunId }));
    pending = pressed = undefined;
    if (!answer.ok) problem = answer.reason;
    else if (answer.outcome === "check_results_changed") changes = (answer.changes as ItemChange[] | undefined) ?? [];
    else if (answer.outcome === "check_unavailable") problem = String(answer.reason ?? "Kiln couldn’t finish checking. Nothing was passed over.");
  }
</script>

{#if stops.length}
  <section class="run-stop" id="run-stops" aria-label="The whole run, needs you" data-run-stop>
    {#each stops as stop, index (stop.phaseId)}
      {@const paying = snapshot.accounts.entries.find(entry => entry.agentId === stop.billingAgentId && entry.billing?.separate)}
      <div class="part" data-run-stop-part={stop.phaseId}>
        <div class="name"><span class="circle mono" aria-hidden="true">!</span><div class="words"><span class="eyebrow">Needs you · the whole run</span><h2>{stop.title}</h2></div></div>
        {#if index === 0 && snapshot.runStopLine}<p class="line" data-run-stop-line>{snapshot.runStopLine}</p>{/if}
        <StopFound {snapshot} found={stop.found} titled changes={index === 0 ? changes ?? [] : []} {now} />
        {#if paying}
          <SeparateCharges billing={paying.billing} {connected} reading={!!paying.reading} />
          <p class="line">After resolving billing, press Check again to carry on.</p>
        {/if}
        <TerminalWays answer={stop.terminal} />
      </div>
    {/each}
    <div class="row">
      <button type="button" class="button solid" class:busy={pending === "check"} aria-busy={pending === "check"} disabled={busy} data-check-again onclick={check}><Icon name="check-again" size={15} />{pending === "check" ? "Checking…" : "Check again"}</button>
      {#if pending !== "check"}<CheckedLine {checked} {tried} {checkedAt} {now} />{/if}
      {#if shown}<GoOnAnyway offer={shown} pending={pending === "mark"} disabled={busy} {changes} {problem} onconfirm={goOn} oncancel={() => { changes = problem = undefined; }} />{/if}
    </div>
    {#if pending === "check"}<BusyStatus text="Checking again." />{/if}
    {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
  </section>
{/if}

<style>
  .run-stop { padding: 22px clamp(16px, 4vw, 24px); border-radius: 18px; background: var(--deep); border: 1px solid var(--amber-border); display: flex; flex-direction: column; gap: 14px; min-width: 0; box-sizing: border-box; scroll-margin-top: 16px; }
  .part { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .part + .part { border-top: 1px solid var(--line); padding-top: 18px; }
  .name { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .eyebrow { font-size: 11.5px; color: var(--amber); }
  h2 { margin: 0; font-size: 22px; line-height: 1.35; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .circle { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; flex: none; font-size: 14px; font-weight: 600; border: 1px solid var(--amber-border); color: var(--amber); box-sizing: border-box; }
  .line { margin: 0; font-size: 15px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  .row > :global(.link) { align-self: center; }
  .problem { margin: 0; font-size: 13px; line-height: 1.55; color: var(--amber); overflow-wrap: anywhere; }
</style>
