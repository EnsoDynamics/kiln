<script lang="ts">
  // What GitHub itself says of each pull request (Kiln Follow Your Run UI AC-MERGE-03), in the order
  // they merge: whether it is up to date with its base branch, how the checks on its last push stand,
  // each listed on request, and whether it is merged, with when Kiln last read it.
  import { SvelteSet } from "svelte/reactivity";
  import type { GithubRead, MergePullView } from "../../../src/engine/merge-card.js";
  import { capitalized } from "../lib/progress.js";
  import { atTime } from "../lib/time.js";
  import Icon from "./Icon.svelte";

  let { pulls, now }: { pulls: readonly MergePullView[]; now: number } = $props();
  const opened = new SvelteSet<string>();
  const keyOf = (pull: MergePullView) => `${pull.repository}#${pull.number}`;
  const at = (iso: string) => atTime(iso, new Date(now));
  /** "From GitHub at 7:58 PM", or the last reading beside the time GitHub didn't answer. */
  const readLine = (read: GithubRead) => read.failedAt ? `${read.at ? `Last read ${at(read.at)}. ` : ""}GitHub didn’t answer ${at(read.failedAt)}.` : read.at ? `From GitHub ${at(read.at)}` : "Not read from GitHub yet";
</script>

<div class="github" data-github-facts>
  {#each pulls as pull (keyOf(pull))}
    {@const key = keyOf(pull)}
    <section aria-label="What GitHub says of {pull.repository} #{pull.number}" data-github-pull={pull.number}>
      <h3 class="eyebrow">{pull.heading}</h3>
      <p class="read" class:amber={!!pull.read.failedAt} title={pull.read.problem} data-github-read>{readLine(pull.read)}</p>
      <ul>
        {#each pull.rows as row (row.key)}
          <li class:done={row.done} class:problem={row.mark === "problem"} class:running={row.mark === "running"} data-github-row={row.key}>
            <span class="mark" aria-hidden="true">{#if row.done}<Icon name="check" size={11} strokeWidth={2} />{:else if row.mark === "problem"}!{/if}</span>
            <div><strong>{row.title}</strong><span class="sr">{row.done ? ", yes" : row.mark === "problem" ? ", a problem" : row.mark === "running" ? ", running" : ", not yet"}</span>
              {#if row.line}<p>{row.line}{#if row.at}{" "}{at(row.at)}{/if}{#if row.after}{" "}· <span class="mono">{row.after}</span>{/if}</p>{/if}
              {#if row.read}<p class="amber" title={row.read.problem}>{readLine(row.read)}</p>{/if}
              {#if row.checks}
                <button type="button" class="see" aria-expanded={opened.has(key)} onclick={() => { if (!opened.delete(key)) opened.add(key); }}>{opened.has(key) ? "Hide them" : row.checks.length === 1 ? "See it" : `See all ${row.checks.length}`}</button>
                {#if opened.has(key)}<ul class="checks" data-github-checks>{#each row.checks as check (JSON.stringify([check.workflow, check.name]))}<li><span class="name">{#if check.url}<a href={check.url} target="_blank" rel="noopener noreferrer">{check.workflow ? `${check.workflow} / ` : ""}{check.name}</a>{:else}{check.workflow ? `${check.workflow} / ` : ""}{check.name}{/if}</span><span class="state {check.state}">{capitalized(check.state)}</span></li>{/each}</ul>{/if}
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<style>
  .github { display: flex; flex-direction: column; gap: 22px; min-width: 0; }
  section { display: flex; flex-direction: column; min-width: 0; }
  h3 { font-size: 11.5px; overflow-wrap: anywhere; }
  .read { margin: 3px 0 9px; font-size: 13px; line-height: 1.5; color: var(--dim); }
  ul { list-style: none; margin: 0; padding: 0; }
  section > ul > li { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 12px; padding: 12px 0; border-top: 1px solid var(--line); }
  .mark { width: 22px; height: 22px; box-sizing: border-box; border-radius: 999px; border: 1px dashed var(--line-stronger); display: inline-flex; align-items: center; justify-content: center; color: var(--green); }
  .done > .mark { border-color: transparent; background: rgba(156, 196, 154, 0.16); }
  .problem > .mark { border-color: transparent; background: rgba(230, 180, 80, 0.16); color: var(--amber); font-size: 12px; font-weight: 700; line-height: 1; }
  .running > .mark { border: 2px solid var(--red); }
  strong { font-size: 15px; font-weight: 600; line-height: 1.45; color: var(--dim); overflow-wrap: anywhere; }
  .done strong { color: var(--text); }
  .problem strong { color: var(--amber); }
  .running strong { color: var(--red); }
  li p { margin: 2px 0 0; font-size: 13.5px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  .read.amber, li p.amber { color: var(--amber); }
  .mono { font-size: 12.5px; }
  .see { margin: 4px 0 0; padding: 4px 0; background: none; border: 0; font: inherit; font-size: 13px; color: var(--muted); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .see:hover { color: var(--text); }
  .checks { margin-top: 4px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
  .checks li { display: flex; justify-content: space-between; gap: 12px; }
  .name { min-width: 0; overflow-wrap: anywhere; color: var(--muted); }
  .name a { color: inherit; }
  .state { flex: 0 0 auto; color: var(--dim); }
  .state.passed { color: var(--green); }
  .state.failed { color: var(--amber); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
