<script lang="ts">
  // Where the requirements stages in the plan came from (Kiln Requirements Stages AC-PLAN-03 to 05,
  // AC-PLAN-07; Kiln Follow Your Run UI AC-KEEP-01): the source files and the commit they are at,
  // when the method was last updated, with Read again; while the plan is read, or when it can't be,
  // what holds whatever it turns out to be; and a notice of what changed.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { readPlanAgain } from "../lib/api.js";
  import { planReadRouteText } from "../lib/models.js";
  import { clockTime } from "../lib/time.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  const requirements = $derived(snapshot.requirements!);
  const plan = $derived(requirements.plan);
  const ranOn = $derived(planReadRouteText({ ...plan, agent: plan.ranOnAgent }, plan.status));
  const waits = $derived(snapshot.settings.waitAtEarlyReview?.value !== false);
  const origin = $derived(requirements.origin);
  const foundKind = $derived(origin.kind === "brief" ? "Brief" : origin.kind === "intake" ? "Intake" : origin.kind === "planned_prd" ? "Planned PRD" : "PRD");
  const fileName = (path: string) => path.split("/").at(-1) ?? path;
  const files = $derived(requirements.standsAt ? origin.files.filter(file => file.endsWith("-prd.md")) : origin.files);
  let reason = $state("");
  let busy = $state(false);
  const day = (iso: string) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
  const time = (iso: string) => clockTime(iso, new Date(now));
  const elapsed = (iso: string) => { const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000)); return seconds < 60 ? `${seconds} seconds so far` : `${Math.round(seconds / 60)} min so far`; };
  async function again() {
    busy = true;
    const answer = await readPlanAgain(config);
    busy = false;
    reason = answer.ok ? "" : answer.reason;
  }
</script>

<div class="reading-plan">
  <ul class="files" data-source-files>
    {#if requirements.standsAt}
      <!-- A PRD started by hand (Kiln Requirements Stages AC-BEGIN-04): where its documents stand, and Kiln continues from there. -->
      <li><b>Started by hand</b><span data-stands-at>{requirements.standsAt}. Kiln continues from there{#if !requirements.standsAt.startsWith("Technical design") && !requirements.standsAt.startsWith("Phase plan")}, with the early review once the PRD is refined{/if}.</span></li>
    {/if}
    {#each files as file (file)}<li><b>{requirements.standsAt ? "PRD" : foundKind}</b><span class="mono file">{requirements.standsAt ? fileName(file) : file}</span></li>{/each}
    <li><b>Committed</b><span><code class="mono">{origin.commit.slice(0, 8)}</code> on {requirements.start?.holds ?? requirements.sourceBranch ?? snapshot.settings.baseBranch}{requirements.start?.holds ? ", not merged yet" : ""}{origin.committedAt ? `, ${clockTime(origin.committedAt, new Date(now), { afterWord: true })}` : ""}</span></li>
  </ul>
  <!-- Where the plan shown came from, kept while it is read again or after a read fails (AC-PLAN-03). -->
  {#snippet shownSource()}Read from the Enso Method installed on this computer{#if plan.methodUpdatedAt}, last updated {day(plan.methodUpdatedAt)}{/if}. Kiln keeps no list of its own, so this is whatever your copy of the method does.{/snippet}
  {#snippet readButton(label: string)}{#if plan.canReadAgain}<button type="button" class="button small" disabled={!connected || lock.on || busy} onclick={again}>{label}</button>{/if}{/snippet}
  {#if plan.status === "read"}
    <div class="source" data-plan="read"><p>{@render shownSource()}</p>{@render readButton("Read again")}</div>
  {:else if plan.status === "reading"}
    {#if plan.readAt}<div class="source"><p>{@render shownSource()}</p></div>{/if}
    <div class="source reading" data-plan="reading" role="status">
      <div class="words"><strong>Reading the plan from the Enso Method installed here{#if plan.readingSince}{" · "}{elapsed(plan.readingSince)}{/if}</strong>
        <p>A short session reads the method's own map of what comes after source material and lists the stages, with the skill each one runs. The start doesn't wait for it: each stage's session finds the next stage itself, and the plan fills in here once it is read.</p></div>
    </div>
  {:else if plan.status === "failed"}
    {#if plan.readAt}<div class="source"><p>{@render shownSource()}</p></div>{/if}
    <div class="source failed" data-plan="failed" role="status">
      <div class="words"><strong>Kiln couldn't read the plan</strong>
        {#if plan.failure}<p class="why">{plan.failure.reason}</p>{/if}
        <p>You can still start. Each stage's session finds the next stage itself, and the plan fills in here as stages run.</p></div>
      {@render readButton("Read again")}
    </div>
  {:else}
    <div class="source" data-plan="none"><p>{plan.waitsForBilling ? "Kiln reads the plan once billing is approved for this PRD." : "Kiln hasn't read the plan yet."}</p>{@render readButton("Read the plan")}</div>
  {/if}

  <!-- A wait for billing is said whatever else the plan shows; with nothing else to show, it is the line above (AC-SPEND-02). -->
  {#if plan.waitsForBilling && plan.status !== "none"}<p class="why" data-plan-waits>Kiln reads the plan again once billing is approved for this PRD.</p>{/if}
  <!-- The choice the read ran on, and why it was that one (AC-MODEL-06, AC-ROUTE-04). -->
  {#if ranOn}<p class="why" data-plan-fallback>{ranOn}</p>{/if}

  {#if plan.status === "reading" || (plan.status !== "read" && !plan.readAt)}
    <div class="holds">
      <h3 class="eyebrow">What Kiln already knows</h3>
      <ul>
        <li>{waits ? "It waits for you at the early stakeholder review, once the PRD is refined, unless you turn that off." : "It has the early stakeholder review made once the PRD is refined, and carries on without waiting."}</li>
        <li>It always stops at the final stakeholder review, at the end of the requirements.</li>
        <li>It never starts the build by itself.</li>
      </ul>
    </div>
  {/if}

  {#if requirements.notice}
    <div class="notice" role="status">
      <strong>The plan changed at {time(requirements.notice.at)}</strong>
      {#if requirements.notice.methodUpdatedAt}<span>The Enso Method was updated on this computer {day(requirements.notice.methodUpdatedAt)}, {time(requirements.notice.methodUpdatedAt)}.</span>{/if}
      {#each requirements.notice.changes as change}<span>{change}</span>{/each}
      <span>Nothing already done is affected, and Kiln carries on.</span>
    </div>
  {/if}

  {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
</div>

<style>
  .reading-plan { display: flex; flex-direction: column; gap: 12px; padding: 2px 0 12px; }
  .files { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--dim); }
  .files li { display: flex; flex-wrap: wrap; gap: 2px 12px; min-width: 0; }
  .files li > span { min-width: 0; overflow-wrap: anywhere; }
  .files b { flex: 0 0 104px; font-weight: 500; color: var(--muted); }
  .file, code { font-size: 12.5px; }
  .why { margin: 0; font-size: 13px; color: var(--dim); line-height: 1.5; overflow-wrap: anywhere; }
  .source { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; padding: 12px 14px; border-radius: 12px; background: var(--bg); border: 1px solid var(--line); }
  .source p { margin: 0; flex: 1 1 260px; min-width: 0; font-size: 13px; color: var(--dim); line-height: 1.5; }
  .source .words { flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .source .words p { flex: none; }
  .source strong { font-size: 14.5px; font-weight: 600; color: var(--text); }
  .source.failed { border-color: rgba(230, 180, 80, 0.5); }
  .source .why { color: var(--muted); overflow-wrap: anywhere; }
  .holds { display: flex; flex-direction: column; gap: 10px; padding-top: 6px; }
  .holds ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .holds li { position: relative; display: block; padding: 0 0 0 22px; border: 0; font-size: 14px; color: var(--muted); line-height: 1.5; }
  .holds li::before { content: ""; position: absolute; left: 2px; top: 6px; width: 8px; height: 8px; border-radius: 999px; border: 1px solid var(--red); }
  .notice { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; border: 1px solid var(--line-strong); border-radius: 12px; font-size: 13.5px; color: var(--muted); line-height: 1.5; overflow-wrap: anywhere; }
  .notice strong { color: var(--text); font-weight: 600; }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); line-height: 1.5; overflow-wrap: anywhere; }
</style>
