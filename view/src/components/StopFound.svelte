<script lang="ts">
  // What stopped a piece of work, on its card (Kiln Follow Your Run UI AC-STOP-01, AC-STOP-04; technical
  // design, "What a Stop Lacks"): the session's own question, or a heading over each thing the work still
  // lacks with today's facts, and above them the usage limit it ran into or why its last check couldn't
  // finish. A preflight's items stand in the list's place.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { StopCardView } from "../../../src/engine/stop-words.js";
  import type { ItemChange } from "../../../src/engine/waivers.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { finalMessageHtml } from "../lib/markdown.js";
  import { clockTime } from "../lib/time.js";
  import { limitStopCopy } from "../lib/usage-limit.js";
  import CheckFacts from "./CheckFacts.svelte";
  import CodeText from "./CodeText.svelte";

  // `found`: a stop of the whole run gives only what its checks found. `titled`: the card's own heading names the check, so the box leads with what it found. `changes`: what a refused press to go on said has changed.
  let { snapshot, found, limit, agent = "", titled = false, changes = [], now }: { snapshot: Snapshot; found: Partial<StopCardView>; limit?: WorkCardView["limit"] | undefined; agent?: string; titled?: boolean; changes?: readonly ItemChange[]; now: number } = $props();
  const nowDate = $derived(new Date(now));
  // Worked out from the view's clock, so the countdown keeps counting while the page is open.
  const limited = $derived(limit ? limitStopCopy(limit, nowDate, agent) : undefined);
  const leading = $derived(titled && found.missing?.length === 1 ? found.missing[0] : undefined);
  const heading = $derived(found.question === undefined ? found.heading : "The session ended with a question");
</script>

{#if heading !== undefined || limited || found.missing?.length || found.unfinished || found.notes?.length}
  <div class="lacks" data-stop-found>
    {#if limited}<p class="line" data-stop-limit>{limited.reported}{#if limited.reset}{" "}<strong>{limited.reset}</strong>{/if}</p>{#if limited.refusedAgain}<p class="line">{limited.refusedAgain}</p>{/if}{/if}
    {#if heading !== undefined}<h3>{heading}</h3>{/if}
    {#if found.question !== undefined}<div class="question" data-question>{@html finalMessageHtml(found.question)}</div>{#if found.heading !== undefined}<h3>{found.heading}</h3>{/if}{/if}
    {#if leading}<div data-leading><CheckFacts {snapshot} check={leading} {changes} lead /></div>{/if}
    {#each found.lines ?? [] as line, index (index)}<p class="line"><CodeText text={line} /></p>{/each}
    {#if found.error !== undefined}<pre>{found.error}</pre>{/if}
    {#each found.notes ?? [] as note, index (index)}<p class="note">{note}</p>{/each}
    {#if found.unfinished}<p class="note" data-unfinished>Kiln couldn’t finish checking: <CodeText text={found.unfinished.reason} />{#if found.missing?.length && found.unfinished.readAt}<span class="read">{" "}What’s below was read {clockTime(found.unfinished.readAt, nowDate, { afterWord: true })}.</span>{/if}</p>{/if}
    {#if found.missing?.length && !leading}
      {#if found.question !== undefined}<h3 class="still">Still missing</h3>{/if}
      <ul class="missing">
        {#each found.missing as check, index (index)}
          <li><span class="row"><strong>{check.name}</strong><span class="verdict">Not yet</span></span><CheckFacts {snapshot} {check} {changes} /></li>
        {/each}
      </ul>
    {/if}
    {#if found.items}<ol class="items">{#each found.items as item, index (index)}<li><CodeText text={item} /></li>{/each}</ol>{/if}
  </div>
{/if}

<style>
  .lacks { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--amber-border); overflow-wrap: anywhere; }
  h3 { margin: 0; font-size: 14px; line-height: 1.45; font-weight: 600; color: var(--amber); }
  .still { margin-top: 8px; }
  .question { font-size: 15px; line-height: 1.55; color: var(--text); }
  .question :global(:is(p, ul, ol, pre, blockquote, h1, h2, h3, h4)) { margin: 0; font-size: inherit; }
  /* A question's own line breaks are part of how it reads. */
  .question :global(p) { white-space: pre-line; }
  .question :global(* + :is(p, ul, ol, pre, blockquote, h1, h2, h3, h4)) { margin-top: 8px; }
  .question :global(:is(ul, ol)) { padding-left: 1.4em; }
  .question :global(:is(code, pre)) { font: 0.88em/1.6 var(--mono); white-space: pre-wrap; }
  .line, .note { margin: 0; font-size: 14px; line-height: 1.55; color: var(--muted); }
  .line strong { color: var(--text); font-weight: 600; }
  .note { color: var(--amber); }
  .read { color: var(--dim); }
  pre { margin: 0; white-space: pre-wrap; font: 12.5px/1.6 var(--mono); color: var(--text); padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); }
  .missing, .items { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; }
  .missing li { display: flex; flex-direction: column; gap: 2px; padding: 8px 0; }
  .missing:first-child li:first-child { padding-top: 0; }
  .missing li + li { border-top: 1px solid var(--line); }
  .missing li:last-child { padding-bottom: 0; }
  .row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 14px; }
  .row strong { font-weight: 600; color: var(--text); min-width: 0; }
  .verdict { flex: none; font-size: 13px; color: var(--dim); }
  .items { list-style: decimal; padding-left: 1.6em; gap: 8px; }
  .items li { font-size: 14.5px; line-height: 1.55; color: var(--text); }
  .items li::marker { color: var(--amber); }
</style>
