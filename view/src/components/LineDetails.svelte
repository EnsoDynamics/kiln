<script lang="ts">
  // A home line's summary and facts (Kiln Home Find Your Work AC-FACTS-01 to 03; Kiln Home Next Step AC-LINE-01, AC-LINE-02): the
  // summary under the title, cut at the end of its first line with More only where it is cut, and Less once open; More opens the
  // summary and nothing else. Under it, on every line outside Finished, three labelled facts: Branch with its marks, Documents and
  // Last changed, drawn brighter and bolder within the last 24 hours. Source material has no summary and shows its kind first among
  // the facts; a folder Kiln can't start from shows its summary there. Whether the summary is open is this page's own state, kept
  // across the list's refreshes since the line is keyed by its id.
  import type { HomeItem } from "../../../src/home/scan.js";
  import { KIND_WORDS, lastChangedWords, MARK_WORDS } from "../lib/home.js";
  import { changedRecently } from "../lib/home-find.js";

  let { item, now }: { item: HomeItem; now: Date } = $props();
  let open = $state(false);
  let cut = $state(false);
  let measured: HTMLSpanElement | undefined = $state();

  // The words that sit first among the facts: a folder Kiln can't start from shows its summary there, source material its kind.
  const first = $derived(item.unstartable ? item.summary : item.kind ? KIND_WORDS[item.kind] : undefined);
  const summary = $derived(item.unstartable ? undefined : item.summary);
  // A folder Kiln can't start from shows source-material/ in mono, as its mockup does (Kiln Home Unrecognized Source Folders AC-FOLDER-03).
  const folderPath = $derived(item.unstartable && first?.startsWith("In source-material/") ? "In source-material/" : undefined);
  const recent = $derived(!!item.lastChanged && changedRecently(item.lastChanged, now));

  // More shows only where the summary is cut, measured again when the width or the words change (AC-FACTS-02).
  $effect(() => {
    const element = measured;
    void summary; // A new summary is measured again, since a change of words alone fires no resize.
    if (!element || open) return;
    const measure = () => { cut = element.scrollWidth > element.clientWidth + 1; };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  });
</script>

{#if summary}
  {#if open}<p class="summary" data-summary>{summary} <button type="button" class="more" aria-expanded="true" onclick={() => (open = false)}>Less</button></p>
  {:else}<p class="summary cut" data-summary><span class="text" bind:this={measured}>{summary}</span>{#if cut}<button type="button" class="more" aria-expanded="false" onclick={() => (open = true)}>More</button>{/if}</p>{/if}
{/if}
<div class="facts" data-facts>
  {#if first}<span class="kind" class:amber={!!item.unstartable?.fix} data-kind>{#if folderPath}In <span class="mono">source-material/</span>{first.slice(folderPath.length)}{:else}{first}{/if}</span>{/if}
  {#if item.branch}<span data-fact="branch">Branch <span class="value mono" data-branch={item.branch.name}>{item.branch.name}</span>{#each item.branch.marks as mark (mark)}<span class="mark" data-mark={mark}>{MARK_WORDS[mark]}</span>{/each}</span>{/if}
  <span data-fact="documents">Documents <span class="value mono">{item.where}</span></span>
  {#if item.lastChanged}<span data-fact="last-changed">Last changed <span class="value" class:recent data-recent={recent || undefined}>{lastChangedWords(item.lastChanged, now)}</span></span>{/if}
</div>

<style>
  .summary { margin: 0; max-width: 860px; font-size: 14px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  .summary.cut { display: flex; align-items: baseline; gap: 8px; }
  .summary.cut .text { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .more { flex: none; min-height: 44px; margin: -12px 0; padding: 0 4px; border: 0; background: none; font: inherit; font-size: 14px; color: var(--red); cursor: pointer; }
  .more:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .facts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 26px; font-size: 13px; color: var(--dim); }
  .kind { color: var(--muted); overflow-wrap: anywhere; }
  .kind.amber { color: var(--amber); }
  .value { margin-left: 6px; color: var(--muted); overflow-wrap: anywhere; }
  .value.recent { color: var(--text); font-weight: 600; }
  .mono { font-family: var(--mono); font-size: 12.5px; }
  .mark { margin-left: 10px; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--line-stronger); color: var(--muted); font-size: 12px; white-space: nowrap; }
  .mark[data-mark="not_committed"] { border-color: var(--amber); color: var(--amber); }
</style>
