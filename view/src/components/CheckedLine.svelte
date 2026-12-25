<script lang="ts">
  // When the stop was last checked, beside Check again, and whether a check the person asked for found
  // anything different (Kiln Follow Your Run UI AC-STOP-01).
  import type { StopCardView } from "../../../src/engine/stop-words.js";
  import { clockTime } from "../lib/time.js";

  // `tried`: when the latest check ran, though it couldn’t finish.
  let { checked, tried, checkedAt, now }: { checked?: StopCardView["checked"]; tried?: string | undefined; checkedAt?: string | undefined; now: number } = $props();
  const at = (iso: string) => clockTime(iso, new Date(now), { afterWord: true });
  const when = (word: string, iso: string) => now - Date.parse(iso) < 60_000 ? `${word} just now.` : `${word} ${at(iso)}.`;
  const line = $derived(tried ? when("Tried", tried) : checked ? `${when("Checked", checked.at)} ${checked.unchanged ? "Nothing has changed." : "What’s missing has changed."}` : checkedAt ? `Last checked ${at(checkedAt)}` : undefined);
</script>

{#if line}<span class="checked" role="status" data-checked>{line}</span>{/if}

<style>
  .checked { font-size: 13px; line-height: 1.55; color: var(--dim); }
</style>
