<script lang="ts">
  // The home screen (Kiln Requirements Stages AC-HOME-01 to 13; mockups 1, 2 and 3): what Kiln
  // found where `kiln` was run, from one repository or every repository directly inside a folder.
  // Under way first, anything waiting for the person on top; then source material ready to start,
  // material one step from ready, and the PRDs with nothing showing live work, folded away. Each
  // line opens in a Kiln of its own, in a new tab. The list keeps itself current.
  import { onDestroy, onMount } from "svelte";
  import type { HomeList } from "../../../src/home/home.js";
  import type { HomeItem } from "../../../src/home/scan.js";
  import CopyButton from "../components/CopyButton.svelte";
  import Pill, { type PillTone } from "../components/Pill.svelte";
  import TopBar from "../components/TopBar.svelte";
  import type { PageConfig } from "../lib/api.js";
  import { bringInPrompt, buttonFor, KIND_WORDS, repositoryFilters, STATE_WORDS } from "../lib/home.js";

  // `initial`: a list to show before the event stream's first, as the screen tests render it.
  let { config, initial }: { config: PageConfig; initial?: HomeList } = $props();
  // svelte-ignore state_referenced_locally
  let list = $state<HomeList | undefined>(initial);
  // svelte-ignore state_referenced_locally
  let connected = $state(!!initial);
  let filter = $state<string | undefined>();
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
  let lastEventAt = $state<number | undefined>();
  let now = $state(Date.now());
  let ticker: ReturnType<typeof setInterval> | undefined;

  onMount(() => {
    source = new EventSource(`/api/home/events?token=${encodeURIComponent(config.token)}`);
    source.addEventListener("home", (event) => { list = JSON.parse((event as MessageEvent<string>).data) as HomeList; connected = true; lastEventAt = Date.now(); });
    source.addEventListener("heartbeat", () => { connected = true; lastEventAt = Date.now(); });
    source.onerror = () => { connected = false; };
    ticker = setInterval(() => (now = Date.now()), 1000);
  });
  onDestroy(() => { source?.close(); clearInterval(ticker); });

  const folder = $derived(list?.scope.kind === "folder");
  const shown = (items: HomeItem[]) => filter ? items.filter(item => item.repository === filter) : items;
  const empty = $derived(!!list && !list.underWay.length && !list.ready.length && !list.notReady.length && !list.folded.length);
  const prompt = $derived(list ? bringInPrompt(list) : "");
  // A Kiln waiting for the person takes the accent; one working is outlined; one not running is quiet (mockup 1).
  const STATE_TONES: Record<NonNullable<HomeItem["state"]>, PillTone> = { waiting_for_you: "red", working: "strong-outline", paused: "outline", not_running: "dashed", unreadable: "dashed" };
  const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

  async function readAgain() {
    const response = await fetch("/api/requirements-plan/read", { method: "POST", headers: { "X-Kiln-Token": config.token } });
    if (!response.ok) reason = ((await response.json()) as { reason?: string }).reason ?? "Kiln couldn't read the plan again.";
  }

  async function open(item: HomeItem) {
    // The tab opens at once, so the browser allows it, and goes to the Kiln's address once it answers.
    const tab = window.open("about:blank", "_blank");
    opening = item.id;
    failed = undefined;
    try {
      const response = await fetch("/api/home/open", { method: "POST", headers: { "X-Kiln-Token": config.token, "Content-Type": "application/json" }, body: JSON.stringify({ item: item.id }) });
      const answer = await response.json() as { ok: boolean; address?: string; reason?: string };
      if (answer.ok && answer.address) { if (tab) tab.location.href = answer.address; else window.open(answer.address, "_blank"); }
      else { tab?.close(); failed = { id: item.id, reason: answer.reason ?? "Kiln couldn't open it." }; }
    } catch { tab?.close(); failed = { id: item.id, reason: "Kiln's home screen isn't answering. Is its terminal still open?" }; }
    finally { opening = undefined; }
  }
</script>

{#snippet line(item: HomeItem, section: "underWay" | "ready" | "notReady" | "folded")}
  {@const button = buttonFor(item, section)}
  <li class="item" data-item={item.id}>
    <div class="names">
      <span class="title-line"><strong>{item.title}</strong>{#if item.kind}<span class="tag">{KIND_WORDS[item.kind]}</span>{/if}</span>
      <span class="where mono">{#if folder}<b>{item.repository}</b>{" · "}{/if}{item.where}</span>
      {#if item.line}<span class="detail">{item.line}</span>{/if}
      {#if item.alsoChanges.length}<span class="detail">Also changes {item.alsoChanges.join(", ")}.</span>{/if}
      <!-- Why this line's button didn't open it, beside the button that was pressed. -->
      {#if failed?.id === item.id}<p class="problem" role="alert">{failed.reason}</p>{/if}
    </div>
    <div class="actions">
      {#if section === "underWay" && item.state}<span class="state" data-state={item.state}><Pill tone={STATE_TONES[item.state]}>{STATE_WORDS[item.state]}</Pill></span>{/if}
      {#if button}<button type="button" class="button" class:solid={section === "ready"} disabled={!connected || opening === item.id} onclick={() => open(item)}>{opening === item.id ? "Opening…" : button}</button>{/if}
    </div>
  </li>
{/snippet}

{#snippet group(label: string, note: string, items: HomeItem[], section: "underWay" | "ready" | "notReady")}
  <section class="group" aria-label={label}>
    <div class="group-head"><h2 class="eyebrow">{label}</h2><span class="note">{note}</span></div>
    <ul class="items">{#each items as item (item.id)}{@render line(item, section)}{/each}</ul>
  </section>
{/snippet}

{#snippet bringIn(lead: boolean)}
  <section class="card panel" class:lead aria-label="Bring your source material in">
    <div class="intro">
      <p class="eyebrow">{lead ? "Start here" : "Not listed?"}</p>
      <h2>Bring your source material in</h2>
      {#if lead}
        <p class="help">Source material is whatever says what you want built. Getting it into the repository is a conversation about what you have and what you meant, so it happens in your own agent session and not in Kiln.</p>
        <p class="help">Kiln starts from a brief, an intake record or a planned PRD. Other folders in <code>source-material/</code>, such as a stakeholder's feedback, are not listed.</p>
      {:else}
        <p class="help">Kiln starts from source material committed in {folder ? "the repository its PRD will live in, even when the build ends up changing several. Pick that repository first" : "this repository"}. That is a brief in your own words, with mockups or a prototype for anything that has a screen, an intake record made from transcripts and documents, or a planned PRD in an initiative. Other folders in <code>source-material/</code>, such as a stakeholder's feedback, are not listed.</p>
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
      <li>Open Claude Code or Codex in {folder ? "the repository this work belongs to" : "this repository"}.</li>
      <li><span>Paste this, and say what you have and where it is.</span>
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

<TopBar {connected} {lastEventAt} {now} home="/home" />
<main class="page-main home" class:narrow={empty}>
  {#if !connected}<p class="status" role="status">{list ? "Kiln's home screen isn't answering. Is its terminal still open?" : "Connecting to Kiln…"}</p>{/if}
  {#if list}
    <header>
      <p class="scope">{#if folder}<span>Folder <span class="mono">{list.scope.name}/</span></span><span>{plural(list.scope.repositories.length, "repository", "repositories")} directly inside it</span>{:else}<span>Repository <span class="mono">{list.scope.name}</span></span>{#if list.scope.sharedBranch}<span>Shared branch <span class="mono">{list.scope.sharedBranch}</span></span>{/if}{/if}</p>
      <h1>What are we building?</h1>
      <p class="lead-in">{#if empty}Kiln found no source material and no PRDs in this {folder ? "folder's repositories" : "repository"} yet. It starts from source material, so that comes first.{:else if folder}This folder is not a repository, so Kiln looked in each repository inside it. Everything is in one list, and each line says which repository holds its documents.{:else}Everything Kiln found in this repository, wherever in it you ran <code>kiln</code>, from source material waiting for a PRD to builds in progress. Pick one to see what Kiln will do before anything runs.{/if}</p>
    </header>
    {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
    <!-- The requirements plan the home screen reads when it opens (AC-PLAN-03). -->
    {#if list.plan.status === "reading"}<p class="status" role="status">Reading the requirements plan from the Enso Method installed here.</p>
    {:else if list.plan.status === "failed"}<p class="status">Kiln couldn't read the requirements plan{#if list.plan.failure}: {list.plan.failure}{/if}. Each PRD's stages still run. <button type="button" class="button small" disabled={!connected} onclick={readAgain}>Read again</button></p>
    {:else if list.plan.waitsForBilling}<p class="status">Kiln reads the requirements plan once billing is approved for a PRD.</p>{/if}
    {#if empty}
      <!-- Each repository is named even when nothing was found in any of them (AC-HOME-09). -->
      {#if folder && list.scope.nothingFound.length}<p class="status">Nothing found in {list.scope.nothingFound.join(" or ")}</p>{/if}
      {@render bringIn(true)}
    {:else}
      {#if folder}
        <nav class="filters" aria-label="Repositories">
          <button type="button" class="chip" aria-pressed={!filter} onclick={() => (filter = undefined)}>All repositories <span class="n">{[...list.underWay, ...list.ready, ...list.notReady, ...list.folded].length}</span></button>
          {#each repositoryFilters(list) as one}<button type="button" class="chip" aria-pressed={filter === one.name} onclick={() => (filter = one.name)}>{one.name} <span class="n">{one.count}</span></button>{/each}
          {#if list.scope.nothingFound.length}<span class="note">Nothing found in {list.scope.nothingFound.join(" or ")}</span>{/if}
        </nav>
      {/if}
      <div class="columns">
        <div class="found">
          {#if shown(list.underWay).length}{@render group("Under way", "Anything waiting for you comes first", shown(list.underWay), "underWay")}{/if}
          {#if shown(list.ready).length}{@render group("Ready to start", `Source material on ${folder ? "each repository's shared branch" : list.scope.sharedBranch ?? "the shared branch"} with no PRD or initiative yet`, shown(list.ready), "ready")}{/if}
          {#if shown(list.notReady).length}{@render group("Not ready yet", "One step from ready to start", shown(list.notReady), "notReady")}{/if}
          {#if shown(list.folded).length}
            <details class="folded">
              <summary>{plural(shown(list.folded).length, "PRD", "PRDs")} with requirements but no phase plan</summary>
              <p class="note">Kiln can't tell from the files whether these were built by hand or left unfinished. Newest change first.</p>
              <ul class="items">{#each shown(list.folded) as item (item.id)}{@render line(item, "folded")}{/each}</ul>
            </details>
          {/if}
        </div>
        {@render bringIn(false)}
      </div>
    {/if}
  {/if}
</main>

<style>
  .home.narrow { max-width: 860px; }
  header { display: flex; flex-direction: column; gap: 14px; }
  .scope { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 20px; font-size: 13px; color: var(--dim); }
  .scope .mono { color: var(--text); }
  h1 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(40px, 7vw, 64px); line-height: 1.05; color: var(--text); }
  .lead-in { margin: 0; max-width: 640px; color: var(--muted); }
  code { font-family: var(--mono); font-size: 0.9em; }
  .status { margin: 0; font-size: 13.5px; color: var(--muted); display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); overflow-wrap: anywhere; }
  .note { margin: 0; font-size: 13px; color: var(--dim); }
  .filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .chip { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line-strong); background: transparent; color: var(--muted); font: inherit; font-size: 13.5px; cursor: pointer; }
  .chip[aria-pressed="true"] { border-color: var(--text); color: var(--text); }
  .chip:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
  .chip .n { font-family: var(--mono); font-size: 12px; color: var(--dim); }
  .columns { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-start; }
  .found { flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 36px; }
  .group { display: flex; flex-direction: column; gap: 6px; }
  .group-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
  .items { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  .item { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 18px 0; border-bottom: 1px solid var(--line); }
  .folded .item:last-child { border-bottom: 0; }
  .names { flex: 1 1 300px; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .title-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .title-line strong { font-size: 16px; font-weight: 500; color: var(--text); overflow-wrap: anywhere; }
  .title-line .tag { color: var(--muted); }
  .where { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .where b { font-weight: 600; color: var(--muted); }
  .detail { font-size: 13.5px; color: var(--muted); overflow-wrap: anywhere; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 12px; margin-left: auto; }
  .state { display: inline-flex; }
  .folded { font-size: 13.5px; color: var(--muted); }
  .folded summary { cursor: pointer; }
  .folded summary::before { content: "▸"; display: inline-block; width: 14px; color: var(--dim); }
  .folded[open] summary::before { content: "▾"; }
  .folded .note { padding-top: 6px; font-size: 12.5px; }
  .folded .items { margin-top: 6px; }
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
  .prompt { flex: 1 1 260px; min-width: 0; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--mono); font-size: 12.5px; line-height: 1.6; color: var(--text); }
  .enough { display: flex; flex-direction: column; gap: 6px; padding-top: 20px; border-top: 1px solid var(--line); }
  .aside { margin: 6px 0 0; font-size: 12.5px; color: var(--dim); }
</style>
