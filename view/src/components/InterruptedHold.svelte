<script lang="ts">
  // Work that was in progress when Kiln stopped, on its card (Kiln Follow Your Run UI AC-STOP-03): how
  // Resume Kiln goes on with it, and the command that carries its conversation on in a terminal.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { viewContext } from "../lib/view-context.js";
  import Icon from "./Icon.svelte";
  import TerminalWays from "./TerminalWays.svelte";

  let { snapshot, card, reading = false, part }: { snapshot: Snapshot; card: WorkCardView; reading?: boolean; part: "says" | "ways" } = $props();
  const { config, router } = viewContext();
  const action = $derived(snapshot.restart?.rows.find(row => row.key === card.key)?.action);
  // Once Resume Kiln is pressed, the preflight comes first, and nothing here waits for a press.
  const behind = $derived(!snapshot.restart && !!snapshot.preflightBeside);
  const goesOn = $derived(card.heldBy === "pause" ? "Resuming the run carries its conversation on." : card.heldBy === "exit" ? "Kiln exits after the current step, so it goes on once you keep Kiln open or open it again."
    : card.heldBy === "billing" ? "Kiln goes on with it once you have decided about billing." : card.heldBy === "account" ? "Kiln goes on with it once it can check your Claude Code account." : card.heldBy === "preflight" || behind ? "Kiln goes on with it once the preflight is done."
    : action === "start" ? "Resume Kiln starts it again from the beginning." : action === "wait" ? "Resume Kiln starts its wait for usage again." : "Resume Kiln carries its conversation on.");
  const path = $derived(phasePath(config.base, card.key));
</script>

{#if part === "says"}
  <p class="box" data-interrupted><strong>Interrupted when Kiln stopped.</strong> {goesOn}</p>
{:else}
  <div class="ways">
    {#if card.session && !reading}<a class="button" href={path} onclick={(event) => routedClick(event, router, path)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
    <TerminalWays answer={card.terminal} />
  </div>
{/if}

<style>
  .box { margin: 0; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-stronger); font-size: 14px; line-height: 1.55; color: var(--muted); }
  strong { font-weight: 600; color: var(--text); }
  .ways { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .ways > .button { justify-content: center; }
</style>
