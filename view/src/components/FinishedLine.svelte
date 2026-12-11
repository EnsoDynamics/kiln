<script lang="ts">
  // A Finished line (Kiln Home Next Step AC-FIN-01, AC-FIN-02; the mockup's Finished line): a record of
  // what was built and where it reached the shared branch. The title, the summary cut at the end of its
  // first line with More where it is cut and Less once open, how it was built, the shared branch with the
  // date the build (or a plan's final cancellation) reached it, and a link to the pull request or the
  // commit that brought it there. No track and no other button. Whether the summary is open is this page's own state.
  import type { HomeItem } from "../../../src/home/scan.js";
  import { finishedPhases, landedWords, landingReference } from "../lib/home.js";

  let { item, folder }: { item: HomeItem & { finished: NonNullable<HomeItem["finished"]> }; folder: boolean } = $props();
  let open = $state(false);
  let cut = $state(false);
  let summary: HTMLSpanElement | undefined = $state();

  $effect(() => {
    const element = summary;
    void item.summary; // A new summary is measured again, since a change of words alone fires no resize.
    if (!element || open) return;
    const measure = () => { cut = element.scrollWidth > element.clientWidth + 1; };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  });

  const reference = $derived(landingReference(item.finished));
</script>

<li class="done" data-item={item.id} data-group="finished">
  <div class="what">
    <strong class="title">{item.title}</strong>
    {#if item.summary}
      {#if open}<p class="summary" data-summary>{item.summary} <button type="button" class="more" aria-expanded="true" onclick={() => (open = false)}>Less</button></p>
      {:else}<p class="summary cut" data-summary><span class="text" bind:this={summary}>{item.summary}</span>{#if cut}<button type="button" class="more" aria-expanded="false" onclick={() => (open = true)}>More</button>{/if}</p>{/if}
    {/if}
    <p class="built">{#if folder}<span class="mono">{item.repository}</span> · {/if}{finishedPhases(item.finished)}</p>
  </div>
  <div class="landed">
    <p class="when" data-landed><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3.2L13 5"></path></svg>{landedWords(item.finished)}</p>
    {#if reference?.url}<a class="ref" href={reference.url} target="_blank" rel="noreferrer" data-landing={item.finished.landing?.kind}>{reference.words}<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3H3v10h10v-3M9 3h4v4M13 3L7 9"></path></svg></a>
    {:else if reference}<span class="ref text" data-landing={item.finished.landing?.kind}>{reference.words}</span>{/if}
  </div>
</li>

<style>
  .done { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 4px 32px; padding: 18px 0 14px; border-bottom: 1px solid var(--line); }
  .what { flex: 999 1 420px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .title { font-size: 16px; font-weight: 600; color: var(--muted); overflow-wrap: anywhere; }
  .summary { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--dim); overflow-wrap: anywhere; }
  .summary.cut { display: flex; align-items: baseline; gap: 8px; }
  .summary.cut .text { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .more { flex: none; min-height: 44px; margin: -12px 0; padding: 0 4px; border: 0; background: none; font: inherit; font-size: 13.5px; color: var(--red); cursor: pointer; }
  .more:focus-visible, .ref:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .built { margin: 0; font-size: 13px; color: var(--dim); }
  .mono { font-family: var(--mono); font-size: 12.5px; }
  .landed { flex: 0 0 auto; display: flex; flex-direction: column; align-items: flex-end; }
  .when { margin: 0; display: inline-flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--green); white-space: nowrap; }
  .ref { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; font-size: 13.5px; white-space: nowrap; color: var(--red); }
  .ref.text { color: var(--muted); }
</style>
