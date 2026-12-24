<script lang="ts">
  // The current phase's six progress steps in a row (PRD AC-WATCH-04): finished steps ticked,
  // the current one in red, unreached ones grey. Without a live Kiln the current step loses its
  // spinner, as the Disconnected mockup draws it. A step the phase skips is struck through and
  // marked skipped, never waiting or finished; one that started though the phase was asked to skip
  // it shows as started, marked asked to skip (Kiln Optional Implementation Steps AC-SHOW-01,
  // AC-SHOW-02, mockups 4 and 6 B).
  import Icon from "./Icon.svelte";

  // `tight`: the row of a card that stands beside another.
  // `halted`: the session has stopped, so the step it was on is amber.
  let { steps, live, halted = false, followUp = false, tight = false }: { steps: { name: string; state: "finished" | "current" | "unreached" | "observed" | "unobserved" | "skipped"; askedToSkip?: true }[]; live: boolean; halted?: boolean; followUp?: boolean; tight?: boolean } = $props();
</script>

<ol class="steps" class:halted class:tight>
  {#each steps as step, index (step.name)}
    {#if index > 0}<li class="rule" aria-hidden="true"></li>{/if}
    <li class={step.state}>{#if step.state === "finished"}<Icon name="check" />{:else if step.state === "current" && live}<Icon name="spinner" spin />{/if}{#if step.state === "skipped"}<s class="name">{step.name}</s><span class="mark">skipped</span>{:else}{step.name}{/if}{#if step.state === "unobserved"} · unobserved{:else if step.state === "observed"} · observed{/if}{#if step.askedToSkip}<span class="mark">asked to skip</span>{/if}</li>
  {/each}
  {#if followUp}<li class="rule" aria-hidden="true"></li><li class="current">{#if live}<Icon name="spinner" spin />{/if}Follow-up</li>{/if}
</ol>

<style>
  .steps { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
  li { font-size: 13.5px; }
  .finished { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); }
  .current { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: var(--red); }
  .halted .current { color: var(--amber); }
  .unreached { color: var(--dim); }
  .skipped { display: inline-flex; align-items: center; gap: 6px; color: var(--dim); }
  .mark { margin-left: 6px; font-size: 12px; font-weight: 400; color: var(--amber); }
  .skipped .mark, .finished .mark, .current .mark { margin-left: 0; }
  .rule { width: 12px; height: 1px; background: var(--line-stronger); }
  @media (min-width: 641px) {
    .tight { gap: 2px 6px; }
    .tight li { font-size: 12.5px; line-height: 1.5; }
    .tight .rule { width: 8px; }
  }
</style>
