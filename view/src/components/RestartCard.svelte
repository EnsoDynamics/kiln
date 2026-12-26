<script lang="ts">
  // After Kiln is reopened, how each session goes on, or what starts, with one Resume Kiln for all of it
  // (Kiln Follow Your Run UI AC-STOP-03).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { RestartView } from "../../../src/engine/work-cards.js";
  import { activityAgent, billingHolds } from "../lib/agents.js";
  import { start } from "../lib/api.js";
  import { limitTime } from "../lib/time.js";
  import { resetHasPassed } from "../lib/usage-limit.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import BusyStatus from "./BusyStatus.svelte";

  let { snapshot, restart, connected, now }: { snapshot: Snapshot; restart: RestartView; connected: boolean; now: number } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  const nowDate = $derived(new Date(now));
  function goesOn({ action, limit, paused, then, says }: RestartView["rows"][number]): string {
    if (paused) return "Stays paused until you resume the run";
    if (then === "billing") return "Waits until you have decided about billing";
    if (then === "account") return "Waits until Kiln can check your Claude Code account";
    if (then === "preflight") return `${action === "start" ? "Starts" : "Goes on"} once the preflight is done`;
    if (then === "gone" && action === "resume") return "Is checked, and stops for you if it isn’t done, because its saved conversation can’t be reopened";
    if (then === "ended" && action === "resume") return "Goes by what it has reported, because its saved conversation can’t be reopened";
    if (says) return says;
    if (action === "start") return "Starts from the beginning";
    if (action === "resume") return "Carries its conversation on";
    if (!limit) return "Waits for its agent’s usage again";
    const { agent, limit: { resetsAt } } = limit;
    return resetsAt === undefined || resetHasPassed(limit.limit, nowDate) ? `Waits until ${agent} has usage left` : `Waits for ${agent}’s limit to reset, ${/^\d/.test(limitTime(resetsAt, nowDate)) ? "at " : ""}${limitTime(resetsAt, nowDate)}`;
  }
  // One thing to go on with waits for its own agent's billing, as any launch of it does.
  const held = $derived(restart.rows.length === 1 && billingHolds(snapshot, activityAgent(snapshot, restart.rows[0]!.key).agentId, restart.rows[0]!.key));
  let pressing = $state(false);
  let reason = $state<string | undefined>();
  async function press() {
    pressing = true;
    const answer = await start(config, false);
    pressing = false;
    reason = answer.ok ? undefined : answer.reason;
  }
</script>

<section class="restart" id={snapshot.runStops?.length ? undefined : "run-stops"} aria-label="The whole run, ready to resume" data-restart-review>
  <div class="name"><span class="circle" aria-hidden="true">↻</span><div class="words"><span class="eyebrow">Ready to resume · the whole run</span><h2>{restart.heading}</h2></div></div>
  <ul>{#each restart.rows as row (row.key)}<li data-restart-row={row.key}><span class="id mono">{row.circle}</span><span>{goesOn(row)}</span></li>{/each}</ul>
  {#if held}<p class="problem" data-billing-first>{snapshot.runStops?.some(stop => stop.accountCheckFailed) ? "Kiln has to check your Claude Code account first, and keeps trying." : snapshot.runStops?.some(stop => stop.kind === "billing") ? "Decide how to go on with billing first." : "Settle billing on the Accounts card first."}</p>{/if}
  {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
  <button type="button" class="button solid" class:busy={pressing} aria-busy={pressing} disabled={!connected || lock.on || pressing || !!snapshot.exit?.holds || held} data-resume-kiln onclick={press}>Resume Kiln</button>
  {#if pressing}<BusyStatus text="Checking the saved work, then going on." />{/if}
</section>

<style>
  .restart { padding: 22px clamp(16px, 4vw, 24px); border-radius: 18px; background: var(--deep); border: 1px solid var(--amber-border); display: flex; flex-direction: column; gap: 14px; min-width: 0; box-sizing: border-box; scroll-margin-top: 16px; }
  .name { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .eyebrow { font-size: 11.5px; color: var(--amber); }
  h2 { margin: 0; font-size: 22px; line-height: 1.35; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .circle, .id { display: inline-flex; align-items: center; justify-content: center; flex: none; border-radius: 50%; box-sizing: border-box; }
  .circle { width: 34px; height: 34px; font-size: 16px; border: 1px solid var(--amber-border); color: var(--amber); }
  .id { min-width: 28px; height: 28px; font-size: 12px; border: 1px solid var(--line-stronger); color: var(--muted); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  li { display: flex; align-items: center; gap: 12px; font-size: 15px; line-height: 1.5; color: var(--muted); min-width: 0; overflow-wrap: anywhere; }
  .problem { margin: 0; font-size: 13px; line-height: 1.55; color: var(--amber); }
  .button { align-self: flex-start; }
</style>
