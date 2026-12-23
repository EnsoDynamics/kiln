<script lang="ts">
  // The session page (Kiln Follow Your Run UI AC-SAME-02, AC-SAME-03, AC-SESSION-02): one session closer
  // up, under the same header and bar as the run, which stay the whole run's, with a tab for each phase
  // in progress. Work that needs the person or waits while other phases run beside it shows its own card
  // here too, above its session, with what they can do about it.
  import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
  import PrdPage from "../components/PrdPage.svelte";
  import SessionBody from "../components/SessionBody.svelte";
  import WorkCard from "../components/WorkCard.svelte";
  import { onlyStop, phaseSnapshot, stateWord, withoutCommands } from "../lib/phases-in-progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { viewContext } from "../lib/view-context.js";

  // `progress`: the phase in progress the page is about, while phases run side by side. `line`: where to open its output.
  let { snapshot, phaseId, execution, line, progress, connected, now, lastSeenAt }: { snapshot: Snapshot; phaseId: string; execution?: string | undefined; line?: number | undefined; progress?: PhaseInProgressView | undefined; connected: boolean; now: number; lastSeenAt?: number | undefined } = $props();
  const { config, router, recoveryPages } = viewContext();
  const id = $derived(progress?.phaseId ?? phaseId);
  const own = $derived.by(() => { const shown = progress ? phaseSnapshot(snapshot, progress) : snapshot; return connected ? shown : withoutCommands(shown); });
  const stop = $derived.by(() => { const one = onlyStop(own) ?? (progress?.launchHeldByBilling && !progress.current ? progress : undefined); return one && one.phaseId === id ? progress ? { ...progress, ...(own.needsYou ? { needsYou: own.needsYou } : {}) } : one : undefined; });
  // While it is still pausing with its session, the session itself stays on show.
  const pausing = $derived(progress?.headerState === "pausing" && !!progress.current);
  // Paused work has its note, its Resume and its command on the page itself, unless something has to be settled first.
  const page = $derived(stop && recoveryPages?.of(stop.key));
  const live = $derived(own.liveControl);
  const settles = $derived(stop?.headerState !== "paused" || !!live?.reviewRequired?.length || !!live?.takeover?.history && !!stop.needsYou?.carryOn || !!page?.choice || !!page?.rechecked || !!stop.needsYou?.attended || !!stop.needsYou?.locate?.length);
  const carded = $derived(!!stop && !pausing && settles && (!!progress || stop.headerState === "paused"));

  // A phase that ends keeps its tab until the person leaves the page.
  const inProgress = $derived((snapshot.work ?? []).filter(card => card.kind === "phase" && card.state !== "next").map(({ key, title, state }) => ({ key, title, state })));
  let seen = $state<{ key: string; title: string }[]>([]);
  $effect(() => { const more = inProgress.filter(one => !seen.some(tab => tab.key === one.key)); if (more.length) seen = [...seen, ...more.map(({ key, title }) => ({ key, title }))]; });
  const tabs = $derived([...inProgress.map(one => ({ ...one, word: one.state === "running" ? undefined : stateWord(one.state, connected) })), ...seen.filter(one => !inProgress.some(tab => tab.key === one.key)).map(one => ({ ...one, state: "done" as const, word: "Done" }))]
    .sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true })));
</script>

{#snippet session()}
  {#if tabs.length > 1 && tabs.some(tab => tab.key === id)}
    <nav class="tabs" aria-label="Phases in progress">
      {#each tabs as tab (tab.key)}{@const path = phasePath(config.base, tab.key)}<a class="tab" href={path} aria-current={tab.key === id ? "page" : undefined} data-session-tab={tab.key} onclick={(event) => routedClick(event, router, path)}>{tab.key}<span class="title">{" "}· {tab.title}</span>{#if tab.word}<span class="state" class:quiet={tab.state === "done"}>{" "}· {tab.word}</span>{/if}</a>{/each}
    </nav>
  {/if}
  {#key id}
    {#if carded}<fieldset disabled={!connected}><WorkCard snapshot={own} entry={stop!} {connected} {now} /></fieldset>{/if}
    <SessionBody snapshot={own} phaseId={id} {execution} {progress} entry={stop} {carded} {connected} {now} {line} />
  {/key}
{/snippet}

<PrdPage {snapshot} {connected} {now} {lastSeenAt} page="session" {session} sessionOf={id} />

<style>
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
  .tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--line); }
  .tab { display: inline-flex; align-items: center; min-height: 44px; margin-bottom: -1px; padding: 0 16px; border-bottom: 2px solid transparent; color: var(--dim); font-size: 15px; font-weight: 500; text-decoration: none; white-space: pre; }
  .tab:hover { color: var(--text); }
  .tab[aria-current] { color: var(--text); font-weight: 600; border-bottom-color: var(--red); }
  .state { font-size: 13px; font-weight: 500; color: var(--amber); }
  .state.quiet { color: var(--dim); }
  @media (max-width: 560px) { .tabs { flex-direction: column; gap: 0; } .tab { display: block; box-sizing: border-box; min-height: 40px; padding: 8px 12px; margin-bottom: 0; border-bottom: 0; border-left: 2px solid transparent; white-space: normal; } .tab[aria-current] { border-left-color: var(--red); } }
</style>
