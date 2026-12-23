<script lang="ts">
  // What Kiln found (run restart AC-CASE-04): the latest launch never began a conversation, so the
  // first card says what Kiln ran and the error it got, and that Kiln tried again by itself when it
  // did (Kiln Run It Again AC-RETRY-03).
  import type { LaunchFailure } from "../../../src/engine/stopped-phase.js";
  import { triedAgain } from "../../../src/engine/launch-wording.js";
  import CodeText from "./CodeText.svelte";
  import { clockTime } from "../lib/time.js";

  // `inside`: a part of the stopped audit's first card, whose headline already says how many launches ended (AC-PAGE-01).
  let { failure, now, inside = false }: { failure: LaunchFailure; now: Date; inside?: boolean } = $props();
</script>

<section class={inside ? "found inside" : "card found"} aria-label="What Kiln found">
  <span class="eyebrow">What Kiln found</span>
  <p class="sentence"><CodeText text={failure.sentence} /></p>
  <pre>{failure.error}</pre>
  {#if failure.launches > 1 && !inside}<p class="sentence" data-launches>{triedAgain(failure.launches)}</p>{/if}
  <span class="facts mono">Kiln · launch failed · {clockTime(failure.at, now)} · no conversation</span>
</section>

<style>
  .found { border-left: 3px solid var(--red); gap: 12px; }
  .found.inside { border-left: 0; display: flex; flex-direction: column; }
  .sentence { margin: 0; font-size: 15px; color: var(--muted); line-height: 1.6; }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.6 var(--mono); padding: 12px 14px; background: var(--deep); border: 1px solid var(--line); border-radius: 12px; color: var(--text); }
  .facts { font-size: 12.5px; color: var(--dim); }
</style>
