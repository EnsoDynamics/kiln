<script lang="ts">
  // A home line's summary and what opens with More (Kiln Home Next Step AC-LINE-01, AC-LINE-02; the
  // mockup's line): the summary directly under the title, cut at the end of its first line with More on
  // that line, even when it fits. Source material, with no summary, shows its kind there. More shows the
  // whole summary with Less, and three labelled facts that show nowhere else on the line: Branch with
  // its marks, Documents and Last changed. Whether it is open is this page's own state, kept across the
  // list's refreshes since the line is keyed by its id.
  import type { HomeItem } from "../../../src/home/scan.js";
  import { lastChangedWords, MARK_WORDS } from "../lib/home.js";

  let { item, text, now }: { item: HomeItem; text: string; now: Date } = $props();
  let open = $state(false);
  // A folder Kiln can't start from shows source-material/ in mono, as its mockup does (Kiln Home Unrecognized Source Folders AC-FOLDER-03).
  const folderPath = $derived(item.unstartable && text.startsWith("In source-material/") ? "In source-material/" : undefined);
</script>

{#if open}
  <div class="opened" data-details>
    <p class="summary" data-summary>{#if folderPath}In <span class="mono">source-material/</span>{text.slice(folderPath.length)}{:else}{text}{/if} <button type="button" class="more" aria-expanded="true" onclick={() => (open = false)}>Less</button></p>
    <div class="facts">
      {#if item.branch}<span data-fact="branch">Branch <span class="value mono" data-branch={item.branch.name}>{item.branch.name}</span>{#each item.branch.marks as mark (mark)}<span class="mark" data-mark={mark}>{MARK_WORDS[mark]}</span>{/each}</span>{/if}
      <span data-fact="documents">Documents <span class="value mono">{item.where}</span></span>
      {#if item.lastChanged}<span data-fact="last-changed">Last changed <span class="value">{lastChangedWords(item.lastChanged, now)}</span></span>{/if}
    </div>
  </div>
{:else}
  <p class="summary cut" data-summary><span class="text">{#if folderPath}In <span class="mono">source-material/</span>{text.slice(folderPath.length)}{:else}{text}{/if}</span><button type="button" class="more" aria-expanded="false" onclick={() => (open = true)}>More</button></p>
{/if}

<style>
  .opened { max-width: 860px; display: flex; flex-direction: column; gap: 10px; }
  .summary { margin: 0; max-width: 860px; font-size: 14px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  .summary.cut { display: flex; align-items: baseline; gap: 8px; }
  .summary.cut .text { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .more { flex: none; min-height: 44px; margin: -12px 0; padding: 0 4px; border: 0; background: none; font: inherit; font-size: 14px; color: var(--red); cursor: pointer; }
  .more:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .facts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 28px; font-size: 13px; color: var(--dim); }
  .value { margin-left: 6px; color: var(--muted); overflow-wrap: anywhere; }
  .mono { font-family: var(--mono); font-size: 12.5px; }
  .mark { margin-left: 10px; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--line-stronger); color: var(--muted); font-size: 12px; white-space: nowrap; }
  .mark[data-mark="not_committed"] { border-color: var(--amber); color: var(--amber); }
</style>
