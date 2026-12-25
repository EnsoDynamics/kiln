<script lang="ts">
  // The session page (Kiln Follow Your Run UI AC-SAME-02, AC-SAME-03, AC-SESSION-02): one session closer
  // up, under the same header and bar as the run, which stay the whole run's, with a tab for each phase
  // in progress. Work that needs the person or waits while other phases run beside it shows its own card
  // here too, above its session, with what they can do about it. Alone it doesn't: its card is one press away.
  import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
  import PrdPage from "../components/PrdPage.svelte";
  import SessionBody from "../components/SessionBody.svelte";
  import ProgressCard from "../components/ProgressCard.svelte";
  import { phaseSnapshot, stateWord, withoutCommands } from "../lib/phases-in-progress.js";
  import { sessionRow } from "../lib/plan.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { viewContext } from "../lib/view-context.js";

  // `progress`: the phase in progress the page is about, while phases run side by side. `line`: where to open its output. `session`: an earlier session of the work to open in place of the latest.
  let { snapshot, phaseId, execution, line, session: asked, progress, connected, now, lastSeenAt }: { snapshot: Snapshot; phaseId: string; execution?: string | undefined; line?: number | undefined; session?: string | undefined; progress?: PhaseInProgressView | undefined; connected: boolean; now: number; lastSeenAt?: number | undefined } = $props();
  const { config, router, recoveryPages } = viewContext();
  const id = $derived(progress?.phaseId ?? phaseId);
  const own = $derived.by(() => { const shown = progress ? phaseSnapshot(snapshot, progress) : snapshot; return connected ? shown : withoutCommands(shown); });
  const card = $derived(own.work?.find(one => one.key === id && one.state !== "next" && one.state !== "done" && one.merge?.stage !== "waiting"));
  const page = $derived(card && recoveryPages?.of(card.entryKey));
  const live = $derived(own.liveControl);
  const stop = $derived(own.needsYou);
  // Paused work has its note, its Resume and its command on the page itself, and so has a stop with a reply, unless something has to be settled first.
  const settles = $derived(!!live?.reviewRequired?.length || !!live?.takeover?.history && !!stop?.carryOn || !!page?.choice || !!stop?.attended || !!stop?.locate?.length);
  const carded = $derived(!execution && !!card && (card.state === "paused" ? settles : card.state === "needs_you" && (!!page?.choice || !!live?.reviewRequired?.length) || !!progress && (card.state === "needs_you" || card.state === "waiting" || !!card.launchHeld)));

  // The rest of a last message its card cut short, asked for on this page: the output below opens at it.
  let asking = $state<{ work: string; line: number; session: string | undefined; press: number }>();
  const more = $derived(asking?.work === id ? asking : undefined);

  // A phase that ends keeps its tab until the person leaves the page. One that gave its place back before it started, or that its session split, hasn't ended.
  const inProgress = $derived((snapshot.work ?? []).filter(card => card.kind === "phase" && card.state !== "next").map(({ key, title, state }) => ({ key, title, state })));
  let seen = $state<{ key: string; title: string }[]>([]);
  $effect(() => { const more = inProgress.filter(one => !seen.some(tab => tab.key === one.key)); if (more.length) seen = [...seen, ...more.map(({ key, title }) => ({ key, title }))]; });
  const tabs = $derived([...inProgress.map(one => ({ ...one, word: one.state === "running" ? undefined : stateWord(one.state, connected) })), ...seen.filter(one => !inProgress.some(tab => tab.key === one.key) && sessionRow(snapshot, one.key)?.state === "done").map(one => ({ ...one, state: "done" as const, word: "Done" }))]
    .sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true })));
</script>

{#snippet session()}
  {#if tabs.length > 1 && tabs.some(tab => tab.key === id)}
    <nav class="tabs" aria-label="Phases in progress">
      {#each tabs as tab (tab.key)}{@const path = phasePath(config.base, tab.key)}<a class="tab" href={path} aria-current={tab.key === id ? "page" : undefined} data-session-tab={tab.key} onclick={(event) => routedClick(event, router, path)}>{tab.key}<span class="title">{" "}· {tab.title}</span>{#if tab.word}<span class="state" class:quiet={tab.state === "done"}>{" "}· {tab.word}</span>{/if}</a>{/each}
    </nav>
  {/if}
  {#key id}
    {#if carded}<fieldset disabled={!connected}><ProgressCard snapshot={own} card={card!} {connected} {now} reading onmore={(line, session) => { asking = { work: id, line, session, press: (asking?.press ?? 0) + 1 }; }} /></fieldset>{/if}
    <SessionBody snapshot={own} phaseId={id} {execution} {progress} {carded} {connected} {now} line={more?.line ?? line} asked={more ? more.session : asked} opened={more?.press} />
  {/key}
{/snippet}

<PrdPage {snapshot} {connected} {now} {lastSeenAt} page="session" {session} sessionOf={id} />

<style>
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
  .tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--line); }
  .tab { display: inline-flex; align-items: center; min-height: 44px; margin-bottom: -1px; padding: 0 16px; border-bottom: 2px solid transparent; color: var(--dim); font-size: 15px; font-weight: 500; text-decoration: none; min-width: 0; max-width: 100%; box-sizing: border-box; white-space: pre-wrap; overflow-wrap: anywhere; }
  .tab:hover { color: var(--text); }
  .tab[aria-current] { color: var(--text); font-weight: 600; border-bottom-color: var(--red); }
  .state { font-size: 13px; font-weight: 500; color: var(--amber); }
  .state.quiet { color: var(--dim); }
  @media (max-width: 560px) { .tabs { flex-direction: column; gap: 0; } .tab { display: block; box-sizing: border-box; min-height: 40px; padding: 8px 12px; margin-bottom: 0; border-bottom: 0; border-left: 2px solid transparent; white-space: normal; } .tab[aria-current] { border-left-color: var(--red); } }
</style>
