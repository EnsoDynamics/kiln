<script lang="ts">
  // The frame every page of a PRD shares (Kiln Follow Your Run UI AC-SAME-02, AC-SAME-03): the
  // header, the lost-connection notice, the bar, then the page's own parts. The start page has its
  // tabs on the left with the start card and the accounts on the right, and the run page its cards
  // with the accounts beside them, then the tabs across the page; from 960 pixels down, one column. A session page
  // passes its body alone. Pressing a part of the bar or its marker brings what it names into view,
  // from a session page by way of the run.
  import { tick, type Snippet } from "svelte";
  import type { JourneyPart } from "../../../src/engine/run-view.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { phaseName } from "../lib/progress.js";
  import { tabPath, type PageTab, type Reveal } from "../lib/router.svelte.js";
  import { viewContext } from "../lib/view-context.js";
  import DisconnectedBanner from "./DisconnectedBanner.svelte";
  import JourneyBar from "./JourneyBar.svelte";
  import PageTabs from "./PageTabs.svelte";
  import Plan from "./Plan.svelte";
  import RunHeader from "./RunHeader.svelte";
  import RunHeld from "./RunHeld.svelte";

  let { snapshot, connected, now, lastSeenAt, page, models, settings, review, start, cards, accounts, session, sessionOf, below }: {
    snapshot: Snapshot; connected: boolean; now: number; lastSeenAt?: number | undefined; page: "start" | "run" | "session";
    models?: Snippet; settings?: Snippet;
    /** The Review tab, while there is a review to answer. */
    review?: Snippet | undefined;
    /** The start page's card with the start button, which leaves out the link to the open tab. */
    start?: Snippet<[PageTab]>;
    /** The run page's cards: work in progress, stops, and the delivery. */
    cards?: Snippet;
    accounts?: Snippet;
    /** A session page's body. */
    session?: Snippet;
    /** The work a session page is about. */
    sessionOf?: string;
    /** Under everything else on the page. */
    below?: Snippet;
  } = $props();
  const { config, router, planSections } = viewContext();
  const tabs = $derived<{ key: PageTab; body: Snippet }[]>([{ key: "plan", body: planTab }, ...(models ? [{ key: "models" as const, body: models }] : []), ...(settings ? [{ key: "settings" as const, body: settings }] : []), ...(review ? [{ key: "review" as const, body: review }] : [])]);
  const own = $derived<PageTab>(page === "run" ? "plan" : review ? "review" : "models");
  const open = $derived(router?.tab && tabs.some(tab => tab.key === router.tab) ? router.tab : own);

  // The one piece of work the lost page was showing; several name themselves in the header.
  const inView = $derived(sessionOf ?? (page === "start" || snapshot.inProgress?.length ? undefined : snapshot.needsYou?.phaseId ?? snapshot.waiting?.phaseId ?? snapshot.current?.phaseId));

  function openTab(tab: PageTab): void {
    if (tab !== open) router?.go(tabPath(config.base, tab));
  }

  function show(what: Reveal): void {
    if (!router) return;
    if ("section" in what) planSections?.open(what.section);
    router.reveal = what;
    if ("section" in what) { if (page === "session" || open !== "plan") router.go(tabPath(config.base, "plan")); }
    else if (page === "session") router.go(config.base);
    // On the start page a review's work stands on its tab, beside the start card.
    else if (review && what.place !== "start-card" && open !== "review") router.go(tabPath(config.base, "review"));
  }
  const showPart = (part: JourneyPart) => show({ section: part.key });
  function showMarked(): void {
    const { target } = snapshot.journey!.marker;
    show({ place: target.place === "start" ? "start-card" : target.place === "offer" ? "new-phases" : target.place === "stop" ? "run-stops" : `work-${target.place === "work" ? target.key : ""}` });
  }

  // Once the page a press leads to is drawn, what it names is scrolled into view.
  $effect(() => {
    const what = router?.reveal;
    if (!what || page === "session") return;
    void tick().then(() => {
      if (router!.reveal !== what) return;
      router!.reveal = undefined;
      const named = "section" in what ? document.getElementById(`plan-${what.section}`) : document.getElementById(what.place) ?? document.getElementById(page === "start" ? "start-card" : "run-cards");
      named?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  });
</script>

{#snippet planTab()}<Plan {snapshot} {connected} {now} />{/snippet}

<main class="prd" data-page={page}>
  <RunHeader {snapshot} {connected} {now} />
  {#if !connected && lastSeenAt !== undefined}<DisconnectedBanner {lastSeenAt} phaseClause={inView === undefined ? undefined : phaseName(inView, snapshot)} {now} />{/if}
  <JourneyBar {snapshot} {connected} {now} onPart={showPart} onMarker={showMarked} />
  <RunHeld {snapshot} {connected} {now} />
  {#if page === "session"}
    <div class="session">{@render session?.()}</div>
  {:else}
    <!-- With the connection lost every control that needs Kiln stays in place and can't be pressed. -->
    <div class="columns {page}">
      {#if cards}<fieldset class="cards" id="run-cards" disabled={!connected}>{@render cards()}</fieldset>{/if}
      <div class="side">
        {#if start}<fieldset class="start-card" id="start-card" disabled={!connected}>{@render start(open)}</fieldset>{/if}
        {@render accounts?.()}
      </div>
      <div class="tabbed"><PageTabs {tabs} {open} count={snapshot.plan?.count} onOpen={openTab} /></div>
    </div>
  {/if}
  {@render below?.()}
</main>

<style>
  .prd { max-width: 1240px; margin: 0 auto; padding: 12px clamp(16px, 4vw, 32px) 64px; box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; }
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
  .columns { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  .cards, .side, .tabbed, .session { min-width: 0; display: flex; flex-direction: column; gap: 14px; }
  .cards, .start-card { scroll-margin-top: 16px; }
  .start-card { display: flex; flex-direction: column; gap: 18px; }
  /* One column: the start card, then the tabs with the review to read, then the accounts. */
  @media (max-width: 959.98px) {
    .columns.start .side { display: contents; }
    .columns.start .side > :global(*) { order: 2; }
    .columns.start .side > .start-card { order: 0; }
    .columns.start .tabbed { order: 1; }
  }
  @media (min-width: 960px) {
    .columns { grid-template-columns: minmax(0, 1fr) 320px; }
    .columns.run { grid-template-areas: "cards side" "tabs tabs"; }
    .columns.start { grid-template-areas: "tabs side"; }
    .cards { grid-area: cards; }
    .side { grid-area: side; }
    .tabbed { grid-area: tabs; }
    /* The start card stays in view as the page scrolls while the two columns stand side by side. The column scrolls by itself when the card and the accounts are taller than the window, so neither covers the other. */
    .columns.start .side { position: sticky; top: 16px; max-height: calc(100vh - 80px); overflow-y: auto; scrollbar-width: thin; }
    .columns.start .side > :global(*) { flex-shrink: 0; }
  }
</style>
