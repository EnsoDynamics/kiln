<script lang="ts">
  // What a terminal can do for a piece of work, a stop of the run or a review, or why there is nothing
  // to run there now (Kiln Follow Your Run UI AC-STOP-02, AC-SESSION-03). Always in view, never behind
  // a link, and the same wherever it stands.
  import type { Snippet } from "svelte";
  import type { TerminalAnswer } from "../../../src/engine/terminal-answer.js";
  import CodeText from "./CodeText.svelte";
  import TerminalCommand from "./TerminalCommand.svelte";

  // `after`: what to do once the terminal's work is done, under a command that reopens a conversation. `plain`: it stands alone, with no rule above it and no "Or" before its first way. `headed`: a heading over it already says what the command is for.
  let { answer, after, plain = false, headed = false, children }: { answer: TerminalAnswer | undefined; after?: string | undefined; plain?: boolean; headed?: boolean; children?: Snippet } = $props();
  const command = $derived(answer && "command" in answer ? answer : undefined);
  const lead = $derived(plain ? command?.lead.replace(/^Or (.)/, (_, first: string) => first.toUpperCase()) : command?.lead);
  const line = $derived(!answer || answer.kind === "reopens" ? after : answer.line);
  const also = $derived(command && "also" in command ? command.also : undefined);
</script>

{#snippet box(text: string)}
  <TerminalCommand command={text} />
  <!-- Another account's address is the person's to fill in. -->
  {#if text === "claude auth login"}<p>To fill in the other account’s email, add it: <span class="mono">claude auth login --email &lt;address&gt;</span></p>{/if}
{/snippet}

{#if answer && (command || line)}
  <section class="terminal" class:plain aria-label="In a terminal" data-terminal={answer.kind}>
    {#if command}{#if !headed || command.kind === "signs_in"}<h3>{lead}</h3>{/if}{@render box(command.command)}{/if}
    {#if line}<p><CodeText text={line} /></p>{/if}
    {#if also}<h3 class="also">{also.lead}</h3>{@render box(also.command)}{/if}
    {@render children?.()}
  </section>
{/if}

<style>
  .terminal { display: flex; flex-direction: column; gap: 8px; min-width: 0; border-top: 1px solid var(--line); padding-top: 14px; }
  .terminal.plain { border-top: 0; padding-top: 0; }
  h3 { margin: 0; font-size: 13.5px; line-height: 1.5; font-weight: 500; color: var(--muted); }
  .also { margin-top: 6px; }
  p { margin: 0; font-size: 13px; line-height: 1.55; color: var(--dim); overflow-wrap: anywhere; }
  p .mono { color: var(--muted); }
</style>
