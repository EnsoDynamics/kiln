<script lang="ts">
  // The Settings tab (Kiln Follow Your Run UI AC-SETTINGS-01 to 04, AC-DEFAULTS-01, 02 and 04): every
  // setting of the PRD in a row of its own, in one order before the start, at a review, while Kiln
  // works and once the work is delivered. A change is saved as it is made, for this PRD only. A row
  // that can't be changed stays in its place and says why. Whatever lets Kiln merge, or skips the
  // check inside a phase, asks first under its own row.
  import type { Snippet } from "svelte";
  import type { MergeBranch } from "../../../src/engine/engine.js";
  import { delivered, pullRequestsWait } from "../../../src/engine/run-state.js";
  import type { SettingRowKey } from "../../../src/engine/setting-rows.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { earlyMergeStops } from "../../../src/engine/start-card.js";
  import type { StartPause } from "../../../src/engine/start-from.js";
  import type { OptionalStep } from "../../../src/state/optional-steps.js";
  import { settingsDefaults } from "../lib/api.js";
  import { joinAnd } from "../lib/documents-found.js";
  import { answered, auditsCanRun, offLine, OPTIONAL_STEPS, skipQuestion, toggled, underWayLine, type StepKey } from "../lib/optional-steps.js";
  import { earlyMergesHelp, loopsExplained, loopsHelp, mergeQuestion, noBranchToMergeInto, pullRequestHelp, resumeHelp, showsChoice } from "../lib/settings-tab.js";
  import { SettingsSaves } from "../lib/settings-saves.svelte.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import AskFirst from "./AskFirst.svelte";
  import BranchSettings from "./BranchSettings.svelte";
  import DevelopmentDelivery from "./DevelopmentDelivery.svelte";
  import Icon from "./Icon.svelte";
  import PhasesAtOnce from "./PhasesAtOnce.svelte";
  import Segments from "./Segments.svelte";
  import SettingRow from "./SettingRow.svelte";
  import Switch from "./Switch.svelte";
  import TabLine from "./TabLine.svelte";
  import { stillSaved } from "../lib/tab-line.js";
  import UnreadableSettings from "./UnreadableSettings.svelte";

  let { snapshot, connected, saving = $bindable(false), changed, onchange }: {
    snapshot: Snapshot; connected: boolean;
    /** A change is on its way: Start waits for it. */ saving?: boolean;
    /** What a paused Start found had changed (run restart AC-FROM-06). */ changed?: StartPause["changed"] | undefined;
    onchange?: () => void;
  } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  const uid = $props.id();
  const saves = new SettingsSaves(config, () => snapshot);
  $effect(() => { saving = saves.busy; });

  const tab = $derived(saves.view);
  const settings = $derived(snapshot.settings);
  const row = (key: SettingRowKey) => saves.row(key)!;
  const branches = $derived(tab.mergeBranches);
  /** What early merges are asked about: once the build has started, only the repositories set up by then (AC-SETTINGS-04). */
  const earlyBranches = $derived(branches.filter(branch => !branch.automaticOnly));
  const canRun = $derived(auditsCanRun(snapshot));
  const auto = $derived(saves.value("pull_request") === true);
  const early = $derived(saves.value("early_merges") === true);
  const stepsOff = $derived(saves.value("extra_steps") as readonly OptionalStep[]);
  const loops = $derived({ delivery: saves.value("delivery_audit_loops") as number, test: saves.value("test_audit_loops") as number });
  /** Kiln left the finished run's merge to the person; new phases offered, the row is about the run they start. */
  const outcome = $derived(tab.newPhases || snapshot.feature.workingAgain ? undefined : snapshot.afterDelivery?.autoMerge?.outcome);
  /** Where the finished run's own merge is, once there is nothing left to press. */
  const merge = $derived(tab.newPhases || !delivered(snapshot) ? undefined : !snapshot.pullRequests?.length ? "none" : !pullRequestsWait(snapshot) ? "merged" : tab.mergeStarted ? "started" : undefined);
  const underway = $derived(snapshot.feature.startedAt !== undefined);

  /** The question open under a row, before anything is saved. */
  let asking = $state<"automatic" | "early" | "review" | undefined>(undefined);
  /** The rows whose icon was pressed: what each does stands under it. */
  let explained = $state({ steps: false, delivery: false, test: false });

  const save: SettingsSaves["save"] = (key, value, change) => { savedAs = undefined; problem = undefined; asking = undefined; onchange?.(); return saves.save(key, value, change); };

  const uncovered = $derived(earlyBranches.filter(branch => !branch.covered));
  /** What the question names: every branch while early merges are off, the ones not covered yet once they are on. */
  const askedEarly = $derived(early ? uncovered : earlyBranches);
  /** The branches a question named: all its Yes agrees to. */
  const agreedTo = (named: readonly MergeBranch[]) => named.flatMap(branch => branch.target ? [{ repository: branch.target.repository, baseBranch: branch.target.baseBranch }] : []);
  const allowEarly = (named: readonly MergeBranch[]) => void save("early_merges", true, { earlyMerges: true, earlyMergeTargets: agreedTo(named) });
  /** Early merges were asked for while no base branch can be read: the row says so in place of the question. */
  let earlyRefused = $state(false);
  const nowhereToMerge = $derived(noBranchToMergeInto(earlyBranches));
  function flipEarly(on: boolean) {
    if (!on) return void save("early_merges", false, { earlyMerges: false });
    earlyRefused = nowhereToMerge !== undefined;
    if (!earlyRefused) asking = "early";
  }
  /** The phases at which the run would stop, because early merges aren't allowed there (build preflight AC-ATTEND-05). */
  const stops = $derived(snapshot.documents?.plan ? earlyMergeStops(snapshot.documents.plan.phases, snapshot.documents.start?.startAt, early ? branches : undefined) : snapshot.start?.earlyMergeStops ?? []);
  const pendingLine = $derived(settings.earlyMerges?.pending ? settings.earlyMerges.on ? "Starts with the next session." : "Off from the next session. Merges already made stay merged." : undefined);

  function flipStep(key: StepKey, on: boolean) {
    const press = toggled(key, on);
    asking = press.asking ? "review" : undefined;
    if (press.save) void saveStep(key, on);
  }
  const saveStep = (key: StepKey, on: boolean) => { const { id } = OPTIONAL_STEPS.find(step => step.key === key)!; return save("extra_steps", on ? stepsOff.filter(step => step !== id) : [...stepsOff, id], { steps: { [key]: on } }); };
  const setLoops = (audit: "delivery" | "test", limit: number) => void save(`${audit}_audit_loops`, limit, { auditLoops: { [`${audit}Limit`]: limit } });

  // Save as my defaults and Go back to my defaults, for the tab as it was drawn. Its line stands until the next change here.
  const values = $derived(JSON.stringify(tab.rows.map(one => [one.key, saves.value(one.key)])));
  let savedAs = $state<string | undefined>(undefined);
  let pressing = $state(false);
  let problem = $state<string | undefined>(undefined);
  // Whatever differs again ends it, wherever it was changed, and so does the pull request opening (AC-DEFAULTS-01).
  $effect(() => { if (savedAs !== undefined && !stillSaved(tab, savedAs === values)) savedAs = undefined; });
  async function press(action: "save" | "go_back") {
    if (pressing) return;
    pressing = true; problem = undefined; savedAs = undefined; onchange?.();
    try {
      const answer = await saves.send(() => settingsDefaults(config, { action, revision: saves.view.revision }));
      if (!answer.ok) problem = answer.reason; else if (action === "save") savedAs = values;
    } finally { pressing = false; }
  }
</script>

{#snippet info(what: keyof typeof explained, label: string)}<button type="button" class="info" aria-label={label} aria-expanded={explained[what]} aria-controls="{uid}-{what}" onclick={() => (explained[what] = !explained[what])}><Icon name="info" size={16} strokeWidth={1.4} /></button>{/snippet}
{#snippet aboutSteps()}{@render info("steps", "What each step does")}{/snippet}
{#snippet aboutDelivery()}{@render info("delivery", "What a delivery audit loop is")}{/snippet}
{#snippet aboutTest()}{@render info("test", "What a test audit loop is")}{/snippet}

{#snippet stepper(audit: "delivery" | "test")}
  {@const one = row(`${audit}_audit_loops`)}
  <SettingRow row={one} keeps help={loopsHelp(audit, loops[audit], tab.newPrdLoops[`${audit}Limit`])} about={audit === "delivery" ? aboutDelivery : aboutTest} problem={saves.reason(one.key)}>
    <span class="stepper" role="group" aria-label="Max {audit} audit loops">
      <button type="button" aria-label="Fewer {audit} audit loops" disabled={!one.canChange || loops[audit] <= (one.minimum ?? 0)} onclick={() => setLoops(audit, loops[audit] - 1)}>−</button>
      <b data-loops>{loops[audit]}</b>
      <button type="button" aria-label="More {audit} audit loops" disabled={!one.canChange} onclick={() => setLoops(audit, loops[audit] + 1)}>+</button>
    </span>
  </SettingRow>
  <div id="{uid}-{audit}">{#if explained[audit]}<p class="note" data-loops-explained={audit}>{loopsExplained(audit, loops[audit])}</p>{/if}</div>
{/snippet}

<section id="settings-sheet" class="card" aria-label="Settings for this PRD" data-settings-tab>
  <fieldset disabled={!connected || lock.on}>
    <!-- With the person's file unreadable nothing here is their defaults: the box alone says what the tab shows. -->
    {#if !tab.unreadable || tab.standing !== "defaults"}<TabLine tab="settings" standing={tab} justSaved={stillSaved(tab, savedAs === values)} {underway} busy={pressing || saves.busy} {problem} onsave={() => press("save")} onback={() => press("go_back")} />{/if}
    {#if tab.unreadable}<div class="unreadable-file"><UnreadableSettings unreadable={tab.unreadable} /></div>{/if}

    {@render section("Where Kiln stops for you", stopsForYou)}
    {@render section("Phases", phases)}
    {@render section("Audits, after the last phase", audits)}
    {@render section("While it runs", whileItRuns)}
    <BranchSettings {snapshot} {saves} changed={(snapshot.start?.from === "final_review" ? snapshot.start.paused?.changed : changed) ?? []} {onchange} />
  </fieldset>
</section>

{#snippet section(name: string, body: Snippet)}<section class="part"><h3>{name}</h3>{@render body()}</section>{/snippet}

{#snippet stopsForYou()}
  <SettingRow row={row("early_review")} keeps={showsChoice(row("early_review"))} help="Once the PRD is refined, before the technical design" problem={saves.reason("early_review")}>
    <Segments label="At the early stakeholder review" options={[{ value: true, name: "Wait for me" }, { value: false, name: "Carry on without me" }]} value={saves.value("early_review") === true} disabled={!row("early_review").canChange} onpick={(wait) => void save("early_review", wait, { waitAtEarlyReview: wait === true })} />
  </SettingRow>
  <SettingRow row={row("final_review")} help="Once the phases are planned, before anything is built" />
  <SettingRow row={row("pull_request")} keeps={showsChoice(row("pull_request"))} help={pullRequestHelp({ auto, left: outcome === "held" || outcome === "refused" ? outcome : undefined, branches, audits: !!(canRun.delivery || canRun.test), merge })} problem={saves.reason("pull_request")}>
    <Segments label="At the final pull request" options={[{ value: false, name: "Wait for me" }, { value: true, name: "Merge automatically" }]} value={auto} disabled={!row("pull_request").canChange} onpick={(on) => { if (on === true) asking = "automatic"; else void save("pull_request", false, { autoMerge: false }); }} />
  </SettingRow>
  {#if row("pull_request").endedBy}
    {@const change = row("pull_request").endedBy!}
    <p class="note amber">{change.label ?? "This PRD"} now merges into {change.branch}, so Kiln is back to waiting for you. Choose Merge automatically again if it may merge there too.</p>
  {/if}
  {#if asking === "automatic" && row("pull_request").canChange}<AskFirst {...mergeQuestion("automatic", branches)} onyes={() => void save("pull_request", true, { autoMerge: true, autoMergeTargets: agreedTo(branches) })} onno={() => (asking = undefined)} />{/if}
{/snippet}

{#snippet phases()}
  {@const atOnce = row("phases_at_once")}
  <div class="at-once" data-setting="phases_at_once" data-can-change={atOnce.canChange}>
    <span class="at-once-head"><span class="name">How many phases to build at once</span>{#if atOnce.reason}<span class="fixed" data-fixed>{#if atOnce.mark === "done"}<span class="done"><Icon name="check" size={14} /></span>{/if}{atOnce.reason}</span>{/if}</span>
    <PhasesAtOnce {snapshot} {saves} onpicked={() => { savedAs = undefined; problem = undefined; onchange?.(); }} />
  </div>
  <SettingRow row={row("extra_steps")} keeps help="Every new PRD starts with all three on" about={aboutSteps} problem={saves.reason("extra_steps")}>
    <span class="chips" role="group" aria-label="Extra steps in each phase">
      {#each OPTIONAL_STEPS as step (step.key)}
        {@const on = !stepsOff.includes(step.id)}
        <button type="button" class="chip" class:off={!on} aria-pressed={on} data-step={step.id} disabled={!row("extra_steps").canChange} onclick={() => flipStep(step.key, !on)}>{#if on}<Icon name="check" size={13} strokeWidth={2.2} />{/if}{step.name}</button>
      {/each}
    </span>
  </SettingRow>
  {#if snapshot.estimates.carryingOn.length && row("extra_steps").canChange}<p class="note" data-steps-under-way>{underWayLine(snapshot.estimates.carryingOn)}</p>{/if}
  <div id="{uid}-steps">
    {#if explained.steps}<dl class="lines" data-steps-explained>{#each OPTIONAL_STEPS as step (step.key)}<dt>{step.name}</dt><dd>{step.what}</dd>{/each}<dt>Without them</dt><dd>Kiln still builds, tests and commits every phase.</dd></dl>{/if}
  </div>
  {#if stepsOff.length}<dl class="lines" data-steps-off>{#each OPTIONAL_STEPS.filter(step => stepsOff.includes(step.id)) as step (step.key)}<dt>{step.name}</dt><dd>{offLine(step.key, canRun)}</dd>{/each}</dl>{/if}
  {#if asking === "review" && row("extra_steps").canChange}<AskFirst {...skipQuestion(canRun.delivery)} yes="Skip it" no="Keep it on" onyes={() => { if (answered("skip").save) void saveStep("deliverableReview", false); }} onno={() => (asking = undefined)} />{/if}
  <SettingRow row={row("early_merges")} keeps beside help={earlyMergesHelp(earlyBranches)} problem={earlyRefused && nowhereToMerge ? nowhereToMerge : saves.reason("early_merges")}>
    <Switch label="Allow early merges" on={early} disabled={!row("early_merges").canChange || asking === "early"} onflip={flipEarly} />
  </SettingRow>
  {#if pendingLine}<p class="note" data-early-pending>{pendingLine}</p>{/if}
  {#if row("early_merges").endedBy}
    {@const change = row("early_merges").endedBy!}
    <p class="note amber">{change.label ?? "This PRD"} now merges into {change.branch}, so early merges are off. Turn them on again if Kiln may merge there during the build.</p>
  {/if}
  {#if early && uncovered.length && row("early_merges").canChange && asking !== "early"}
    <p class="note amber" data-early-uncovered>{joinAnd(uncovered.map(one => one.target ? `${one.target.baseBranch} in ${one.label}` : `${one.label}, whose base branch Kiln can’t read yet,`))} {uncovered.length === 1 ? "isn’t" : "aren’t"} covered.{#if uncovered.some(one => one.target)}{" "}<button type="button" class="link" onclick={() => (asking = "early")}>Allow early merges there too</button>{/if}</p>
  {/if}
  {#if asking === "early" && row("early_merges").canChange}
    {@const question = mergeQuestion("early", askedEarly, earlyBranches.length > 1)}
    <AskFirst {...question} body={`${question.body}${snapshot.feature.state === "implementing" ? " The session working now carries on without it; the next one can merge." : ""}`} onyes={() => allowEarly(askedEarly)} onno={() => (asking = undefined)} />
  {/if}
  {#if stops.length}
    <p class="note amber" role="note" data-early-stops><strong>The run will stop at {joinAnd(stops.map(one => `Phase ${one.id}`))}.</strong>{" "}{stops.map(one => `${stops.length > 1 ? `Phase ${one.id}` : "It"} merges${one.branch ? ` into ${one.branch}` : ""} early.`).join(" ")}{early ? uncovered.some(one => one.target) ? " Allow early merges there too to keep it going." : "" : " Turn on Allow early merges to keep it going."}</p>
  {/if}
  {#if !delivered(snapshot)}<DevelopmentDelivery {snapshot} {config} {connected} part="record" />{/if}
{/snippet}

{#snippet audits()}{@render stepper("delivery")}{@render stepper("test")}{/snippet}

{#snippet whileItRuns()}
  {@const resume = row("resume_after_usage_limit")}
  {@const awake = saves.row("keep_awake")}
  <SettingRow row={resume} keeps beside help={resumeHelp(saves.value(resume.key) === true)} problem={saves.reason(resume.key)}>
    <Switch label="Resume after a usage limit" on={saves.value(resume.key) === true} disabled={!resume.canChange} onflip={(on) => void save(resume.key, on, { resumeAfterUsageLimit: on })} />
  </SettingRow>
  {#if awake}
    <SettingRow row={awake} keeps beside help="Closing the lid can still put it to sleep" problem={saves.reason(awake.key) ?? settings.keepAwakeError}>
      <Switch label="Keep this computer awake" on={saves.value(awake.key) === true} disabled={!awake.canChange} onflip={(on) => void save(awake.key, on, { keepAwake: on })} />
    </SettingRow>
  {/if}
{/snippet}

<style>
  .card { gap: 0; padding: 6px 20px 14px; }
  fieldset { display: flex; flex-direction: column; margin: 0; padding: 0; border: 0; min-width: 0; }
  .unreadable-file { padding: 14px 0 0; }
  .part { display: flex; flex-direction: column; padding: 20px 0 12px; border-top: 1px solid var(--line); min-width: 0; }
  fieldset > .part:first-of-type { border-top: 0; }
  h3 { margin: 0 0 4px; font-size: 16px; font-weight: 600; }
  .name { font-size: 14.5px; font-weight: 500; }
  .at-once { display: flex; flex-direction: column; gap: 8px; padding: 6px 0 0; }
  .at-once-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 24px; }
  .fixed { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: var(--muted); }
  .done { display: inline-flex; color: var(--green); }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { display: inline-flex; align-items: center; gap: 7px; min-height: 38px; padding: 0 13px; border: 1px solid rgba(237, 232, 221, 0.5); border-radius: 999px; background: rgba(237, 232, 221, 0.07); color: var(--text); font-size: 14px; font-weight: 500; cursor: pointer; }
  .chip.off { border-style: dashed; border-color: rgba(237, 232, 221, 0.3); background: none; color: var(--dim); text-decoration: line-through; }
  .chip:disabled { cursor: default; opacity: 0.6; }
  .info { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: -6px 0; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--muted); cursor: pointer; }
  .info:hover, .info[aria-expanded="true"] { color: var(--text); }
  .stepper { display: inline-flex; align-items: center; border: 1px solid var(--line-stronger); border-radius: 11px; background: var(--bg); }
  .stepper button { width: 40px; height: 38px; padding: 0; border: 0; background: none; color: var(--text); font-size: 18px; line-height: 1; cursor: pointer; }
  .stepper button:disabled { opacity: 0.35; cursor: default; }
  .stepper b { min-width: 24px; text-align: center; font-size: 15px; font-weight: 600; }
  .lines { display: grid; grid-template-columns: minmax(110px, max-content) minmax(0, 1fr); gap: 6px 16px; margin: 0; padding: 4px 0 12px; font-size: 13.5px; line-height: 1.5; }
  dt { font-weight: 600; }
  dd { margin: 0; color: var(--muted); }
  .note { margin: -4px 0 10px; font-size: 13px; line-height: 1.5; color: #a39c8e; overflow-wrap: anywhere; }
  .note.amber { color: var(--amber); }
  .link { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  @media (max-width: 640px) { .card { padding: 4px 14px 12px; } .lines { grid-template-columns: minmax(0, 1fr); gap: 2px; } dd + dt { margin-top: 8px; } }
</style>
