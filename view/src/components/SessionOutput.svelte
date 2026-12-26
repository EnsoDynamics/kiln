<script lang="ts">
  // One session, read as what its agent said and did, in order (Kiln Follow Your Run UI
  // AC-SESSION-01): each action with its output folded under it, and the person's own messages where
  // they were sent. It opens at the latest, and while the session runs keeps a bounded tail until
  // earlier entries are asked for.
  import { onDestroy, onMount, tick, type Snippet } from "svelte";
  import type { Receipt } from "../../../src/control/commands.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { messageReceiptLabel, type LiveView } from "../../../src/live/target.js";
  import type { FeedbackView } from "../../../src/engine/snapshot.js";
  import type { OutputLine } from "../../../src/session/session-output.js";
  import { liveMessages, outputPage } from "../lib/api.js";
  import type { PartialEvent } from "../lib/connection.svelte.js";
  import { feedbackLine } from "../lib/requirements.js";
  import { sessionReading } from "../lib/session-reading.svelte.js";
  import { LIVE_ENTRY_LIMIT, mergeOutput, sessionEntries, type SessionEntry } from "../lib/session-view.js";
  import { entryTime } from "../lib/time.js";
  import { viewContext } from "../lib/view-context.js";
  import SessionActionRow from "./SessionActionRow.svelte";
  import SessionSay from "./SessionSay.svelte";

  // `executionId`: an archived execution's session, such as a Push the plan row in the build it led to (Kiln After Delivery, "Activation and the row").
  // `at`: the line to open it at, as a message cut short on its card asks. `doing`: the action still running. `feedback`: a requirements stage's messages. `foot`: the message field.
  let { sessionId, live, connected, now, initialLines = [], executionId, at, doing, view, feedback = [], foot }: { sessionId: string | undefined; live: boolean; connected: boolean; now: number; initialLines?: OutputLine[]; executionId?: string | undefined; at?: number | undefined; doing?: WorkCardView["doing"]; view?: LiveView | undefined; feedback?: FeedbackView[]; foot?: Snippet } = $props();
  const { config, connection } = viewContext();
  // svelte-ignore state_referenced_locally
  let recent = $state(live && at === undefined);
  // svelte-ignore state_referenced_locally
  let lines = $state<OutputLine[]>(mergeOutput([], initialLines, recent));
  let partials = $state<PartialEvent[]>([]);
  let loadError = $state<string | undefined>(undefined);
  let loading = $state(false);
  let following = $state(true);
  let readingExpanded = false;
  let viewport: HTMLDivElement | undefined = $state();
  let content: HTMLDivElement | undefined = $state();
  const offs: (() => void)[] = [];
  const earliest = $derived(lines[0]?.line);
  const nowDate = $derived(new Date(now));
  const entries = $derived(sessionEntries(lines));
  let receipts = $state<Receipt[]>([]);
  // The person's messages stand where they were sent, among the entries that are loaded.
  type Shown = SessionEntry | { kind: "you"; line: string; at: string; text: string; state: string; received: boolean };
  const shown = $derived.by((): Shown[] => {
    const first = earliest !== undefined && earliest > 1 ? lines[0]!.at : "";
    const sent = [
      ...receipts.flatMap(({ id, accepted_at, message }): Shown[] => message ? [{ kind: "you", line: id, at: accepted_at, text: message.text, state: messageReceiptLabel(message.delivery, message.agent ?? view?.agent), received: message.delivery === "received" }] : []),
      ...feedback.map((message): Shown => ({ kind: "you", line: message.id, at: message.at, text: message.text, state: feedbackLine(message), received: message.state === "read" || message.state === "applied" })),
    ].filter(one => one.at >= first);
    if (!sent.length) return entries;
    return [...entries, ...sent].map((entry, index) => ({ entry, index })).sort((a, b) => Date.parse(a.entry.at) - Date.parse(b.entry.at) || a.index - b.index).map(one => one.entry);
  });
  const runs = (entry: SessionEntry) => live && doing?.kind === "action" && entry.kind === "action" && entry.at === doing.since && entry.verb === doing.verb;

  function add(more: OutputLine[]) {
    lines = mergeOutput(lines, more, recent);
  }

  async function load(before?: number, limit = recent ? LIVE_ENTRY_LIMIT : 200) {
    if (!sessionId || loading) return;
    loading = true;
    try {
      const page = await outputPage(config, sessionId, before, limit, executionId);
      add(page.lines);
      loadError = undefined;
    } catch (error) {
      loadError = (error as Error).message;
    } finally {
      loading = false;
    }
  }

  /** Only the current tail matters live; full-output views bridge every missed page. */
  async function catchUp() {
    if (recent || lines.length === 0) return load();
    const lastShown = lines.at(-1)!.line;
    let before: number | undefined;
    try {
      for (;;) {
        const page = await outputPage(config, sessionId!, before, 200, executionId);
        add(page.lines);
          const first = page.lines[0]?.line;
        if (first === undefined || first <= lastShown + 1) break;
        before = first;
      }
      loadError = undefined;
    } catch (error) {
      loadError = (error as Error).message;
    }
  }

  /** Earlier entries stay once asked for, while the session runs too. */
  async function loadEarlier() {
    recent = false;
    pauseFollowing();
    await load(earliest);
  }

  // While the page reads back to the line it opens at, there is no place to keep.
  let placing = false;
  /** Reads back as far as the line to open at, and brings it into view. */
  async function openAt(line: number) {
    placing = true;
    await load();
    while (!loadError && lines.length && lines[0]!.line > line) await load(lines[0]!.line, 1000);
    pauseFollowing();
    await tick();
    placing = false;
    const entry = entries.findLast(one => one.line <= line);
    if (entry) content?.querySelector(`[data-output-entry="${entry.line}"]`)?.scrollIntoView({ block: "start" });
  }

  const signature = $derived(JSON.stringify(view?.messages ?? []));
  $effect(() => {
    void signature;
    const id = sessionId;
    if (!connected || !id) return;
    void liveMessages(config, id).then(found => { if (id === sessionId) receipts = found; }, () => { /* `LiveMessages` beside this asks for the same receipts, and says when they can't be read. */ });
  });

  function jumpToLatest() {
    readingExpanded = false;
    following = true;
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }
  function pauseFollowing() {
    readingExpanded = true;
    following = false;
  }
  function onScroll() {
    if (viewport && !readingExpanded) following = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 16;
  }
  function scrollIntent() { readingExpanded = false; }

  // Preserve the first visible entry when the bounded tail drops older entries. Browser
  // scroll anchoring is disabled so it cannot compete with this adjustment or following.
  $effect.pre(() => {
    void lines;
    void partials.map(partial => partial.text);
    if (!viewport || !content || placing) return;
    const pane = viewport;
    const top = pane.getBoundingClientRect().top;
    const anchor = [...content.children].find(child => child.getBoundingClientRect().bottom > top) as HTMLElement | undefined;
    const anchorTop = anchor?.getBoundingClientRect().top;
    const previousTop = pane.scrollTop;
    const wasFollowing = following;
    void tick().then(() => {
      if (wasFollowing && following) pane.scrollTop = pane.scrollHeight;
      else if (anchor?.isConnected && anchorTop !== undefined) pane.scrollTop += anchor.getBoundingClientRect().top - anchorTop;
      else pane.scrollTop = Math.min(previousTop, pane.scrollHeight - pane.clientHeight);
    });
  });

  let wasConnected = connection?.connected ?? false;
  $effect(() => {
    const connectedNow = connection?.connected ?? false;
    if (connectedNow && !wasConnected) {
      partials = [];
      void catchUp();
    }
    wasConnected = connectedNow;
  });

  onMount(() => {
    if (at === undefined) void load(); else void openAt(at);
    const resize = new ResizeObserver(() => {
      if (following && viewport) viewport.scrollTop = viewport.scrollHeight;
    });
    if (viewport) resize.observe(viewport);
    if (content) resize.observe(content);
    offs.push(() => resize.disconnect());
    if (!connection) return;
    offs.push(
      connection.onOutput((event) => {
        if (event.sessionId !== sessionId) return;
        add(event.lines);
        partials = partials.filter(partial => !event.lines.some(line => line.source === partial.source && (!partial.itemId || line.itemId === partial.itemId) && (!partial.threadId || line.threadId === partial.threadId)));
      }),
      connection.onPartial((event) => {
        if (event.sessionId !== sessionId) return;
        const same = partials.find(partial => partial.source === event.source && partial.threadId === event.threadId && partial.itemId === event.itemId);
        partials = same ? partials.map(partial => partial === same ? { ...partial, text: partial.text + event.text } : partial) : [...partials, event].slice(-LIVE_ENTRY_LIMIT);
      }),
    );
  });
  onDestroy(() => offs.forEach(off => off()));
</script>

<section class="output" aria-label="Session">
  <div class="bar">
    <span class="title">Session{#if live}<span class="live"><span class="pulse"></span>LIVE</span>{/if}</span>
    <div class="options">
      <label><input type="checkbox" bind:checked={sessionReading.times} />Times</label>
      <div class="segs" role="group" aria-label="How much to show">
        <button type="button" class:on={!sessionReading.output} aria-pressed={!sessionReading.output} onclick={() => (sessionReading.output = false)}>What it said and did</button>
        <button type="button" class:on={sessionReading.output} aria-pressed={sessionReading.output} onclick={() => (sessionReading.output = true)}>With command output</button>
      </div>
    </div>
  </div>
  <div class="over">
    <!-- A named scrolling region must be focusable so keyboard users can browse its output. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div class="viewport" bind:this={viewport} role="region" aria-label="Scrollable session" tabindex="0" onscroll={onScroll} onwheel={scrollIntent} ontouchstart={scrollIntent} onkeydown={scrollIntent}>
      <div class="lines" bind:this={content}>
        {#if connected && earliest !== undefined && earliest > 1}<button type="button" class="earlier" disabled={loading} data-load-earlier onclick={loadEarlier}>Show earlier</button>{/if}
        {#each shown as entry (entry.line)}
          {#if entry.kind === "you"}
            <div class="you" data-you><div><span>You{sessionReading.times ? ` · ${entryTime(entry.at, nowDate)}` : ""}</span><span class:received={entry.received} data-you-state>{entry.state}</span></div><p>{entry.text}</p></div>
          {:else}
            <div data-output-entry={entry.line} data-entry-kind={entry.kind}>{#if entry.kind === "action"}<SessionActionRow action={entry} running={runs(entry)} now={nowDate} onopen={pauseFollowing} />{:else}<SessionSay {entry} now={nowDate} />{/if}</div>
          {/if}
        {/each}
        <!-- What a subagent is writing waits for its finished line, which folds under the action that started it. -->
        {#if live}{#each partials.filter(partial => partial.source === "claude" || partial.source === "codex") as partial (`${partial.source}:${partial.threadId}:${partial.itemId}`)}<div data-output-partial><SessionSay entry={{ kind: "say", line: 0, at: nowDate.toISOString(), text: partial.text }} now={nowDate} writing /></div>{/each}{/if}
        {#if loading && lines.length === 0}<p class="empty">Loading the session…</p>{:else if lines.length === 0 && partials.length === 0 && !loadError}<p class="empty">No session output yet.</p>{/if}
        {#if loadError}<p class="error" role="alert">{loadError}</p>{/if}
      </div>
    </div>
    {#if !following && lines.length}<button type="button" class="button small jump" onclick={jumpToLatest}>Jump to latest</button>{/if}
  </div>
  {#if foot}<div class="foot">{@render foot()}</div>{/if}
</section>

<style>
  .output { min-width: 0; background: var(--deep); border: 1px solid var(--line-strong); border-radius: 18px; display: flex; flex-direction: column; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 12px 18px; border-bottom: 1px solid var(--line); }
  .title { display: inline-flex; align-items: center; gap: 12px; font-size: 14px; font-weight: 600; color: var(--text); }
  .live { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; letter-spacing: 0.08em; color: var(--green); }
  .pulse { width: 6px; height: 6px; border-radius: 999px; background: var(--green); }
  .options { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
  label { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; color: var(--muted); font-size: 13px; cursor: pointer; }
  input { width: 18px; height: 18px; accent-color: var(--red); margin: 0; }
  .segs { display: inline-flex; padding: 3px; gap: 2px; border-radius: 999px; border: 1px solid var(--line-stronger); }
  .segs button { min-height: 34px; padding: 0 14px; border: 0; border-radius: 999px; background: none; color: var(--muted); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }
  .segs button.on { background: var(--text); color: var(--bg); font-weight: 600; }
  .over { position: relative; min-width: 0; }
  .viewport { height: 560px; max-height: 70dvh; min-height: 220px; overflow-y: auto; overflow-anchor: none; overscroll-behavior: contain; scrollbar-color: var(--line-stronger) var(--deep); }
  .viewport:focus-visible { outline: 2px solid var(--red); outline-offset: -2px; }
  .lines { min-height: 100%; box-sizing: border-box; padding: 8px 22px 16px; display: flex; flex-direction: column; }
  /* A short session stands at the bottom, over the message field. */
  .lines > :first-child { margin-top: auto; }
  .lines > div { min-width: 0; }
  .earlier { align-self: center; min-height: 36px; padding: 0 12px; border: 0; background: none; color: var(--muted); font: inherit; font-size: 13px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .earlier:disabled { opacity: 0.6; cursor: default; }
  .you { margin: 6px 0; padding: 12px 14px; border-radius: 12px; background: var(--panel); border: 1px solid var(--line-strong); }
  .you > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; font-size: 12.5px; color: var(--dim); }
  .you .received { color: var(--green); }
  .you p { margin: 4px 0 0; font-size: 15px; line-height: 1.55; color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere; }
  .error, .empty { margin: 0; font-size: 13px; color: var(--dim); }
  .error { color: var(--amber); }
  .jump { position: absolute; right: 18px; bottom: 12px; background: var(--panel); }
  .foot { padding: 12px 18px; border-top: 1px solid var(--line); display: flex; flex-direction: column; min-width: 0; }
  .foot > :global(.message) { flex: 0 0 auto; }
  @media (max-width: 560px) { .bar { padding: 12px 14px; } .segs { border-radius: 20px; } .segs button { padding: 0 10px; } .lines { padding: 8px 14px 14px; } .foot { padding: 12px 14px; } }
</style>
