<script lang="ts">
  // Resume found the work already complete (Kiln Needs You Handoff AC-VERIFY-03): nothing was resumed and
  // the plan hasn't moved, and the person goes on or goes back.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import type { StopActions } from "../lib/stop-actions.svelte.js";
  import BusyStatus from "./BusyStatus.svelte";

  // `name`: the work as a sentence starts with it, "Phase 3".
  let { snapshot, page, actions, name }: { snapshot: Snapshot; page: PhaseRecoveryPage; actions: StopActions; name: string } = $props();
  const inSentence = $derived(/^Phase /.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));
  let heading: HTMLHeadingElement | undefined = $state();
  $effect(() => heading?.focus());
</script>

<section class="choice" aria-live="polite" data-already-complete>
  <h3 tabindex="-1" bind:this={heading}>{name} is already complete.</h3>
  <p>The completion checks passed. No conversation was resumed and the plan has not advanced. Advancing checks the evidence again.</p>
  {#if page.draft}<p class="unsent">Your reply has not been sent. It is preserved when you return. Advancing proceeds without sending it.</p>{/if}
  <div class="buttons">
    <button type="button" class="button solid" class:busy={page.pending === "advance"} aria-busy={page.pending === "advance"} disabled={actions.busy} onclick={actions.advance}>{page.pending === "advance" ? "Checking…" : page.draft || snapshot.unsentReplies?.length ? "Advance without sending reply" : "Advance to the next step"}</button>
    <button type="button" class="button" disabled={actions.busy} onclick={() => { page.choice = false; page.unsent = !!page.draft; }}>Go back</button>
  </div>
  {#if page.pending === "advance"}<BusyStatus text={`Checking ${inSentence} again, then advancing.`} />{/if}
  {#if page.feedback && page.feedbackFrom === "advance"}<p class="unsent" role="status">{page.feedback}</p>{/if}
</section>

<style>
  .choice { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  h3 { margin: 0; font-size: 16px; line-height: 1.4; font-weight: 600; color: var(--text); }
  h3:focus { outline: none; }
  p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--muted); }
  .unsent { color: var(--amber); }
  .buttons { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
