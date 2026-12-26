<script lang="ts">
  // The home screen (Kiln Home Status and Navigation AC-TRACK-01 to 05, AC-GROUP-01 to 05,
  // AC-DONE-01, AC-BRANCH-02, AC-ASIDE-01 to 04; the prototype; Kiln Requirements Stages AC-HOME-01
  // to 13): what Kiln found where `kiln` was run, from one repository or every repository directly
  // inside a folder, grouped by what the person does next. Each line shows its title and buttons, its
  // summary with More where it is cut and its branch, documents and last change (LineDetails), its next step
  // (NextStepLine) and its track (HomeTrack) where it has one (Kiln Home Next Step AC-NEXT-01, AC-PATH-01, AC-LINE-01 to 04;
  // Kiln Home Find Your Work AC-FACTS-01, AC-TRACK-01). Finished and Set aside fold shut at the end.
  // Finding work (Kiln Home Find Your Work AC-READING-01 to 04, AC-SEARCH-01 to 03, AC-RECENT-01 to 03, AC-TOP-01, AC-TOP-02):
  // one progress line stays at the top until Kiln has finished reading, a search field narrows every group as the person types,
  // and the lines changed most recently are listed again under Needs you, each row with the line's own button. Each line opens in a Kiln of its own, shown in this tab (AC-NAV-01). The
  // list keeps itself current, and each origin is fetched whenever the page is shown (AC-FETCH-01).
  // Exit Kiln in the header opens the exit page at /home/exit (AC-EXIT-02 to 06); while the home waits
  // to exit the list says so (AC-EXIT-05), and once it has exited the page says what exited (AC-EXIT-07).
  // A Finished line is a record with no track or button (Kiln Home Next Step AC-FIN-01): FinishedLine.
  // Lines under Idle, Ready to start and Not ready yet carry Why is this here?, first among their buttons, which opens
  // WhyPanel under the line's track, or under its next step where it has none (Kiln Home Why Is This Here AC-WHY-01 to 03).
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import type { ExitMode, ExitNotice } from "../../../src/engine/engine.js";
  import ExitPage from "../components/ExitPage.svelte";
  import { exitedLabel, exitHome, HOME_EXIT_PATH, homeWaitingText, keepHomeOpen, keepsRunningText, stopLine } from "../lib/exit.js";
  import { Router, routeOf } from "../lib/router.svelte.js";
  import Exited from "./Exited.svelte";
  import type { HomeList } from "../../../src/home/home.js";
  import type { HomeItem } from "../../../src/home/scan.js";
  import CopyButton from "../components/CopyButton.svelte";
  import FinishedLine from "../components/FinishedLine.svelte";
  import Icon from "../components/Icon.svelte";
  import HomeTrack from "../components/HomeTrack.svelte";
  import LineDetails from "../components/LineDetails.svelte";
  import NextStepLine from "../components/NextStepLine.svelte";
  import Pill, { type PillTone } from "../components/Pill.svelte";
  import TopBar from "../components/TopBar.svelte";
  import KilnUpdateStrip from "../components/KilnUpdateStrip.svelte";
  import { KilnUpdateState, pillVersion, type KilnUpdateView } from "../lib/kiln-update.svelte.js";
  import { keepsBuildingText } from "../../../src/kiln-update-text.js";
  import WhyPanel, { type WhyPanelState } from "../components/WhyPanel.svelte";
  import { hasWhy } from "../../../src/home/why.js";
  import type { PageConfig } from "../lib/api.js";
  import { planReadRouteText } from "../lib/models.js";
  import { allLines, type Group } from "../../../src/home/place.js";
  import { Heartbeat } from "../lib/heartbeat.js";
  import { atItFor, bringInPrompt, doingWords, fetchWords, GROUP_HEADINGS, lastChangedWords, OPEN_GROUPS, repositoryFilters, repositoryLabel, unreachableWords } from "../lib/home.js";
  import { matchWords, nextReadingRecord, noMatchWords, planIsReading, readingProgress, recentlyChanged, searchHint, searchText, shownLines } from "../lib/home-find.js";

  // `initial`: a list to show before the event stream's first, as the screen tests render it; `path`
  // the address to render at before the router reads the browser's, and `exited` a notice already heard.
  let { config, initial, path, exited: heard, connected: initialConnected, now: initialNow, lastSeenAt }: { config: PageConfig; initial?: HomeList; path?: string; exited?: ExitNotice; connected?: boolean; now?: number; lastSeenAt?: number } = $props();
  const router = new Router("/home");
  // svelte-ignore state_referenced_locally
  if (path) router.route = routeOf(path, "/home");
  // svelte-ignore state_referenced_locally
  let exited = $state<ExitNotice | undefined>(heard);
  let pressing = $state<ExitMode | "keep_open">();
  let exitProblem = $state<string>();
  // The newer Kiln this home screen is handing over to (Kiln One Home Screen AC-ONE-02): the page moves to it once it answers.
  let movingTo = $state<string | undefined>();
  // Kiln's own updates: the strip under the top bar and, after Later, the pill (Kiln Update Notice).
  const update = untrack(() => new KilnUpdateState(config));
  // Update Kiln is starting this home screen again: the list stays, under the strip's "Starting Kiln…", until the page
  // reloads onto the new one (AC-UPD-08).
  let movingByUpdate = $state(false);
  let movingLost = $state(false);
  let moving: ReturnType<typeof setInterval> | undefined;
  // svelte-ignore state_referenced_locally
  let list = $state<HomeList | undefined>(initial);
  // svelte-ignore state_referenced_locally
  let connected = $state(initialConnected ?? !!initial);
  let selectedCheckout = $state<string>();
  // The search text (AC-SEARCH-01), page state gone when the page is left; the names of the repositories nothing was found in, shown on request (AC-TOP-02).
  let query = $state("");
  let othersShown = $state(false);
  // The ids of the lines that have said Checking next step… since the progress line showed, cleared when it leaves (AC-READING-01).
  let reading = $state<string[]>([]);
  $effect(() => {
    const shown = router.route.screen !== "exit" && !exited && (!movingTo || movingByUpdate) ? list : undefined;
    reading = shown ? untrack(() => nextReadingRecord(shown, reading)) : [];
  });
  let reason = $state("");
  let opening = $state<string | undefined>();
  // Why the last line pressed didn't open, shown under that line rather than in `reason` at the top
  // of the page. Every refusal from /api/home/open lands here: a dirty checkout, a plan too large to
  // read, the home screen not answering. The top of the page is out of view from a button lower
  // down, and the tab opened for the Kiln can be left in front of the list, so a reason shown there
  // reached only the terminal. `reason` stays for failures that belong to no line (Read again).
  // When merging a change to how a line opens (in a new tab or in this one), keep this: whatever
  // `open` does, its failure branches set `failed`, not `reason`.
  let failed = $state<{ id: string; reason: string } | undefined>();
  let source: EventSource | undefined;
  let stopRouting: (() => void) | undefined;
  // svelte-ignore state_referenced_locally
  let lastEventAt = $state<number | undefined>(lastSeenAt);
  // svelte-ignore state_referenced_locally
  let now = $state(initialNow ?? Date.now());
  const shownNow = $derived(connected ? now : (lastEventAt ?? now));
  let ticker: ReturnType<typeof setInterval> | undefined;
  // The folded groups, and the line just set aside, which Undo puts back (AC-ASIDE-02).
  let finishedOpen = $state(false);
  let asideOpen = $state(false);
  let justSetAside = $state<HomeItem | undefined>();
  let busy = $state<string | undefined>();
  // The panel for bringing source material in, opened from its button when anything is listed (AC-NAV-06).
  let bringOpen = $state(false);
  // The lines whose See what to fix panel is open, by id: kept across the list's updates, and dropped once a line no longer
  // offers the panel under Not ready yet (Kiln Home Unrecognized Source Folders AC-FIX-01, AC-FIX-06).
  let fixOpen = $state<Record<string, true>>({});
  $effect(() => {
    const open = Object.keys(fixOpen);
    if (!open.length || !list) return;
    const offered = new Set(list.notReady.filter(one => one.unstartable?.fix).map(one => one.id));
    const kept = open.filter(id => offered.has(id));
    if (kept.length !== open.length) fixOpen = Object.fromEntries(kept.map(id => [id, true as const]));
  });
  const toggleFix = (id: string) => { const { [id]: was, ...rest } = fixOpen; fixOpen = was ? rest : { ...rest, [id]: true }; };
  // Each open Why is this here? panel, by line, kept here so the list's updates leave it as the person left it (AC-WHY-03).
  let whyPanels = $state<Record<string, WhyPanelState>>({});
  /** Opens or closes a line's panel; closing forgets it, so it opens again with its prompt hidden and nothing Copied (AC-WHY-02, AC-WHY-03). */
  function toggleWhy(id: string) {
    if (whyPanels[id]) delete whyPanels[id];
    else whyPanels[id] = { show: false, copied: false, failed: false };
  }
  /** The panel's close button takes itself away: focus goes back to the line's Why is this here?. */
  async function closeWhy(id: string) {
    toggleWhy(id);
    await tick();
    document.getElementById(`why-button-${id}`)?.focus();
  }
  // A line that leaves Idle, Ready to start and Not ready yet, or the list, has its panel closed (AC-WHY-03).
  $effect(() => {
    if (!list) return;
    const kept = new Set([...list.idle, ...list.ready, ...list.notReady].filter(item => item.why).map(item => item.id));
    for (const id of Object.keys(whyPanels)) if (!kept.has(id)) delete whyPanels[id];
  });

  /** Asks the home to fetch each origin, or join the fetch running (AC-FETCH-01, AC-FETCH-02); the list shows the result. */
  function fetchOrigin() {
    void fetch("/api/home/fetch", { method: "POST", headers: { "X-Kiln-Token": config.token } }).catch(() => undefined);
  }
  // Each time the tab is shown again, the page asks for a fetch (AC-FETCH-01).
  const onVisible = () => { if (document.visibilityState === "visible") fetchOrigin(); };
  const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };

  // The list, the header and the exit page say what they last knew once the home has gone, or has gone quiet with its stream still open (Kiln Run It Again AC-LIVE-01).
  const heartbeat = new Heartbeat(() => lost());
  const lost = () => { heartbeat.stop(); if (!exited && !movingTo) connected = false; };
  const alive = () => { connected = true; lastEventAt = Date.now(); heartbeat.heard(); };
  const stopListening = () => { heartbeat.stop(); source?.close(); };

  onMount(() => {
    source = new EventSource(`/api/home/events?token=${encodeURIComponent(config.token)}`);
    source.addEventListener("home", (event) => { list = JSON.parse((event as MessageEvent<string>).data) as HomeList; alive(); });
    source.addEventListener("heartbeat", alive);
    source.onerror = lost;
    // The home screen has exited (AC-EXIT-07): the page says what exited and stops listening.
    source.addEventListener("exited", (event) => { exited = JSON.parse((event as MessageEvent<string>).data) as ExitNotice; stopListening(); });
    // A newer Kiln is taking this home screen's place at the same address: the old server answers 503 until it closes, so the
    // first list that answers is the new home's, and the page reloads into the new build's view.
    source.addEventListener("replaced", (event) => {
      const replaced = JSON.parse((event as MessageEvent<string>).data) as { by: string; update?: KilnUpdateView };
      movingTo = replaced.by;
      // Update Kiln's own restart: the strip says it, from the state the home sent as it handed over (AC-UPD-08).
      if (replaced.update) { update.view = replaced.update; movingByUpdate = true; }
      stopListening();
      // A newer home that never comes up, as when its kiln was stopped, leaves the page saying so after a minute.
      const until = Date.now() + 60_000;
      moving = setInterval(() => {
        if (Date.now() > until) { clearInterval(moving); movingLost = true; return; }
        void fetch("/api/home/list", { headers: { "X-Kiln-Token": config.token } }).then(response => { if (response.ok) { clearInterval(moving); window.location.reload(); } }, () => undefined);
      }, 1000);
    });
    update.start();
    stopRouting = router.start(window.location);
    ticker = setInterval(() => (now = Date.now()), 1000);
    fetchOrigin();
    document.addEventListener("visibilitychange", onVisible);
    // Back from a run restores this page from the browser's cache with its stream closed and the line still "Opening…": load it afresh (AC-NAV-01).
    window.addEventListener("pageshow", onPageShow);
  });
  onDestroy(() => { stopListening(); update.stop(); stopRouting?.(); clearInterval(ticker); clearInterval(moving); if (typeof document !== "undefined") { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("pageshow", onPageShow); } });

  // Updating stops nothing (AC-UPD-04): the runs working now, on this Kiln's version when this home started every one.
  const keeps = $derived(list && update.view ? keepsBuildingText([...list.exit.stops.map(stop => stop.title), ...list.exit.keepsRunning.map(run => run.title)], list.exit.keepsRunning.length ? undefined : update.view.running) : undefined);
  const folder = $derived(list?.scope.kind === "folder");
  const filters = $derived(folder && list ? repositoryFilters(list) : []);
  const filter = $derived(filters.find(one => one.checkout === selectedCheckout));
  // A live update can remove the last line in the selected repository and with it the filter.
  $effect(() => { if (!filter) selectedCheckout = undefined; });
  const labelFor = (item: HomeItem) => repositoryLabel(list?.scope.repositories ?? [], item.repository, item.checkout);
  // The lines the page shows: narrowed by the chosen repository, then by the search text; every group reads them (AC-SEARCH-01, AC-SEARCH-02).
  const shown = $derived(list ? shownLines(list, filter?.checkout, query) : undefined);
  const searching = $derived(!!searchText(query));
  const matches = $derived(shown ? allLines(shown).length : 0);
  // Recently changed reads the repository's lines before search, and isn't shown while text is typed (AC-RECENT-01).
  const recent = $derived(list && !searching ? recentlyChanged(list, filter?.checkout) : []);
  const progress = $derived(list ? readingProgress(list, reading) : undefined);
  const planRoute = $derived(list ? planReadRouteText(list.plan.reading ?? list.plan, planIsReading(list.plan) ? "reading" : list.plan.status, true) : undefined);
  // Nothing found only once every repository has been read: until then the lines already read show, and the progress line says how far the reading has got (AC-NEXT-08, AC-READING-01).
  const empty = $derived(!!list && !allLines(list).length && !progress && !searching);
  const prompt = $derived(list ? bringInPrompt(list) : "");
  // The command that starts the person's agent in the repository, when the home process could build one (AC-HOME-06).
  const command = $derived(list?.scope.sessionCommand);
  // A line waiting for the person takes the accent; one working is outlined; one quiet is dashed.
  const STATE_TONES: Record<NonNullable<HomeItem["state"]>["kind"], PillTone> = { folder_missing: "red", review: "red", needs_you: "red", ready_to_merge: "red", working: "strong-outline", usage_limit: "outline", paused: "outline", not_started: "dashed", held: "outline", not_running: "dashed", unreadable: "dashed", unconfirmed: "dashed" };
  const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

  async function readAgain() {
    const response = await fetch("/api/requirements-plan/read", { method: "POST", headers: { "X-Kiln-Token": config.token } });
    if (!response.ok) reason = ((await response.json()) as { reason?: string }).reason ?? "Kiln couldn't read the plan again.";
  }

  /** Set aside, Put back and Undo (AC-ASIDE-01, AC-ASIDE-02). */
  async function setAside(item: HomeItem, route: "set-aside" | "put-back") {
    busy = item.id;
    reason = "";
    try {
      const response = await fetch(`/api/home/${route}`, { method: "POST", headers: { "X-Kiln-Token": config.token, "Content-Type": "application/json" }, body: JSON.stringify({ item: item.id }) });
      const answer = await response.json() as { ok: boolean; reason?: string };
      if (!answer.ok) reason = `${item.title}: ${answer.reason ?? "Kiln couldn't do that."}`;
      else justSetAside = route === "set-aside" ? item : undefined;
    } catch { reason = "Kiln's home screen isn't answering. Is its terminal still open?"; }
    finally { busy = undefined; }
  }

  /**
   * The exit page's choices (AC-EXIT-04, AC-EXIT-06), sent with the token of the list the page shows.
   * A stale token brings the current list, which the page shows so the person chooses again.
   */
  async function chooseExit(mode: ExitMode) {
    if (!list || pressing) return;
    pressing = mode; exitProblem = undefined;
    try {
      const answer = await exitHome(config, mode, list.exit.token);
      if (!answer.ok) { exitProblem = answer.reason; if (answer.list) list = answer.list; }
      else if (mode === "after_current_step") router.go("/home");
    } finally { pressing = undefined; }
  }

  /** Keep Kiln open (AC-EXIT-05): cancels a wait, and returns to the list. */
  async function keepOpen() {
    if (pressing) return;
    if (list?.exit.state === "waiting") {
      pressing = "keep_open"; exitProblem = undefined;
      try { const answer = await keepHomeOpen(config); if (!answer.ok) { exitProblem = answer.reason; return; } }
      finally { pressing = undefined; }
    }
    router.go("/home");
  }

  /** Opens the line's run in this tab once its Kiln answers (AC-NAV-01); the browser's Back returns to the list. */
  async function open(item: HomeItem) {
    opening = item.id;
    failed = undefined;
    try {
      const response = await fetch("/api/home/open", { method: "POST", headers: { "X-Kiln-Token": config.token, "Content-Type": "application/json" }, body: JSON.stringify({ item: item.id }) });
      const answer = await response.json() as { ok: boolean; address?: string; reason?: string };
      if (answer.ok && answer.address) { window.location.assign(answer.address); return; }
      failed = { id: item.id, reason: answer.reason ?? "Kiln couldn't open it." };
    } catch { failed = { id: item.id, reason: "Kiln's home screen isn't answering. Is its terminal still open?" }; }
    opening = undefined;
  }
</script>

<!-- A line's main buttons, shared by the line and its Recently changed row: one handler and one state, keyed by the line's id (AC-RECENT-03). -->
{#snippet fixButton(id: string, shownNow: boolean, panel: string)}
  <button type="button" class="button" class:amber={!shownNow} class:quiet={shownNow} data-fix aria-expanded={shownNow} aria-controls={shownNow ? panel : undefined} onclick={() => toggleFix(id)}>{shownNow ? "Close" : "See what to fix"}</button>
{/snippet}
{#snippet openButton(item: HomeItem, needs: boolean)}
  <button type="button" data-open class="button" class:solid={item.button === "review_and_start" || needs} disabled={!connected || opening === item.id} onclick={() => open(item)}>{opening === item.id ? "Opening…" : item.button === "review_and_start" ? "Review and start" : "Open"}</button>
{/snippet}

{#snippet line(item: HomeItem, group: Group)}
  {@const atIt = atItFor(item, new Date(shownNow), connected)}
  {@const needs = group === "needsYou"}
  {@const working = item.state?.kind === "working" || item.state?.kind === "usage_limit"}
  {@const liveWorking = connected && working}
  <!-- A folder Kiln can't start from offers See what to fix under Not ready yet only (Kiln Home Unrecognized Source Folders AC-FOLDER-04, AC-FIX-06). -->
  {@const fix = group === "notReady" ? item.unstartable?.fix : undefined}
  {@const fixShown = !!fix && !!fixOpen[item.id]}
  {@const why = hasWhy(group) ? item.why : undefined}
  {@const whyPanel = why ? whyPanels[item.id] : undefined}
  <!-- Title and buttons, the summary with More, then what runs next and the track (Kiln Home Next Step AC-LINE-01 to 04). -->
  <li class="item" class:needs-panel={needs} data-item={item.id} data-group={group}>
    <div class="top">
      <div class="head">
        <h3 class="title"><span data-title>{item.title}</span>{#if folder}<span class="repo mono">{labelFor(item)}</span>{/if}</h3>
        <div class="actions">
          {#if working && item.state}
            <span class="doing" data-state={item.state.kind}><span class="act">{#if connected && item.moving}<span class="spin" aria-hidden="true"></span>{/if}{doingWords(item, new Date(shownNow), connected)}</span>{#if item.waitedFor && connected}<span class="since" data-waited-for>Home screen exits after this</span>{:else if atIt}<span class="since">{atIt}</span>{/if}</span>
          <!-- An Idle line whose run isn't running carries no state: the Idle heading says it (AC-LINE-04). -->
          {:else if item.state && group !== "setAside" && item.state.kind !== "not_running"}<span class="state" data-state={item.state.kind}><Pill tone={STATE_TONES[item.state.kind]}>{item.state.words}</Pill></span>{/if}
          {#if why}<button type="button" id={`why-button-${item.id}`} class="button why-button" class:pressed={!!whyPanel} aria-expanded={!!whyPanel} aria-controls={whyPanel ? `why-${item.id}` : undefined} data-why-button onclick={() => toggleWhy(item.id)}><Icon name="question" size={16} />Why is this here?</button>{/if}
          {#if item.canSetAside}<button type="button" class="button quiet" disabled={!connected || busy === item.id} onclick={() => setAside(item, "set-aside")}>Set aside</button>{/if}
          {#if item.canPutBack}<button type="button" class="button" disabled={!connected || busy === item.id} onclick={() => setAside(item, "put-back")}>Put back</button>{/if}
          {#if fix}{@render fixButton(item.id, fixShown, `fix-${item.id}`)}{/if}
          {#if item.button}{@render openButton(item, needs)}{/if}
        </div>
      </div>
      <LineDetails {item} now={new Date(shownNow)} />
      {#if item.buildWaitsFor?.length}<span class="detail" data-build-waits>Its build waits for {item.buildWaitsFor.join(", ")}.</span>{/if}
      {#if item.waitedFor && connected && !working}<span class="detail" data-waited-for>Home screen exits after this</span>{/if}
      {#if item.state?.kind === "unreadable" && item.state.address}<span class="detail">Its Kiln is at {item.state.address}.</span>{/if}
      {#if item.alsoChanges.length}<span class="detail">Also changes {item.alsoChanges.join(", ")}.</span>{/if}
      <!-- Why this line's button didn't open it, beside the button that was pressed. -->
      {#if failed?.id === item.id}<p class="problem" role="alert">{failed.reason}</p>{/if}
    </div>
    <div class="where-next">
      {#if item.nextStep}<NextStepLine step={item.nextStep} amber={!!item.unstartable?.fix} code={item.unstartable?.brief} {connected} />{/if}
      {#if item.track}<HomeTrack track={item.track} working={liveWorking} lead={connected ? item.nextStep?.lead : undefined} {connected} />{/if}
    </div>
    {#if fixShown && fix && item.unstartable}{@render fixPanel(`fix-${item.id}`, item.unstartable.brief, item.unstartable.files, fix)}{/if}
    {#if why && whyPanel}<WhyPanel {item} {why} group={GROUP_HEADINGS[group]} now={new Date(shownNow)} panel={whyPanel} onClose={() => closeWhy(item.id)} />{/if}
  </li>
{/snippet}

<!-- What See what to fix opens under its line: why Kiln won't start from the folder, its files, and three steps that hand the
     fix to the person's own agent session (Kiln Home Unrecognized Source Folders AC-FIX-01 to 05). -->
{#snippet fixPanel(id: string, brief: string, files: string[], fix: { command?: string; prompt: string })}
  <section class="fix-panel" {id} aria-label="What to fix" data-fix-panel>
    <div class="intro">
      <p class="eyebrow">Why it isn't ready</p>
      <p class="help">Kiln starts a folder from a brief named <code>{brief}</code>, or from an intake record. None of the files in this folder has either name, so Kiln can't tell which one says what to build. Nothing new needs bringing in; the folder just needs finishing.</p>
      <ul class="files mono" data-files>{#each files as file (file)}<li>{file}</li>{/each}</ul>
    </div>
    <ol class="steps">
      {#if fix.command}
        <li><span>Open Claude Code or Codex in this repository. From a terminal, this does it.</span>
          <div class="paste command"><pre class="prompt">{fix.command}</pre>
            <CopyButton text={fix.command} label="Copy command" /></div>
          <span class="aside">For Codex, type <code>codex</code> in place of <code>claude</code>.</span>
        </li>
      {:else}<li>Open Claude Code or Codex in this repository.</li>{/if}
      <li><span>Paste this. It's complete; there's nothing to add.</span>
        <div class="paste"><pre class="prompt">{fix.prompt}</pre>
          <CopyButton text={fix.prompt} label="Copy prompt" /></div>
      </li>
      <li>The session names the brief, or asks you which file it is, and commits. This line then moves up to Ready to start by itself.</li>
    </ol>
  </section>
{/snippet}

{#snippet group(key: Group, items: HomeItem[])}
  <section class="group" aria-label={GROUP_HEADINGS[key]} data-group={key}>
    <div class="group-head"><h2 class="eyebrow" class:accent={key === "needsYou"}>{GROUP_HEADINGS[key]} <span class="count">{items.length}</span></h2>{#if key === "ready"}<span class="note">Source material on {folder ? "each repository's shared branch" : list?.scope.sharedBranch ?? "the shared branch"} with no PRD or initiative yet</span>{:else if key === "notReady"}<span class="note">One step from ready to start</span>{/if}</div>
    <ul class="items">{#each items as item (item.id)}{@render line(item, key)}{/each}</ul>
  </section>
{/snippet}

<!-- A Recently changed row (AC-RECENT-02, AC-RECENT-03): the line's title, its repository in a folder, its next step in the same
     words outside any live region, when it changed, its group and its branch, and the line's own main button. Pressing the row
     moves nothing; what See what to fix opens shows under the row as well as under the line. -->
{#snippet recentRow(item: HomeItem)}
  {@const fix = item.group === "notReady" ? item.unstartable?.fix : undefined}
  {@const fixShown = !!fix && !!fixOpen[item.id]}
  <li class="recent-row" data-recent-row={item.id}>
    <div class="recent-what">
      <h3 class="recent-title"><span data-title>{item.title}</span>{#if folder}<span class="repo mono">{labelFor(item)}</span>{/if}</h3>
      {#if item.nextStep}<NextStepLine step={item.nextStep} amber={!!item.unstartable?.fix} code={item.unstartable?.brief} live={false} {connected} />{/if}
      <p class="recent-facts">{#if item.lastChanged}<span class="changed" data-changed>Changed {lastChangedWords(item.lastChanged, new Date(shownNow))}</span>{/if}<span data-recent-group>{GROUP_HEADINGS[item.group]}</span>{#if item.branch}<span>Branch <span class="value mono">{item.branch.name}</span></span>{/if}</p>
      {#if failed?.id === item.id}<p class="problem">{failed.reason}</p>{/if}
    </div>
    {#if fix || item.button}<div class="actions">{#if fix}{@render fixButton(item.id, fixShown, `fix-row-${item.id}`)}{/if}{#if item.button}{@render openButton(item, false)}{/if}</div>{/if}
    {#if fixShown && fix && item.unstartable}<div class="recent-panel">{@render fixPanel(`fix-row-${item.id}`, item.unstartable.brief, item.unstartable.files, fix)}</div>{/if}
  </li>
{/snippet}

<!-- Finished and Set aside fold shut at the end; while text is typed each shows its matches open, under a plain heading with no
     button, so nothing pressed during a search changes how the person left it (AC-SEARCH-02; technical design, Design Decisions). -->
{#snippet folded(key: "finished" | "setAside", items: HomeItem[], open: boolean, toggle: () => void)}
  <section class="group folded" aria-label={searching ? GROUP_HEADINGS[key] : undefined} data-group={key}>
    {#if searching}<div class="group-head"><h2 class="eyebrow">{GROUP_HEADINGS[key]} <span class="count">{items.length}</span></h2></div>
    {:else}<button type="button" class="fold" aria-expanded={open} onclick={toggle}><span class="turn" class:open aria-hidden="true">▸</span>{GROUP_HEADINGS[key]} <span class="count">{items.length}</span></button>{/if}
    {#if open || searching}<ul class="items">{#each items as item (item.id)}{#if item.finished}<FinishedLine item={{ ...item, finished: item.finished }} repository={folder ? labelFor(item) : undefined} />{:else}{@render line(item, key)}{/if}{/each}</ul>{/if}
  </section>
{/snippet}

{#snippet bringIn(lead: boolean)}
  <section class="card panel" class:lead aria-label="Bring your source material in">
    <div class="intro">
      {#if lead}<p class="eyebrow">Start here</p><h2>Bring your source material in</h2>
      {:else}<div class="panel-head"><div class="intro"><p class="eyebrow">Not listed?</p><h2>Bring your source material in</h2></div><button type="button" class="button quiet" onclick={() => (bringOpen = false)}>Close</button></div>{/if}
      {#if lead}
        <p class="help">Source material is whatever says what you want built. Getting it into the repository is a conversation about what you have and what you meant, so it happens in your own agent session and not in Kiln.</p>
        <p class="help">Kiln starts from a brief, an intake record or a planned PRD. Feedback folders in <code>source-material/</code> are not listed.</p>
      {:else}
        <p class="help">Kiln starts from source material committed in {folder ? "the repository its PRD will live in, even when the build ends up changing several. Pick that repository first" : "this repository"}. That is a brief in your own words, with mockups or a prototype for anything that has a screen, an intake record made from transcripts and documents, or a planned PRD in an initiative. Feedback folders in <code>source-material/</code> are not listed.</p>
        <p class="help">Getting it there is a conversation about what you have and what you meant, so it happens in your own agent session and not in Kiln.</p>
      {/if}
    </div>
    {#if lead}
      <ul class="kinds">
        <li><strong>A brief</strong> <span>What you want and why, in your own words, with mockups or a prototype for anything that has a screen.</span></li>
        <li><strong>Raw material</strong> <span>Meeting transcripts, long threads, a folder of documents. The session sorts out what was decided and records it.</span></li>
        <li><strong>Something bigger</strong> <span>More than one PRD's worth. Cutting it into an initiative stays in your own session, and each planned PRD then appears here in its place.</span></li>
      </ul>
    {/if}
    <ol class="steps">
      {#if command}
        <li><span>Open Claude Code or Codex in this repository. From a terminal, this does it.</span>
          <div class="paste command"><pre class="prompt">{command}</pre>
            <CopyButton text={command} label="Copy command" /></div>
          <span class="aside">For Codex, type <code>codex</code> in place of <code>claude</code>.</span>
        </li>
      {:else}<li>Open Claude Code or Codex in {folder ? "the repository this work belongs to" : "this repository"}.</li>{/if}
      <li><span>Paste this, and finish its last line with what you have and where it is.</span>
        <div class="paste"><pre class="prompt">{prompt}</pre>
          <CopyButton text={prompt} label="Copy prompt" /></div>
      </li>
      <li>When the session commits it, it appears {lead ? "on this page, ready to start" : "under Ready to start"}. This page updates by itself, and Kiln takes it from the PRD on.</li>
    </ol>
    <div class="enough">
      <span class="eyebrow">How much is enough</span>
      <p class="help">Several paragraphs on what you want and why, and screens wherever there is something to look at. Everything Kiln writes afterwards is only as good as this.</p>
      <p class="aside">{lead ? "Already have a PRD somewhere else?" : "Already know the folder?"} <code>{lead ? "kiln run <PRD folder>" : "kiln run source-material/<name>"}</code> {lead ? "opens it at the stage it reached." : "opens it directly."}</p>
    </div>
  </section>
{/snippet}

<TopBar {connected} {lastEventAt} {now} home="/home" {router} counts={list?.counts} countsHref="/home" exitHref={HOME_EXIT_PATH} exited={exited ? exitedLabel(exited) : undefined} runsFrom={movingTo ? undefined : list?.runsFrom} latest={exited ? undefined : pillVersion(update.view)} onShowUpdate={() => void update.act("show")} />
{#if !exited}<KilnUpdateStrip {update} where="home" workKnown={!!list && !list.scope.scanning?.length} {keeps} />{/if}
{#if exited}
  <Exited exit={exited} {now} />
{:else if movingTo && (!movingByUpdate || movingLost)}
  <!-- Handing over to a newer Kiln (Kiln One Home Screen AC-ONE-02), on the list and the exit page alike. -->
  <main class="page-main home narrow">
    {#if movingLost}<p class="status" role="status" data-moving>The newer Kiln's home screen didn't open here. Run <code>kiln</code> in its folder to open it.</p>
    {:else}<p class="status" role="status" data-moving><span class="spin small" aria-hidden="true"></span>Moving to Kiln {movingTo}…</p>{/if}
  </main>
{:else if router.route.screen === "exit" && list}
  <ExitPage stops={list.exit.stops.map(stop => ({ key: stop.id, title: stop.title, line: stopLine(stop, connected ? new Date(now) : undefined), ...(stop.unreadable ? { unreadable: true as const } : {}) }))} noneText="Nothing it started is working, so nothing is interrupted." keepsText={connected ? keepsRunningText(list.exit.keepsRunning) : undefined} waitingText={list.exit.state === "waiting" ? homeWaitingText(list.exit, connected) : undefined} {connected} {pressing} problem={exitProblem} onChoose={chooseExit} onKeepOpen={keepOpen} />
{:else}
{#if connected && progress}
  <!-- One progress line under the header while Kiln reads, kept in view as the page scrolls (AC-READING-01, AC-READING-02); its
       words are announced politely, not each count. -->
  <div class="reading" data-reading>
    <div class="reading-row">
      <span class="spin" aria-hidden="true" data-reading-mark></span>
      <span class="reading-words" role="status" data-reading-words>{progress.words}</span>
      {#if progress.count}<span class="reading-count mono" data-reading-count>{progress.count}</span>{/if}
      {#if progress.note}<span class="reading-note" data-reading-note>{progress.note}</span>{/if}
    </div>
    <div class="reading-track" data-reading-bar>{#if progress.fill !== undefined}<div class="reading-fill" data-reading-fill style:width={`${Math.round(progress.fill * 100)}%`}></div>{:else}<div class="reading-indeterminate" data-indeterminate></div>{/if}</div>
  </div>
{/if}
<main class="page-main home" class:narrow={empty}>
  {#if !connected}<p class="status" role="status">{list ? "Kiln's home screen isn't answering. Is its terminal still open?" : "Connecting to Kiln…"}</p>{/if}
  {#if list}
    <header>
      <!-- What Kiln read, and when origin was last fetched (AC-BRANCH-01, AC-FETCH-02, AC-FETCH-04). -->
      <p class="scope" data-top-line>{#if folder}<span>Folder <span class="mono">{list.scope.name}/</span></span><span>{plural(list.scope.repositories.length, "repository", "repositories")} directly inside it</span>{:else}<span>Repository <span class="mono">{list.scope.name}</span></span>{#if list.scope.sharedBranch}<span>Shared branch <span class="mono">{list.scope.sharedBranch}</span></span>{/if}{/if}<span>Every branch, on this machine and on origin</span>{#if fetchWords(list.fetch, new Date(shownNow), connected)}<span class="fetch" data-fetch={list.fetch.state} role={connected && list.fetch.state === "fetching" ? "status" : undefined}>{#if connected && list.fetch.state === "fetching"}<span class="spin small" aria-hidden="true"></span>{/if}{fetchWords(list.fetch, new Date(shownNow), connected)}{#if list.fetch.state === "idle"}<button type="button" class="link" disabled={!connected} onclick={fetchOrigin}>Fetch</button>{/if}</span>{:else}<button type="button" class="link" disabled={!connected} onclick={fetchOrigin}>Fetch</button>{/if}{#if unreachableWords(list.fetch)}<span class="unreachable" data-unreachable>{unreachableWords(list.fetch)}</span>{/if}</p>
      <div class="heading-row"><h1>What are we building?</h1>{#if !empty}<button type="button" class="button" aria-expanded={bringOpen} onclick={() => (bringOpen = !bringOpen)}>Bring in something new</button>{/if}</div>
      <!-- Only the page that found nothing keeps a sentence under the heading (AC-TOP-01); every other page has the search field there (AC-SEARCH-01). -->
      {#if empty}<p class="lead-in">Kiln found no source material and no PRDs in this {folder ? "folder's repositories" : "repository"} yet. It starts from source material, so that comes first.</p>
      {:else}<label class="search"><span class="search-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="8" cy="8" r="5.5"></circle><path d="M12.2 12.2L16 16"></path></svg></span><input type="search" aria-label="Search everything Kiln found" placeholder={searchHint(list, filter?.checkout)} bind:value={query} data-search /></label>{/if}
    </header>
    <!-- While the home screen waits to exit it says so, and Keep Kiln open cancels the exit (AC-EXIT-05). -->
    {#if list.exit?.state === "waiting"}<div class="exiting" role="status" data-home-exiting><span>{homeWaitingText(list.exit, connected)}</span><button type="button" class="button" disabled={!connected || pressing !== undefined} onclick={keepOpen} data-keep-open>{pressing === "keep_open" ? "Keeping Kiln open…" : "Keep Kiln open"}</button>{#if exitProblem}<p class="problem" role="alert">{exitProblem}</p>{/if}</div>{/if}
    {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
    {#snippet planAgain()}<button type="button" class="button small" disabled={!connected || !!list && planIsReading(list.plan)} onclick={readAgain}>Read again</button>{/snippet}
    <!-- The requirements plan the home screen reads when it opens (AC-PLAN-03): the progress line says it is being read (Kiln Home Find Your Work AC-READING-03). -->
    {#if list.plan.status === "failed"}<p class="status" data-plan="failed">{#if list.plan.kept}Kiln has the requirements plan's stages, but couldn't read what shows each one is done{:else}Kiln couldn't read the requirements plan{/if}{#if list.plan.failure}: {list.plan.failure.replace(/\.$/, "")}{/if}. Each PRD's stages still run. {@render planAgain()}</p>
    {:else if list.plan.waitsForBilling}<p class="status" data-plan="waits">Kiln reads {list.plan.kept ? "what shows each requirements stage is done" : "the requirements plan"} once billing is approved for a PRD{#if list.plan.failure}: {list.plan.failure.replace(/\.$/, "")}{/if}. {@render planAgain()}</p>{/if}
    <!-- The choice the read ran on and why, when it wasn't simply the first choice or the read failed (AC-MODEL-06, AC-ROUTE-04). -->
    {#if planRoute}<p class="status" data-plan-fallback>{planRoute}</p>{/if}
    {#if empty}
      <!-- Each repository is named even when nothing was found in any of them (AC-HOME-09). -->
      {#if folder && list.scope.nothingFound.length}<p class="status">Nothing found in {list.scope.nothingFound.join(" or ")}</p>{/if}
      {@render bringIn(true)}
    {:else}
      {#if folder}
        <nav class="filters" aria-label="Repositories">
          <button type="button" class="chip" aria-pressed={!filter} onclick={() => (selectedCheckout = undefined)}>All repositories <span class="n">{allLines(list).length}</span></button>
          {#each filters as one (one.checkout)}<button type="button" class="chip" aria-pressed={filter?.checkout === one.checkout} onclick={() => (selectedCheckout = one.checkout)}><span class="chip-label">{one.label}</span> <span class="n">{one.count}</span></button>{/each}
          <!-- Once every repository is read, the repositories with nothing in them are one short line, named on request (AC-TOP-02). -->
          {#if !list.scope.scanning?.length && list.scope.nothingFound.length}<button type="button" class="others" aria-expanded={othersShown} onclick={() => (othersShown = !othersShown)} data-nothing-found>Nothing in {plural(list.scope.nothingFound.length, "other", "others")} <span class="others-toggle">{othersShown ? "Hide" : "Show"}</span></button>{/if}
        </nav>
        {#if othersShown && !list.scope.scanning?.length && list.scope.nothingFound.length}<p class="others-names mono" data-nothing-found-names>{list.scope.nothingFound.join(" · ")}</p>{/if}
      {/if}
      {#if searching && matches}<p class="matches" data-matches><span>{matchWords(matches, query, filter?.label)}</span><button type="button" class="link" onclick={() => (query = "")}>Clear search</button></p>{/if}
      {#if bringOpen}{@render bringIn(false)}{/if}
      <div class="columns">
        <div class="found">
          {#if list.setAsideProblem}<p class="problem" role="status">{list.setAsideProblem}</p>{/if}
          {#if shown}
            {#each OPEN_GROUPS as key (key)}
              {#if shown[key].length}{@render group(key, shown[key])}{/if}
              <!-- Recently changed sits directly under Needs you, or first when nothing needs the person (AC-RECENT-01). -->
              {#if key === "needsYou" && recent.length}<section class="group recent" aria-label="Recently changed" data-group="recent"><div class="group-head"><h2 class="eyebrow recent-heading">Recently changed</h2></div><ul class="items">{#each recent as item (item.id)}{@render recentRow(item)}{/each}</ul></section>{/if}
            {/each}
            {#if shown.finished.length}{@render folded("finished", shown.finished, finishedOpen, () => (finishedOpen = !finishedOpen))}{/if}
            {#if shown.setAside.length}{@render folded("setAside", shown.setAside, asideOpen, () => (asideOpen = !asideOpen))}{/if}
            <!-- A search nothing matches says so in place of the list, what was searched, and offers Clear search (AC-SEARCH-03). -->
            {#if searching && !matches}<section class="no-match" data-no-match><h2>Nothing matches “{query.trim()}”</h2><p class="help">{noMatchWords(list, filter?.label)}</p><button type="button" class="button" onclick={() => (query = "")}>Clear search</button></section>{/if}
          {/if}
        </div>
      </div>
    {/if}
  {/if}
  {#if justSetAside}
    <div class="toast" role="status"><span>{justSetAside.title} is set aside.</span><button type="button" class="button" disabled={!connected || busy === justSetAside.id} onclick={() => setAside(justSetAside!, "put-back")}>Undo</button><button type="button" class="button quiet" onclick={() => (justSetAside = undefined)}>Dismiss</button></div>
  {/if}
</main>
{/if}

<style>
  .home.narrow { max-width: 860px; }
  .reading { position: sticky; top: 0; z-index: 5; background: var(--panel); border-bottom: 1px solid var(--line-strong); }
  .reading-row { max-width: 1120px; margin: 0 auto; padding: 12px clamp(16px, 4vw, 32px); box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 14.5px; }
  .reading-words { font-weight: 600; color: var(--text); }
  .reading-count { font-size: 13px; color: var(--muted); }
  .reading-note { color: var(--dim); }
  .reading-track { position: relative; height: 3px; overflow: hidden; background: var(--line); }
  .reading-fill { height: 3px; background: var(--red); transition: width 0.3s; }
  .reading-indeterminate { position: absolute; top: 0; left: 0; width: 30%; height: 3px; background: var(--red); animation: indeterminate 1.4s ease-in-out infinite; }
  @keyframes indeterminate { from { transform: translateX(-100%); } to { transform: translateX(340%); } }
  @media (prefers-reduced-motion: reduce) { .reading-fill { transition: none; } .reading-indeterminate { animation: none; visibility: hidden; } }
  .search { position: relative; display: flex; min-width: 0; }
  .search-icon { position: absolute; left: 20px; top: 0; bottom: 0; display: flex; align-items: center; color: var(--dim); pointer-events: none; }
  .search input { width: 100%; box-sizing: border-box; min-height: 52px; padding: 0 20px 0 50px; border-radius: 999px; background: var(--panel); border: 1px solid var(--line-strong); color: var(--text); font: inherit; font-size: 15.5px; }
  .search input::placeholder { color: var(--dim); }
  .search input:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .others { min-height: 36px; padding: 0 6px; border: 0; background: none; color: var(--dim); font: inherit; font-size: 13px; cursor: pointer; }
  .others-toggle { margin-left: 4px; color: var(--red); }
  .others-names { margin: -8px 0 0; font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .matches { margin: -6px 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: 14px; color: var(--muted); }
  .matches .link { font-size: 14px; }
  .no-match { padding: 40px 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; align-items: flex-start; gap: 12px; }
  .no-match h2 { margin: 0; font-size: 19px; font-weight: 600; color: var(--text); }
  .recent-heading { color: var(--text); }
  .recent-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 24px; padding: 14px 0; border-bottom: 1px solid var(--line); }
  .recent-what { flex: 999 1 380px; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
  .recent-title { margin: 0; font-size: 16.5px; font-weight: 600; line-height: 1.35; color: var(--text); overflow-wrap: anywhere; }
  .recent-facts { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 18px; font-size: 13px; color: var(--dim); }
  .recent-facts .changed { color: var(--muted); }
  .recent-facts .value { margin-left: 6px; font-size: 12.5px; color: var(--muted); }
  .recent-panel { flex: 1 1 100%; min-width: 0; }
  header { display: flex; flex-direction: column; gap: 14px; }
  .scope { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 20px; font-size: 13px; color: var(--dim); }
  .scope .mono { color: var(--text); }
  .scope { align-items: center; }
  .fetch { display: inline-flex; align-items: center; gap: 8px; }
  .link { font: inherit; font-size: 13px; color: var(--red); background: none; border: 0; padding: 0 4px; min-height: 32px; cursor: pointer; }
  .link:disabled { color: var(--dim); cursor: default; }
  .unreachable { color: var(--amber); }
  .spin.small { width: 9px; height: 9px; border-width: 1.5px; border-color: var(--muted); border-right-color: transparent; }
  .heading-row { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px 24px; }
  .panel-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 24px; }
  h1 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(40px, 7vw, 64px); line-height: 1.05; color: var(--text); }
  .lead-in { margin: 0; max-width: 640px; color: var(--muted); }
  code { font-family: var(--mono); font-size: 0.9em; }
  .status { margin: 0; font-size: 13.5px; color: var(--muted); display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); overflow-wrap: anywhere; }
  .note { margin: 0; font-size: 13px; color: var(--dim); }
  .filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .chip-label { overflow-wrap: anywhere; }
  .chip { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line-strong); background: transparent; color: var(--muted); font: inherit; font-size: 13.5px; cursor: pointer; }
  .chip[aria-pressed="true"] { border-color: var(--text); color: var(--text); }
  .chip:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .chip .n { font-family: var(--mono); font-size: 12px; color: var(--dim); }
  .columns { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-start; }
  .found { flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 36px; }
  .group { display: flex; flex-direction: column; gap: 6px; }
  .group-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
  .items { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  .item { display: flex; flex-direction: column; gap: 22px; padding: 28px 0 30px; border-bottom: 1px solid var(--line); }
  .item.needs-panel { margin: 14px 0; padding: 24px 26px 26px; border: 0; border-radius: 14px; background: rgba(226, 105, 79, 0.09); box-shadow: inset 0 0 0 1.5px var(--red); }
  .top { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 24px; }
  .title { flex: 999 1 360px; min-width: 0; margin: 0; font-size: 19px; font-weight: 600; line-height: 1.3; color: var(--text); overflow-wrap: anywhere; }
  .repo { margin-left: 12px; font-size: 13px; font-weight: 400; color: var(--dim); overflow-wrap: anywhere; }
  .mono { font-family: var(--mono); }
  .where-next { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .detail { font-size: 13.5px; color: var(--muted); overflow-wrap: anywhere; }
  .eyebrow.accent { color: var(--red); }
  .count { font-family: var(--mono); font-size: 12px; color: var(--dim); margin-left: 4px; }
  .doing { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; margin-right: 14px; text-align: right; }
  .doing .act { display: inline-flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 600; color: var(--text); }
  .doing .since { font-size: 13px; color: var(--dim); }
  @keyframes spin { to { transform: rotate(360deg); } }
  .spin { box-sizing: border-box; width: 16px; height: 16px; border-radius: 999px; border: 2px solid var(--text); border-right-color: transparent; animation: spin 1s linear infinite; }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
  .fold { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 12px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; }
  .fold:hover { color: var(--text); }
  .turn { display: inline-block; transition: transform 0.15s; }
  .turn.open { transform: rotate(90deg); }
  .button.quiet { border-color: transparent; }
  .button.amber { background: var(--amber); border-color: var(--amber); color: var(--bg); }
  .button.amber:hover { color: var(--bg); }
  .fix-panel { display: flex; flex-direction: column; gap: 20px; padding: 24px 26px 26px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line-strong); }
  .files { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .button.why-button { padding: 0 16px; }
  .button.why-button:hover { background: rgba(237, 232, 221, 0.06); }
  .button.why-button.pressed { background: rgba(237, 232, 221, 0.08); border-color: rgba(237, 232, 221, 0.4); }
  .exiting { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 20px; padding: 8px 10px 8px 18px; border-radius: 14px; border: 1px solid var(--amber-border); color: var(--amber); font-size: 14.5px; font-weight: 500; }
  .exiting .button { min-height: 36px; padding: 0 14px; font-size: 13px; }
  .exiting .problem { flex-basis: 100%; }
  .toast { position: sticky; bottom: 20px; align-self: center; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 6px 8px 6px 20px; border-radius: 999px; background: var(--text); color: var(--bg); font-size: 14px; font-weight: 500; }
  .toast .button { color: var(--bg); border-color: rgba(18, 17, 14, 0.35); }
  .actions { flex: 0 1 auto; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; }
  .state { display: inline-flex; }
  .panel { flex: 1 1 340px; min-width: 0; gap: 20px; }
  .intro { display: flex; flex-direction: column; gap: 8px; }
  .panel h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 30px; line-height: 1.15; color: var(--text); }
  .panel.lead h2 { font-size: 34px; }
  .help { margin: 0; font-size: 13.5px; color: var(--muted); line-height: 1.55; max-width: 640px; }
  .kinds { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 14px; }
  .kinds li { flex: 1 1 200px; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--line-strong); }
  .kinds strong { font-weight: 600; color: var(--text); }
  .kinds span { font-size: 13.5px; color: var(--muted); }
  .steps { list-style: none; margin: 0; padding: 20px 0 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 16px; counter-reset: step; }
  .steps > li { position: relative; padding-left: 40px; min-height: 26px; display: flex; flex-direction: column; gap: 10px; font-size: 14.5px; color: var(--text); counter-increment: step; }
  .steps > li::before { content: counter(step); position: absolute; left: 0; top: 0; width: 26px; height: 26px; border-radius: 999px; border: 1px solid rgba(237, 232, 221, 0.4); display: inline-flex; align-items: center; justify-content: center; font-size: 12.5px; font-weight: 600; box-sizing: border-box; }
  .paste { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; padding: 14px 16px; border-radius: 12px; background: var(--bg); border: 1px solid var(--line-strong); }
  .paste.command { align-items: center; }
  .prompt { flex: 1 1 260px; min-width: 0; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--mono); font-size: 12.5px; line-height: 1.6; color: var(--text); }
  .enough { display: flex; flex-direction: column; gap: 6px; padding-top: 20px; border-top: 1px solid var(--line); }
  .aside { margin: 6px 0 0; font-size: 12.5px; color: var(--dim); }
</style>
