<script lang="ts">
  // A Finished line, one row (Kiln Home Find Your Work AC-FINISHED-01; Kiln Home Next Step AC-FIN-01, AC-FIN-02): its title, its
  // repository in a folder of repositories, where and when its build (or a plan's final cancellation) reached the shared branch,
  // and a link to the pull request, merge or commit that brought it there. No summary, no count of phases, no track and no button.
  import type { HomeItem } from "../../../src/home/scan.js";
  import { landedWords, landingReference } from "../lib/home.js";

  let { item, repository }: { item: HomeItem & { finished: NonNullable<HomeItem["finished"]> }; repository?: string | undefined } = $props();
  const reference = $derived(landingReference(item.finished));
</script>

<li class="done" data-item={item.id} data-group="finished">
  <strong class="title">{item.title}{#if repository}<span class="repo mono">{repository}</span>{/if}</strong>
  <div class="landed">
    <p class="when" data-landed><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3.2L13 5"></path></svg>{landedWords(item.finished)}</p>
    {#if reference?.url}<a class="ref" href={reference.url} target="_blank" rel="noreferrer" data-landing={item.finished.landing?.kind}>{reference.words}<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3H3v10h10v-3M9 3h4v4M13 3L7 9"></path></svg></a>
    {:else if reference}<span class="ref text" data-landing={item.finished.landing?.kind}>{reference.words}</span>{/if}
  </div>
</li>

<style>
  .done { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 32px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .title { flex: 999 1 320px; min-width: 0; font-size: 16px; font-weight: 600; color: var(--muted); overflow-wrap: anywhere; }
  .repo { margin-left: 8px; font-size: 13px; font-weight: 400; color: var(--dim); overflow-wrap: anywhere; }
  .mono { font-family: var(--mono); }
  .landed { flex: 0 1 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 24px; }
  .when { margin: 0; display: inline-flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--green); white-space: nowrap; }
  .ref { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; font-size: 13.5px; white-space: nowrap; color: var(--red); }
  .ref:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .ref.text { color: var(--muted); }
</style>
