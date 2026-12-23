<script lang="ts">
  // An instruction Kiln can't tell the result of (Kiln Run It Again AC-HOLD-03, mockup 8): what it
  // was, where it came from and when, that it holds back every other, and, said above it in ordinary
  // type, what the one button does. It stands above the page the run is on.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { stopWaiting } from "../lib/api.js";
  import { clockTime } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import BusyStatus from "./BusyStatus.svelte";

  let { held, connected, now }: { held: NonNullable<Snapshot["heldInstruction"]>; connected: boolean; now: number } = $props();
  const { config } = viewContext();
  const at = $derived(clockTime(held.at, new Date(now), { afterWord: true }));
  const given = $derived(held.origin === "browser" ? `Given from this page at ${at}.` : held.origin === "command_line" ? `Given from the command line${held.by ? ` (${held.by})` : ""} at ${at}.` : held.origin === "kiln" ? `Started by Kiln at ${at}.` : `Given at ${at}, source unknown.`);
  let pressing = $state(false);
  let reason = $state<string | undefined>(undefined);

  async function press() {
    if (pressing) return;
    pressing = true; reason = undefined;
    const answer = await stopWaiting(config);
    pressing = false;
    // Once released, a run that couldn't be read again says so on its own page, in this card's place.
    if (!answer.ok && answer.code !== "check_unavailable") reason = answer.reason;
  }
</script>

<section class="held-instruction" aria-labelledby="held-h" data-held-instruction={held.receiptId}>
  <span class="eyebrow">Kiln is waiting on an instruction</span>
  <h2 id="held-h">Kiln can’t tell whether “{held.label}” finished.</h2>
  <p>{given} {held.stopWaiting.available ? "Nothing is running for it now." : held.stopWaiting.reason} Kiln takes one instruction at a time, so it will take no other instruction that changes this run until this one is settled. Exit Kiln still works.</p>
  <p><strong>If you stop waiting:</strong> Kiln records this instruction as not finished, reads the run again from its documents, git and processes, and shows you where the run stands, so you can see whether {held.whether}. No session starts, and Kiln doesn’t carry the instruction out again by itself.</p>
  <div class="actions"><button type="button" class="button solid" class:busy={pressing} aria-busy={pressing} disabled={!connected || pressing || !held.stopWaiting.available} onclick={press} data-stop-waiting>Stop waiting and check the run</button>{#if pressing}<BusyStatus text="Reading the run again." />{/if}</div>
  {#if reason}<p class="reason" role="alert">{reason}</p>{/if}
</section>

<style>
  .held-instruction { padding: 24px 28px; border-radius: 18px; background: var(--deep); border: 1px solid var(--amber-border); display: flex; flex-direction: column; gap: 12px; }
  .eyebrow { color: var(--amber); }
  h2 { margin: 0; font-size: 20px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  p { margin: 0; max-width: 820px; font-size: 14.5px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
  strong { color: var(--text); font-weight: 600; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
  .reason { color: var(--amber); }
</style>
