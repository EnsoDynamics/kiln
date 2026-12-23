<script lang="ts">
  // What the agent said on its session's page, or its reviewer or subagent, named; and an error or an
  // exit that belongs to no action (Kiln Follow Your Run UI AC-SESSION-01).
  import { sessionReading } from "../lib/session-reading.svelte.js";
  import type { SessionEntry } from "../lib/session-view.js";
  import { entryTime } from "../lib/time.js";

  let { entry, now, writing = false }: { entry: Extract<SessionEntry, { kind: "say" | "note" }>; now: Date; writing?: boolean } = $props();
  const timing = $derived(entry.kind === "say" && entry.timestampSource === "turn" ? " · turn time" : entry.kind === "say" && entry.timestampSource === "recovery" ? " · recovered now; its own time is unavailable" : "");
</script>

<div class="say {entry.from ?? ''}" class:note={entry.kind === "note"}>
  {#if sessionReading.times || entry.from}<span class="mono by">{#if sessionReading.times}<time datetime={entry.at}>{entryTime(entry.at, now)}</time>{timing}{/if}{#if entry.from}{sessionReading.times ? " · " : ""}{entry.from}{/if}</span>{/if}
  <p>{entry.text}{#if writing}<span class="cursor" aria-hidden="true"></span>{/if}</p>
</div>

<style>
  .say { padding: 10px 0; min-width: 0; }
  .by { font-size: 11.5px; color: var(--dim); }
  p { margin: 0; max-width: 72ch; font-size: 15.5px; line-height: 1.6; color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere; }
  .reviewer .by, .note .by, .note p { color: var(--amber); }
  .note p { font-size: 13.5px; }
  .cursor { display: inline-block; width: 7px; height: 15px; margin-left: 3px; vertical-align: -2px; background: var(--muted); }
</style>
