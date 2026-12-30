<script lang="ts">
  // The start card, the same at every kind of start and at both reviews (Kiln Follow Your Run UI
  // AC-START-04, AC-START-06, AC-START-07, AC-REVIEW-02): the models and settings the run will use,
  // with the way to the tab that changes each, what Kiln checked in finished documents, whatever
  // holds the start with what settles it, the refinement confirmation, and the one red button. A
  // start whose choices changed while Kiln set up asks once more, with Start anyway in the button's place.
  // For a PRD in several repositories it says where they stand, with the way to the row that settles
  // each thing one of them needs (Kiln Start the Build Repositories AC-CARD-01, AC-HOLD-01).
  import { tick } from "svelte";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { REFINEMENT_TICK, type StartHold } from "../../../src/engine/start-card.js";
  import type { StartPause } from "../../../src/engine/start-from.js";
  import { inUseAgent } from "../lib/agents.js";
  import { checkStart, continueReview, start, startBuild, switchAfterFinalFeedback } from "../lib/api.js";
  import { tabPath, type PageTab } from "../lib/router.svelte.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import BusyStatus from "./BusyStatus.svelte";
  import UnreadableSettings from "./UnreadableSettings.svelte";

  let { snapshot, connected, tab, saving = false, refined = $bindable(false), paused = $bindable() }: {
    snapshot: Snapshot; connected: boolean;
    /** The open tab, whose own link isn't shown. */ tab: PageTab;
    /** A setting on its way: the button waits, so a run never begins on another than the page shows. */ saving?: boolean;
    /** The refinement confirmation: the same tab keeps it, and a reload asks again. */ refined?: boolean;
    /** What a start found had changed; any change to the settings ends it (run restart AC-FROM-06). */ paused?: StartPause | undefined;
  } = $props();
  const { config, router } = viewContext();
  const lock = instructionLock();
  const card = $derived(snapshot.start!);
  const waits = $derived(card.waits);
  const checks = $derived(card.holds.filter(hold => hold.check));
  const others = $derived(card.holds.filter(hold => !hold.check && !hold.waiting && !hold.settle?.replaceSettings));
  const waiting = $derived(card.holds.filter(hold => hold.waiting));
  const unconfirmed = $derived(!!card.refinement && !refined);
  const plan = $derived(snapshot.feature.state === "not_started" ? snapshot.requirements?.plan.status : undefined);
  let pressing = $state(false);
  let checking = $state(false);
  let reason = $state<string | undefined>(undefined);
  let documentsOpen = $state(false);
  // Going on to the build once feedback is in waits for nothing listed here: that press checks for itself.
  const held = $derived(!waits?.startsAfter && card.holds.length > 0);
  const presses = $derived(connected && !lock.on && !held && !unconfirmed && !pressing && (!checking || !!waits?.startsAfter) && !saving && !card.starting && (!waits || !!waits.startsAfter));
  // A refusal the holds already say isn't said twice.
  const pause = $derived(card.from === "final_review" ? card.paused : paused);
  const refused = $derived([reason, pause ? undefined : card.refused].find(text => text && !card.holds.some(hold => text.includes(hold.text) || hold.text.includes(text))));

  async function press() {
    if (!presses) return;
    pressing = true; reason = undefined;
    const answer = waits ? await switchAfterFinalFeedback(config, "build", refined)
      : card.from === "early_review" ? await continueReview(config)
      : card.from === "final_review" ? await startBuild(config, refined)
      : await start(config, refined, (snapshot.documents?.start ?? snapshot.requirements?.start)?.previewId);
    pressing = false;
    paused = answer.ok ? undefined : answer.paused;
    if (!answer.ok && !answer.paused && answer.code !== "start_changed") reason = answer.unreachable ? "Couldn’t reach Kiln. Check that kiln run is still running in your terminal. This page reconnects by itself, and shows the run if the start did go through." : answer.reason;
  }
  /** Once feedback already goes on to the build, the confirmation it still needs is sent as it is ticked. */
  async function confirm() {
    if (!waits?.queued || !refined) return;
    const answer = await switchAfterFinalFeedback(config, "build", true);
    reason = answer.ok ? undefined : answer.reason;
    if (!answer.ok) refined = false;
  }
  async function checkAgain() {
    if (checking) return;
    checking = true; reason = undefined;
    const answer = await checkStart(config);
    checking = false;
    if (!answer.ok) reason = answer.reason;
  }
  /** Goes to a tab, or with `row` to one repository's row there, `""` being the whole list. */
  async function open(event: MouseEvent, to: PageTab, row?: string) {
    if (!router || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.go(tabPath(config.base, to));
    if (row !== undefined) {
      await tick();
      document.querySelector(row === "" ? "[data-repositories]" : `[data-repository="${CSS.escape(row)}"]`)?.scrollIntoView({ block: row === "" ? "start" : "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      return;
    }
    const tabs = document.querySelector("[role=tablist]");
    const top = tabs?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > innerHeight / 2) tabs?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  const SETTLES: Partial<Record<PageTab, string>> = { models: "Change models", settings: "Change settings", review: "Open the review tab" };
  const action = $derived(waits?.startsAfter ? "start-after-feedback" : card.from === "early_review" ? "continue" : card.from === "final_review" ? "start-build" : "start");
</script>

{#snippet link(to: PageTab, words: string)}<a class="link" class:here={tab === to} aria-hidden={tab === to} tabindex={tab === to ? -1 : undefined} data-opens={to} href={tabPath(config.base, to)} onclick={(event) => open(event, to)}>{words}</a>{/snippet}
{#snippet repository(row: string, words: string)}<a class="link" data-opens="repository" href={tabPath(config.base, "settings")} onclick={(event) => open(event, "settings", row)}>{words}</a>{/snippet}
{#snippet again()}<button type="button" class="button again" data-action="check-start" disabled={checking || lock.on} onclick={checkAgain}>{checking ? "Checking…" : "Check again"}</button>{/snippet}
{#snippet settles(hold: StartHold)}
  {#if hold.repository !== undefined}{@render repository(hold.repository, hold.settle?.link ?? SETTLES.settings!)}
  {:else if hold.settle?.tab}{@render link(hold.settle.tab, SETTLES[hold.settle.tab]!)}{/if}
  {#if hold.settle?.accounts}<a class="link" href="#accounts" onclick={(event) => { event.preventDefault(); document.querySelector("[data-accounts]")?.scrollIntoView({ block: "center" }); }}>See Accounts</a>{/if}
{/snippet}

<section class="start-card" aria-labelledby="go-h" data-start={card.from}>
  <h2 id="go-h">{card.heading}</h2>
  <p class="lead">Look over the models and settings first.</p>
  {#if card.standsAt}<p class="line" data-stands-at>{card.standsAt}. Kiln continues from there.</p>{/if}
  {#if plan === "reading"}<p class="line quiet">Kiln is still reading the plan, and you can start now.</p>
  {:else if plan === "failed"}<p class="line quiet">Kiln couldn't read the plan, and you can still start.</p>{/if}
  <div class="parts">
    <div class="part" data-kept="models"><div class="head"><h3>Models</h3>{@render link("models", "Change models")}</div><span>{card.models}</span></div>
    <div class="part" data-kept="settings"><div class="head"><h3>Settings</h3>{@render link("settings", "Change settings")}</div>{#each card.settings as line (line)}<span>{line}</span>{/each}</div>
    {#if card.repositories}<div class="part" data-kept="repositories"><div class="head"><h3>Repositories</h3>{@render repository("", "Change repositories")}</div><span role="status">{card.repositories.line}</span></div>{/if}
    {#if card.checked}
      {@const checked = card.checked}
      <div class="part" data-kept="documents">
        <div class="head"><h3>Documents</h3></div>
        {#if checks.length}{@render failed("Kiln can’t start from these yet")}{/if}
        <span>{checked.passed ? "Every check passed. " : ""}{checked.counts}</span>
        {#if checked.built}<span data-built>{checked.built}</span>{/if}
        <button type="button" class="link docs" aria-expanded={documentsOpen} onclick={() => (documentsOpen = !documentsOpen)}>{documentsOpen ? "Hide the documents" : "Show the documents"}</button>
        {#if documentsOpen}
          <ul class="documents">{#each checked.documents as one (one.name)}<li><span>{one.name}</span><span class="mono">{one.file}</span></li>{/each}</ul>
          {#if checked.readFrom}<span class="quiet">Read from {checked.readFrom}.</span>{/if}
        {/if}
      </div>
    {/if}
  </div>
  {#if snapshot.settingsRows.unreadable?.holdsStart}<UnreadableSettings unreadable={snapshot.settingsRows.unreadable} />{/if}
  {#if checks.length && !card.checked}{@render failed(card.from === "final_review" ? "Kiln can’t start the build yet" : "Kiln can’t start yet")}{/if}
  {#if others.length}
    <div class="box" role="status" data-holds>
      <strong>{checks.length ? "Also to settle" : "To settle first"}</strong>
      {#each others as hold (hold.key + (hold.repository ?? "") + hold.text)}<div class="hold" data-hold={hold.key}><p>{hold.text}</p>{@render settles(hold)}</div>{/each}
      {#if !checks.length && others.some(hold => hold.settle?.checkAgain)}{@render again()}{/if}
    </div>
  {/if}
  {#if card.refinement}
    <label class="refined"><input type="checkbox" bind:checked={refined} disabled={!connected || lock.on || pressing || card.starting} onchange={confirm} /><span>{REFINEMENT_TICK}</span></label>
  {/if}
  {#if pause}
    <div class="box" role="alert" data-paused>
      <span class="tag">Paused · nothing has started</span>
      <strong class="headline">{pause.headline}</strong>
      <p>{pause.detail}</p>
      <button type="button" class="button go" class:busy={pressing} aria-busy={pressing} data-action="start-anyway" disabled={!presses} onclick={press}>Start anyway</button>
      <p class="quiet">{pause.caution}</p>
    </div>
  {:else}
    <button type="button" class="button go" class:busy={pressing} aria-busy={pressing} data-action={action} disabled={!presses} onclick={press}>{waits?.button ?? card.button}</button>
  {/if}
  {#if (pressing || card.starting) && !waits && card.from !== "early_review"}<BusyStatus text={card.from === "final_review" ? `Starting the build and launching ${inUseAgent(snapshot)?.agent ?? "Claude Code"}.` : `Setting up the run and launching ${inUseAgent(snapshot)?.agent ?? "Claude Code"}.`} />{/if}
  {#each waiting as hold (hold.key + hold.text)}<p class="under" role="status" data-hold={hold.key}>{hold.text}</p>{/each}
  {#if unconfirmed && (waits?.startsAfter || !checks.length && !others.length) && !snapshot.settingsRows.unreadable?.holdsStart}<p class="under">Confirm the refinement to start.</p>{/if}
  {#if waits?.under}<p class="under" role="status">{waits.under}</p>{/if}
  {#if refused}<div class="box" role="alert" data-refused><strong>{card.from === "early_review" ? "Kiln didn’t carry on" : card.from === "final_review" ? "Kiln didn’t start the build" : "Kiln didn’t start"}</strong><p>{refused}</p></div>{/if}
</section>

{#snippet failed(title: string)}
  <div class="box" role="status" data-checks-failed>
    <strong>{title}</strong>
    {#each checks as hold (hold.text)}<p data-hold={hold.key}>{hold.text}</p>{/each}
    {@render again()}
  </div>
{/snippet}

<style>
  .start-card { display: flex; flex-direction: column; gap: 16px; min-width: 0; box-sizing: border-box; padding: 22px 24px; border-radius: 18px; background: var(--deep); border: 1px solid rgba(237, 232, 221, 0.3); font-size: 14px; line-height: 1.6; color: var(--muted); }
  h2 { margin: 0; font-size: 19px; line-height: 1.4; font-weight: 600; color: var(--text); }
  h3 { margin: 0; font-size: 14.5px; font-weight: 600; color: var(--text); }
  p { margin: 0; overflow-wrap: anywhere; }
  .lead, .line { margin-top: -8px; }
  .quiet { font-size: 13px; color: var(--dim); }
  .parts { display: flex; flex-direction: column; }
  .part { display: flex; flex-direction: column; gap: 1px; padding: 12px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
  .part:last-child { padding-bottom: 0; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 26px; }
  .link { padding: 0; border: 0; background: none; font: inherit; font-size: 13px; font-weight: 500; color: var(--muted); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:hover { color: var(--text); }
  .link.here { visibility: hidden; }
  .docs { align-self: flex-start; min-height: 32px; }
  .documents { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .documents li { display: flex; flex-direction: column; font-size: 13px; }
  .documents .mono { font-size: 12.5px; color: var(--text); }
  .box { display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--amber-border); font-size: 13.5px; line-height: 1.5; }
  .box strong { font-weight: 600; color: var(--amber); }
  .part .box { margin: 4px 0; }
  .hold { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
  .hold + .hold { padding-top: 6px; border-top: 1px solid var(--line); }
  .again { align-self: flex-start; min-height: 40px; margin-top: 4px; }
  .tag { font-size: 11.5px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--amber); }
  .box .headline { font-size: 15.5px; color: var(--text); }
  .refined { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 0 12px; align-items: start; font-size: 14.5px; line-height: 1.55; color: var(--text); cursor: pointer; }
  .refined input { width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--red); }
  .go { width: 100%; white-space: normal; background: var(--red); border-color: var(--red); color: #14120f; }
  .go:hover:not(:disabled) { background: var(--red-hover); color: #14120f; }
  .under { margin-top: -8px; font-size: 13px; line-height: 1.5; color: var(--dim); }
</style>
