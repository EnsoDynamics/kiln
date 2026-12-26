<script lang="ts" module>
  /** Each source's label color, as the mockups draw them (PRD AC-LOOK-04; UI-010 item 1: subagent like tool). */
  export const SOURCE_TONE: Record<string, string> = { codex: "red", claude: "red", cursor: "red", antigravity: "red", tool: "dim", subagent: "dim", out: "green", skill: "bright", reviewer: "amber", stderr: "amber", exit: "bright" };
</script>

<script lang="ts">
  // One line of session output: its time, its source and its text, which keeps its line breaks.
  // Its three cells sit in the grid of the list around it, so a time with its day widens the
  // time column for every line alike. `whole`: all of a text cut short here, which a press opens in place.
  import type { OutputLine } from "../../../src/session/session-output.js";
  import { outputTime } from "../lib/time.js";

  let { line, now, live = false, whole }: { line: Pick<OutputLine, "at" | "source" | "text" | "threadId" | "timestampSource">; now: Date; live?: boolean; whole?: string | undefined } = $props();
  let open = $state(false);
  function press() { if (!window.getSelection()?.toString()) open = !open; }
</script>

<div class="row"><span class="time">{outputTime(line.at, now)}</span><span class="source {SOURCE_TONE[line.source] ?? 'dim'}">{line.source === "codex" ? "Codex" : line.source === "cursor" ? "Cursor" : line.source === "antigravity" ? "Antigravity CLI" : line.source}</span><span class="text">{#if line.source === "subagent" && line.threadId}<span class="origin">[{line.threadId}] </span>{/if}{#if line.timestampSource === "turn"}<span class="origin">[turn time] </span>{/if}{#if line.timestampSource === "recovery"}<span>[recovered now; item time unavailable] </span>{/if}{#if whole === undefined}{line.text}{:else}<span class="cut" role="button" tabindex="0" aria-expanded={open} data-cut-line={open ? "open" : "cut"} onclick={press} onkeydown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open = !open; } }}>{open ? whole : line.text}</span>{/if}{#if live}<span class="cursor" aria-hidden="true"></span>{/if}</span></div>

<style>
  .row { display: contents; }
  .time { color: var(--dim); white-space: nowrap; }
  .text { color: var(--muted); overflow-wrap: anywhere; white-space: pre-wrap; }
  .cut { cursor: pointer; border-radius: 4px; }
  .cut:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .red { color: var(--red); }
  .dim { color: var(--dim); }
  .green { color: var(--green); }
  .bright { color: var(--text); }
  .amber { color: var(--amber); }
  .cursor { display: inline-block; width: 7px; height: 14px; vertical-align: -2px; background: var(--muted); animation: kblink 1s steps(1) infinite; }
  @keyframes kblink { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
</style>
