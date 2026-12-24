<script lang="ts">
  // The requirements plan (Kiln Requirements Stages AC-PLAN-01, AC-PLAN-03 to 05, AC-PLAN-07,
  // AC-STAGE-03, AC-MODEL-01, AC-MODEL-03, AC-MODEL-04; mockups 4, 5, 6, 7 and 11): where the plan
  // came from and when the method was last updated, with Read again; while it is read, or when it
  // can't be, what holds whatever it turns out to be; a notice of what changed; then every stage in
  // order with its skill, state, model and Change, the stops marked, and the build. Rows are drawn
  // as the phase plan's are: the mark in its circle, the title, what runs, the model line, the
  // facts and the state pill.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { readPlanAgain } from "../lib/api.js";
  import { reviewRow, rowFacts, rowLook, skillVerb, stageCount, stageMark, stageRows, stopTag } from "../lib/requirements.js";
  import { clockTime } from "../lib/time.js";
  import { planReadRouteText } from "../lib/models.js";
  import { phasePath, routedClick } from "../lib/router.svelte.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import PhaseCircle from "./PhaseCircle.svelte";
  import Pill from "./Pill.svelte";
  import RowModel from "./RowModel.svelte";

  let { snapshot, connected, now: given, heading = "Requirements plan" }: { snapshot: Snapshot; connected: boolean; now?: number; heading?: string } = $props();
  const lock = instructionLock();
  // The screen before Start passes no clock: the reading time and the running stage's minutes tick here while connected.
  let ticking = $state(Date.now());
  $effect(() => { if (given !== undefined || !connected) return; const timer = setInterval(() => (ticking = Date.now()), 1000); return () => clearInterval(timer); });
  const now = $derived(given ?? ticking);
  const { config, router } = viewContext();
  const requirements = $derived(snapshot.requirements!);
  const plan = $derived(requirements.plan);
  const ranOn = $derived(planReadRouteText({ ...plan, agent: plan.ranOnAgent }, plan.status));
  const underway = $derived(snapshot.feature.state !== "not_started");
  const waits = $derived(snapshot.settings.waitAtEarlyReview?.value !== false);
  const stages = $derived(stageRows(snapshot));
  const doneCount = $derived(stages.filter(row => row.state === "done" && row.key !== "kiln:next").length);
  const count = $derived(stageCount(snapshot));
  const waitingAt = $derived(reviewRow(snapshot)?.key);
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

<section class="plan" aria-labelledby="requirements-plan-h">
  <div class="head">
    <h2 id="requirements-plan-h" class="eyebrow">{heading}</h2>
    <span class="count">{#if underway}{doneCount} of {count} done{:else if plan.status === "read" || plan.readAt}{count} stages · Each stage runs on the model shown{/if}</span>
  </div>

  <!-- Where the plan shown came from, kept while it is read again or after a read fails (AC-PLAN-03). -->
  {#snippet shownSource()}Read from the Enso Method installed on this computer{#if plan.methodUpdatedAt}, last updated {day(plan.methodUpdatedAt)}{/if}. Kiln keeps no list of its own, so this is whatever your copy of the method does.{/snippet}
  {#snippet readButton(label: string)}{#if plan.canReadAgain}<button type="button" class="button small" disabled={lock.on || !connected || busy} onclick={again}>{label}</button>{/if}{/snippet}
  {#if plan.status === "read"}
    <div class="source" data-plan="read"><p>{@render shownSource()}</p>{@render readButton("Read again")}</div>
  {:else if plan.status === "reading"}
    {#if plan.readAt}<div class="source"><p>{@render shownSource()}</p></div>{/if}
    <div class="source reading" data-plan="reading" role="status">
      <div class="words"><strong>{#if connected}Reading the plan from the Enso Method installed here{#if plan.readingSince}{" · "}{elapsed(plan.readingSince)}{/if}{:else}Last known: reading the plan from the Enso Method installed here{/if}</strong>
        <p>A short session reads the method's own map of what comes after source material and lists the stages, with the skill each one runs. Start doesn't wait for it: each stage's session finds the next stage itself, and the plan fills in here once it is read.</p></div>
    </div>
  {:else if plan.status === "failed"}
    {#if plan.readAt}<div class="source"><p>{@render shownSource()}</p></div>{/if}
    <div class="source failed" data-plan="failed" role="status">
      <div class="words"><strong>Kiln couldn't read the plan</strong>
        {#if plan.failure}<p class="why">{plan.failure.reason}</p>{/if}
        <p>Start still works. Each stage's session finds the next stage itself, and the plan fills in here as stages run.</p></div>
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

  <ol>
    {#each requirements.rows as row, index (row.key + index)}
      {#if row.key === "build" && snapshot.preflight?.planned?.before === "build"}
        <!-- The preflight runs at Start the build, so its row sits just above the build (AC-FINAL-04). -->
        <li data-stage="preflight" data-state="planned">
          <PhaseCircle id="PF" tone="planned" />
          <span class="names"><span class="title quiet">Preflight</span><span class="what">Runs at Start the build: checks access and stops, then goes straight on</span>
            {#if snapshot.preflight.planned.model}<RowModel model={snapshot.preflight.planned.model} target="preflight" {underway} agents={snapshot.agents} {connected} label="Preflight model" />{/if}</span>
          <span class="state"><Pill tone="dashed">Planned</Pill></span>
        </li>
      {/if}
      {@const look = rowLook(row, snapshot, connected)}
      {@const tag = row.key === "build" ? undefined : stopTag(row, stages, waits, waitingAt === row.key)}
      {@const facts = rowFacts(row, now)}
      <li data-stage={row.key} data-state={row.state} class:stop={tag !== undefined && row.state !== "done"}>
        <PhaseCircle id={stageMark(snapshot, row)} tone={look.circle} />
        <span class="names">
          <span class="title-line"><span class="title" class:quiet={row.state === "planned"}>{row.title}</span>{#if tag}<span class="tag you">{tag}</span>{/if}</span>
          {#if row.details}
            {@const link = phasePath(config.base, `req-${row.activityId}`)}
            <a href={link} onclick={(event) => routedClick(event, router, link)}>Details</a>
          {/if}
          {#if row.key === "build"}
            <span class="what">{snapshot.feature.state === "final_review" ? "You start it from this screen." : "Phases appear once the phase plan is written. You start it from the final review."}</span>
          {:else if row.skill}
            <span class="what">{connected || row.state !== "running" ? skillVerb(row) : "Started"} <span class="mono skill">{row.skill}</span>{#if row.otherSkills?.length}, and also ran {#each row.otherSkills as skill, at}{at ? ", " : ""}<span class="mono skill">{skill}</span>{/each}{/if}</span>
          {/if}
          {#if row.addedByKiln}<span class="small">{row.addedByKiln === "early" ? "Added by Kiln: the method makes a review here only when asked" : "Added by Kiln: refreshed first only if the phase plan changed what the review is made from"}</span>{/if}
          {#if row.model}<RowModel model={row.model} {underway} target={row.state === "done" ? undefined : { stage: row.key }} agents={snapshot.agents} {connected} label={`${row.title} model`} rememberSkill={row.key === "kiln:next" ? undefined : row.skill} decision={row.model.state === "running_on" ? undefined : row.launchDecision} />{/if}
          {#if row.key === "kiln:next" && requirements.standsAt}<span class="small">The first session finds where the PRD stands and runs its next stage. When it reports, the rows before that stage drop away and Kiln says which stage it continues from.</span>{/if}
          {#if row.savedChoiceUnmatched}<span class="small">A choice saved for <code>{row.savedChoiceUnmatched.skill}</code> no longer applies, since the plan no longer runs it. This stage runs on its default.</span>{/if}
          {#each row.feedback ?? [] as applied}<span class="small">Feedback sent at {time(applied.sentAt)}. Worked in and pushed at {time(applied.appliedAt)}, in <code>{applied.commit.slice(0, 7)}</code>.</span>{/each}
        </span>
        <span class="state">
          {#if facts}<span class="facts">{facts}</span>{/if}
          <Pill tone={look.pill} icon={look.icon} spin={look.spin === true}>{look.text}</Pill>
        </span>
      </li>
    {/each}
  </ol>
  {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
</section>

<style>
  .plan { display: flex; flex-direction: column; gap: 12px; }
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 16px; }
  .count { font-size: 13px; color: var(--dim); }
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
  .notice { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; border: 1px solid var(--line-strong); border-radius: 12px; font-size: 13.5px; color: var(--muted); line-height: 1.5; }
  .notice strong { color: var(--text); font-weight: 600; }
  ol { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  ol > li { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; padding: 16px 0; border-bottom: 1px solid var(--line); }
  ol > li:last-child { border-bottom: 0; }
  /* The stops still ahead are boxed, as the mockups draw them. */
  ol > li.stop { margin: 8px -14px; padding: 14px; border-radius: 12px; border: 1px solid rgba(226, 105, 79, 0.45); background: var(--bg); }
  ol > li.stop:last-child { border-bottom: 1px solid rgba(226, 105, 79, 0.45); }
  .names { flex: 1 1 240px; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .title-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .title { font-size: 16px; font-weight: 500; color: var(--text); }
  .title.quiet { color: var(--muted); }
  .tag.you { border-color: rgba(226, 105, 79, 0.6); color: var(--red); font-weight: 500; }
  .what { font-size: 13.5px; color: var(--muted); overflow-wrap: anywhere; }
  .skill { font-size: 12.5px; }
  .small { font-size: 12.5px; color: var(--dim); line-height: 1.5; }
  code { font-family: var(--mono); font-size: 12px; }
  .state { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 12px; }
  .facts { font-size: 13px; color: var(--dim); white-space: nowrap; }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); line-height: 1.5; }
</style>
