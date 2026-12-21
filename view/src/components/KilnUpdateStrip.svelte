<script lang="ts">
  // The strip under the top bar on every screen (Kiln Update Notice AC-UPD-03 to AC-UPD-11): a newer release with What's new,
  // Later and Update Kiln, then the install's own states, as the PRD's mockup draws them. `keeps`: the line saying updating
  // stops nothing, from the page, when something is working (AC-UPD-04). `where`: the home screen's page or a run's.
  import CopyButton from "./CopyButton.svelte";
  import { failureAdvice, INSTALL_COMMAND, RELEASE_NOTES, staysText } from "../../../src/kiln-update-text.js";
  import { stripShows, type KilnUpdateState } from "../lib/kiln-update.svelte.js";

  let { update, workKnown, keeps, where }: { update: KilnUpdateState; workKnown: boolean; keeps?: string | undefined; where: "home" | "run" } = $props();
  let details = $state(false);
  const view = $derived(update.view);
  const shown = $derived(stripShows(view));
  const done = $derived(view?.stage === "updated" || view?.stage === "installed");
  const names = (titles: string[]) => titles.length === 1 ? titles[0]! : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}`;
  const doneTitle = $derived(view?.stage === "updated" ? `You're on Kiln ${view.running}` : `Kiln ${view?.target} is installed`);
  const doneLine = $derived.by(() => {
    if (!view) return "";
    if (view.stage === "updated") {
      const finishing = view.finishing ?? [];
      return `${finishing.length ? `${names(finishing)} ${finishing.length === 1 ? "finishes" : "finish"} on ${view.from}. ` : ""}Everything you start from now on uses ${view.running}.`;
    }
    if (where === "home") return `Everything you start from now on uses ${view.target}.`;
    if (view.homeStays) return `This build finishes on ${view.running}. Everything you start from now on uses ${view.target}. ${staysText(view.homeStays.why, view.homeStays.running, view.homeStays.reason, "run")}`;
    return `This build finishes on ${view.running}. Everything you start from now on, and the home screen, use ${view.target}.`;
  });
</script>

{#if view && shown}
  <section class="strip" class:good={done} aria-label="Kiln update" data-kiln-update={view.stage}>
    <div class="inner">
      {#if view.stage === "idle"}
        <div class="row">
          <div class="lead">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="8.2" stroke="var(--amber)" stroke-width="1.6"></circle><path d="M10 14V6.5M6.8 9.5 10 6.3l3.2 3.2" stroke="var(--amber)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>
            <span class="title">Kiln {view.latest} is out</span>
            <span class="fact">You're on {view.running}</span>
            <button type="button" class="link" aria-expanded={details} onclick={() => (details = !details)} data-whats-new>{details ? "Hide what's new" : "What's new"}</button>
          </div>
          <div class="actions">
            <button type="button" class="link" onclick={() => { details = false; void update.act("later"); }} data-later>Later</button>
            <!-- The release can arrive before the list or snapshot. Offer the update with its work notice (AC-UPD-04). -->
            {#if view.canUpdate && workKnown}<button type="button" class="button solid" onclick={() => { details = false; void update.act("update"); }} data-update-kiln>Update Kiln</button>{/if}
          </div>
          {#if !view.canUpdate && workKnown}
            <div class="under command-line" data-install-yourself><span>Update Kiln the way you installed it. With npm:</span><div class="command"><code>{INSTALL_COMMAND}</code><CopyButton text={INSTALL_COMMAND} label="Copy" compact /></div></div>
          {/if}
          {#if keeps}<span class="under" data-keeps>{keeps}</span>{/if}
        </div>
        {#if details}
          <div class="details" data-details>
            <div class="notes">
              {#if view.highlights === undefined}<span class="fact">Reading what's new…</span>
              {:else if view.highlights === "unreadable"}<span class="fact">Kiln couldn't read what's new in these releases.</span>
              {:else}{#each view.highlights as release}<div class="release"><span class="eyebrow">{release.version}</span>{#each release.lines as line}<span>{line}</span>{/each}</div>{/each}{/if}
              <a href={RELEASE_NOTES} target="_blank" rel="noreferrer">All release notes</a>
            </div>
            <div class="yourself">
              <span class="label">Or update in a terminal</span>
              <div class="command"><code>{INSTALL_COMMAND}</code><CopyButton text={INSTALL_COMMAND} label="Copy" compact /></div>
            </div>
          </div>
        {/if}
      {:else if view.stage === "installing" || view.stage === "restarting"}
        <div class="lead working" role="status">
          <span class="spin" aria-hidden="true"></span>
          {#if view.stage === "restarting"}<span class="title">Starting Kiln {view.target}…</span><span class="fact">This page reconnects by itself in a few seconds.</span>
          {:else}<span class="title">Updating Kiln to {view.target}…</span><span class="fact">{where === "home" ? "Builds that are going keep going." : "This build keeps going while it installs."}</span>{/if}
        </div>
      {:else if done || view.stage === "stays"}
        <div class="row single">
          <div class="lead">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="7.4" stroke={done ? "var(--green)" : "var(--amber)"} stroke-width="1.6"></circle><path d="m5.8 9.2 2.2 2.2 4.2-4.6" stroke={done ? "var(--green)" : "var(--amber)"} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>
            <span class="title">{view.stage === "stays" ? `Kiln ${view.target} is installed` : doneTitle}</span>
            <span class="fact" data-done-line>{view.stage === "stays" && view.stays ? staysText(view.stays.why, view.running, view.stays.reason) : doneLine}</span>
            <a href={RELEASE_NOTES} target="_blank" rel="noreferrer">What's new</a>
          </div>
          <button type="button" class="close" aria-label="Close" onclick={() => void update.act("close")} data-close><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"></path></svg></button>
        </div>
      {:else if view.stage === "failed" && view.failure}
        <div class="row failed">
          <div class="notes">
            <span class="title with-mark"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 2.2 16.2 15H1.8L9 2.2z" stroke="var(--amber)" stroke-width="1.5" stroke-linejoin="round"></path><path d="M9 7v3.6M9 12.8v.2" stroke="var(--amber)" stroke-width="1.6" stroke-linecap="round"></path></svg>Kiln couldn't install {view.target}</span>
            <span class="fact">{failureAdvice(view.failure.permission, view.windows)}</span>
            <span class="npm" data-npm-line>{view.failure.line}</span>
          </div>
          <div class="yourself">
            <div class="command"><code>{INSTALL_COMMAND}</code><CopyButton text={INSTALL_COMMAND} label="Copy" compact /></div>
            <button type="button" class="link" onclick={() => void update.act("update")} data-update-kiln>Try Update Kiln again</button>
          </div>
        </div>
      {/if}
      {#if update.problem}<p class="problem" role="alert">{update.problem}</p>{/if}
    </div>
  </section>
{/if}

<style>
  .strip { background: rgba(230, 180, 80, 0.09); border-bottom: 1px solid rgba(230, 180, 80, 0.45); }
  .strip.good { background: rgba(156, 196, 154, 0.07); border-bottom-color: rgba(156, 196, 154, 0.35); }
  .inner { max-width: 1180px; margin: 0 auto; padding: 12px clamp(16px, 4vw, 32px); box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; }
  .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; }
  .row.single { flex-wrap: nowrap; gap: 12px; min-height: 40px; }
  .row.failed { align-items: flex-start; gap: 12px 32px; }
  .lead { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; min-width: 0; }
  .lead.working { min-height: 40px; }
  .title { font-size: 15px; font-weight: 600; color: var(--text); }
  .title.with-mark { display: inline-flex; align-items: center; gap: 12px; }
  .fact { font-size: 14px; color: var(--muted); }
  .actions { display: flex; align-items: center; gap: 16px; }
  .under { flex: 1 1 100%; padding-left: 34px; font-size: 13.5px; color: var(--muted); }
  .command-line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .link { display: inline-flex; align-items: center; min-height: 32px; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13.5px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:hover, a:hover { color: var(--text); }
  a { font-size: 13.5px; color: var(--muted); }
  .details { display: flex; flex-wrap: wrap; gap: 16px 40px; padding: 4px 0 6px 34px; }
  .notes { flex: 999 1 420px; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
  .row.failed .notes { gap: 4px; }
  .release { display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
  .eyebrow { font-size: 12px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
  .yourself { flex: 1 1 380px; min-width: 0; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  .label { font-size: 13px; color: var(--dim); }
  .command { display: flex; align-items: center; gap: 8px; align-self: stretch; padding: 5px 5px 5px 12px; background: var(--deep); border: 1px solid var(--line); border-radius: 6px; }
  .command-line .command { align-self: auto; }
  .command code { flex: 1; min-width: 0; font: 13px/1.3 var(--mono); color: var(--text); white-space: nowrap; overflow-x: auto; }
  .command :global(.button) { min-height: 32px; padding: 0 12px; font-size: 12.5px; font-weight: 500; }
  .npm { font: 12.5px/1.4 var(--mono); color: var(--dim); overflow-wrap: anywhere; }
  .close { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 32px; height: 32px; border: 0; border-radius: 999px; background: transparent; color: var(--muted); cursor: pointer; }
  .close:hover { color: var(--text); background: rgba(237, 232, 221, 0.08); }
  .spin { width: 14px; height: 14px; border: 2px solid var(--amber); border-right-color: transparent; border-radius: 999px; animation: kiln-spin 1s linear infinite; }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); }
  @media (max-width: 560px) { .under, .details { padding-left: 0; } }
</style>
