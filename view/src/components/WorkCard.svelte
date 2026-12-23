<script lang="ts">
  // The card of one piece of work that has stopped, paused or is waiting for usage: its number and
  // title, how far it got, and what the person can do about it (Kiln Parallel Phases AC-PAGE-01). The
  // run's page has one for each phase side by side, and the same card for the one thing a run that
  // works on a single thing has stopped at; a phase's own page shows it as its body. A state that can
  // move on by itself reads as the last known one while the connection is lost (Kiln Follow Your Run
  // UI, "When the Connection Is Lost").
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { CardEntry } from "../lib/phases-in-progress.js";
  import { capitalized, phaseOfTotal, rowAuditName } from "../lib/progress.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { viewContext } from "../lib/view-context.js";
  import { activityKeyKind } from "../../../src/state/activity-keys.js";
  import Icon from "./Icon.svelte";
  import PhaseCardStop from "./PhaseCardStop.svelte";
  import PhaseCircle from "./PhaseCircle.svelte";
  import StepsRow from "./StepsRow.svelte";

  // `snapshot` as the entry's own work sees it (`phaseSnapshot`). `link`: whether the card opens the work's own page.
  let { snapshot, entry, connected, now, link = false }: { snapshot: Snapshot; entry: CardEntry; connected: boolean; now: number; link?: boolean } = $props();
  const { config, router } = viewContext();
  const STATE_WORDS = { needs_you: "Needs you", pausing: "Pausing", paused: "Paused", interrupted: "Interrupted", waiting: "Waiting for usage", starting: "Starting", billing_held: "Waiting to launch" } as const;
  // Paused once its pause is released; until then a pausing card, whatever the stop Kiln has recorded (Kiln Pause Now).
  const kind = $derived<keyof typeof STATE_WORDS>(entry.headerState === "paused" || entry.headerState === "pausing" ? entry.headerState : entry.state === "working" ? entry.launchHeldByBilling ? "billing_held" : "starting" : entry.state);
  const lost = $derived(!connected && (kind === "pausing" || kind === "waiting" || kind === "starting"));
  // The run's own stop belongs to no piece of work: its body says what it is.
  const ofRun = $derived(activityKeyKind(entry.phaseId) === "run");
  const row = $derived(snapshot.plan?.sections.flatMap(section => section.rows).find(one => one.key === entry.phaseId || one.session === entry.phaseId));
  const title = $derived(row?.title ?? (snapshot.activities ?? snapshot.phases).find(one => one.id === entry.phaseId)?.title ?? capitalized(phaseOfTotal(snapshot, entry.phaseId)));
  // An audit is named with its loop, as its own page names it.
  const audit = $derived((snapshot.activities ?? snapshot.phases).find(one => one.id === entry.phaseId && (one.kind === "delivery_audit" || one.kind === "test_audit")));
  const what = $derived(ofRun ? "the whole run" : audit ? rowAuditName(audit).sentence : phaseOfTotal(snapshot, entry.phaseId));
  const steps = $derived(entry.needsYou?.steps?.length ? entry.needsYou.steps : entry.waiting?.steps?.length ? entry.waiting.steps : entry.steps ?? []);
  const path = $derived(phasePath(config.base, entry.phaseId));
</script>

<section class="card-now" class:stop={kind === "needs_you"} class:rest={kind !== "needs_you"} data-card-kind={kind} aria-label="{capitalized(what)}, {STATE_WORDS[kind].toLowerCase()}">
  <div class="top">
    <div class="name">
      <PhaseCircle id={ofRun ? "!" : row?.circle ?? entry.phaseId} tone="amber" />
      <div class="words"><span class="eyebrow">{lost ? "Last known: " : ""}{kind === "paused" ? "Paused partway" : STATE_WORDS[kind]} · {what}</span>{#if !ofRun}<h2>{title}</h2>{/if}</div>
    </div>
    {#if link}<a class="watch" href={path} onclick={(event) => routedClick(event, router, path)}>Open phase {entry.phaseId}<Icon name="arrow" strokeWidth={1.9} /></a>{/if}
  </div>
  {#if steps.length}<StepsRow {steps} live={false} />{/if}
  {#if kind === "interrupted"}
    <p class="lead">Interrupted. Resume Kiln carries it on.</p>
  {:else}
    <div class="body"><PhaseCardStop {snapshot} {entry} {now} /></div>
  {/if}
</section>

<style>
  .card-now { padding: 24px clamp(16px, 4vw, 28px); border-radius: 18px; background: var(--deep); border: 1px solid var(--line-strong); display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .card-now.stop { border-color: var(--amber-border); }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
  .name { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  h2 { margin: 0; font-size: 19px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .lead { margin: 0; font-size: 14px; color: var(--text); }
  .watch { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; color: var(--red); text-decoration: none; }
  /* What a stop holds sits in the card: its own cards lose their frame and its headings come down to the card's size. */
  .body :global(.card) { padding: 0; border: 0; background: none; box-shadow: none; }
  .body :global(h2) { font-size: 19px; }
  .body :global(h1) { font-size: 22px; }
</style>
