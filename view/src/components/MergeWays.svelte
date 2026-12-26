<script lang="ts">
  // What the merge's card says and offers, by where the merge stands (Kiln Follow Your Run UI
  // AC-MERGE-01, AC-MERGE-02): what a press would do and why Kiln didn't merge by itself, the session
  // to watch while it runs, then its summary and that nothing is left for Kiln to do.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { merge as pressMerge } from "../lib/api.js";
  import type { NewPhasesCheck } from "../lib/new-phases-check.svelte.js";
  import { NEXT_WORDS } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { atTime } from "../lib/time.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import Icon from "./Icon.svelte";
  import RowModel from "./RowModel.svelte";
  import TerminalWays from "./TerminalWays.svelte";

  // `check`: the finished page's own check, which Check now makes again. `reading`: the card stands on the session's own page.
  let { snapshot, card, merge, check, connected, now, reading = false }: { snapshot: Snapshot; card: WorkCardView; merge: NonNullable<WorkCardView["merge"]>; check?: NewPhasesCheck | undefined; connected: boolean; now: number; reading?: boolean } = $props();
  const { config, router } = viewContext();
  const lock = instructionLock();
  const path = $derived(phasePath(config.base, card.key));
  // The strip names what the merge runs on; this says why, when that isn't simply its first choice (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04).
  const model = $derived(snapshot.afterDelivery?.mergeModel);
  const explained = $derived(!!model && (!!model.forecast || !!model.problem || !!model.claudeCodeMissing || !!model.fallback));
  let pressing = $state(false);
  let problem = $state<string | undefined>();
  async function press() {
    if (!connected || lock.on || pressing) return;
    pressing = true; problem = undefined;
    try { const answer = await pressMerge(config); if (!answer.ok) problem = answer.reason; }
    finally { pressing = false; }
  }
</script>

{#snippet links(lead: boolean)}
  {#each merge.pulls as pull, index (`${pull.repository}#${pull.number}`)}<a class="button" class:solid={lead && index === 0} href={pull.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} strokeWidth={1.8} />#{pull.number} on GitHub</a>{/each}
{/snippet}

<div class="merge" data-merge-stage={merge.stage}>
  {#if merge.stage === "waiting"}
    {#if merge.held}<div class="held" data-auto-merge-held><strong>Not merged automatically</strong><p>{merge.held}</p></div>{/if}
    {#if merge.sentence}<p class="sentence">{merge.sentence}</p>{/if}
    <div class="row">
      {#if merge.press}<button type="button" class="button solid primary" class:busy={pressing} aria-busy={pressing} disabled={!connected || lock.on || pressing || !merge.press.available} title={merge.press.reason} data-merge onclick={press}>{pressing ? "Starting…" : merge.press.label}</button>{/if}
      {@render links(!merge.press)}
    </div>
    {#if merge.press && model && explained}<div data-merge-model><RowModel {model} underway={true} /></div>{/if}
    {#if merge.press?.reason}<p class="quiet">{merge.press.reason}</p>{/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    <TerminalWays answer={card.terminal} />
    {#if merge.checkNow && check}
      <p class="quiet">{#if merge.press}Merged it yourself?{" "}{/if}<button class="link" type="button" disabled={!connected || lock.on || check.busy} data-check-now onclick={() => check.now(true)}>{check.busy ? "Checking…" : "Check now"}</button></p>
      {#if check.problem}<p class="problem" role="alert">{check.problem}</p>{/if}
    {/if}
  {:else if merge.stage === "merging"}
    {#if card.next === "exiting"}<p class="quiet lead" data-next="exiting">{NEXT_WORDS.exiting}</p>
    {:else if merge.startedByKiln}<p class="quiet" data-auto-merge-line>Merge automatically is on, so Kiln started the merge {atTime(merge.startedByKiln, new Date(now))}.</p>{/if}
    <div class="row">
      {#if card.session && !reading}<a class="button watch solid" href={path} onclick={(event) => routedClick(event, router, path)}>Watch the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
      {@render links(false)}
    </div>
    {#if card.message.reason && card.next !== "exiting"}<p class="quiet">{card.message.reason}</p>{/if}
  {:else}
    {#if merge.summary}<div class="summary" data-merge-summary><h3 class="eyebrow">The merge session’s summary</h3><p>{merge.summary}</p></div>{/if}
    {#if merge.mergedByKiln}<p class="quiet" data-auto-merge-line>{merge.mergedByKiln}</p>{/if}
    {#each merge.lines ?? [] as line (line)}<p class="sentence">{line}</p>{/each}
    {#if merge.pulls.length || card.session}
      <div class="row">
        {#if card.session && !reading}<a class="button" href={path} onclick={(event) => routedClick(event, router, path)}>Read the session<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
        {@render links(false)}
      </div>
    {/if}
    {#if merge.nothingLeft}<p class="quiet" data-nothing-left>{merge.nothingLeft}</p>{/if}
  {/if}
</div>

<style>
  .merge { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  p { margin: 0; overflow-wrap: anywhere; }
  .held { padding: 12px 14px; border-radius: 12px; border: 1px solid var(--amber-border); display: flex; flex-direction: column; gap: 4px; }
  .held strong { font-size: 15px; font-weight: 600; color: var(--amber); }
  .held p { font-size: 14px; line-height: 1.55; color: var(--muted); }
  .sentence { font-size: 16px; line-height: 1.6; color: var(--text); }
  .row { display: flex; flex-wrap: wrap; gap: 10px; }
  .watch.solid, .primary.solid:not(:disabled) { background: var(--red); border-color: var(--red); color: var(--bg); }
  .watch.solid:hover, .primary.solid:not(:disabled):hover { background: var(--red-hover); }
  .quiet { font-size: 13px; line-height: 1.55; color: var(--dim); }
  .problem { font-size: 13.5px; color: var(--amber); }
  .summary { display: flex; flex-direction: column; gap: 6px; }
  .summary h3 { font-size: 11.5px; }
  .summary p { font-size: 16px; line-height: 1.6; color: var(--text); white-space: pre-wrap; }
  .link { background: none; border: 0; padding: 4px 0; font: inherit; color: var(--muted); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:disabled { color: var(--dim); cursor: default; }
  @media (max-width: 640px) { .row > .button { flex: 1 1 auto; } }
</style>
