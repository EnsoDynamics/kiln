<script lang="ts">
  // One thing a session did (Kiln Follow Your Run UI AC-SESSION-01): its verb and target, whether it is
  // still running, and a press away what it printed and what the subagent it started said and did.
  import type { SessionAction, SessionEntry } from "../lib/session-view.js";
  import { sessionReading } from "../lib/session-reading.svelte.js";
  import { entryTime } from "../lib/time.js";
  import Icon from "./Icon.svelte";
  import SessionActionRow from "./SessionActionRow.svelte";
  import SessionSay from "./SessionSay.svelte";
  import Shortened from "./Shortened.svelte";

  // `onopen`: something was opened by hand, so the page stops following the latest.
  let { action, running, now, onopen }: { action: SessionAction; running: boolean; now: Date; onopen?: (() => void) | undefined } = $props();
  const has = $derived(action.output.length > 0 || action.under.length > 0);
  // Its own choice once pressed, else what the whole page shows. Changing that puts every row back to it.
  let own = $state<{ open: boolean; under: boolean } | undefined>();
  const open = $derived(has && (own && own.under === sessionReading.output ? own.open : sessionReading.output));
  function toggle() {
    own = { open: !open, under: sessionReading.output };
    if (own.open) onopen?.();
  }
</script>

<div class="tool" class:failed={action.failed}>
  <span class="mark" class:running>{#if running}<Icon name="spinner" size={12} spin />{:else}<Icon name={action.failed ? "warning" : "check"} size={12} strokeWidth={2} />{/if}</span>
  <span class="verb">{action.verb}</span>
  <span class="target"><Shortened text={action.target} mono /></span>
  <span class="end">{#if has}<button type="button" class="link" aria-expanded={open} onclick={toggle}>{open ? "Hide output" : "Show output"}</button>{/if}{#if sessionReading.times}<time class="mono" datetime={action.at}>{entryTime(action.at, now)}</time>{/if}</span>
</div>
{#if open}
  <div class="under">
    {#each action.under as entry (entry.line)}{@render part(entry)}{/each}
    {#each action.output as text, index (index)}<pre class="out mono" data-action-output>{text}</pre>{/each}
  </div>
{/if}

{#snippet part(entry: SessionEntry)}
  {#if entry.kind === "action"}<SessionActionRow action={entry} running={false} {now} {onopen} />{:else}<SessionSay {entry} {now} />{/if}
{/snippet}

<style>
  .tool { display: grid; grid-template-columns: 16px fit-content(40%) minmax(0, 1fr) auto; gap: 0 10px; align-items: center; min-height: 34px; font-size: 13px; color: var(--muted); }
  .mark { display: inline-flex; color: var(--dim); }
  .mark.running { color: var(--red); }
  .failed .mark { color: var(--amber); }
  .verb { min-width: 46px; color: var(--dim); overflow-wrap: anywhere; }
  .target { min-width: 0; font-size: 12.5px; color: var(--text); }
  .end { display: inline-flex; align-items: center; gap: 12px; }
  time { font-size: 11.5px; color: var(--dim); white-space: nowrap; }
  .link { padding: 0; min-height: 32px; border: 0; background: none; color: var(--muted); font: inherit; font-size: 12.5px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; white-space: nowrap; }
  .link:hover { color: var(--text); }
  .under { margin: 0 0 6px 26px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .out { margin: 4px 0; padding: 10px 12px; border-radius: 10px; background: var(--bg); border: 1px solid var(--line); font-size: 12px; line-height: 1.6; color: var(--muted); white-space: pre-wrap; overflow-wrap: anywhere; }
  @media (max-width: 640px) {
    .tool { grid-template-columns: 16px fit-content(40%) minmax(0, 1fr); padding: 4px 0; }
    .end { grid-column: 3; justify-content: space-between; }
    .under { margin-left: 12px; }
  }
</style>
