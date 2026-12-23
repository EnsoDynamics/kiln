<script lang="ts">
  // The PRD's settings while Kiln works, is paused or is disconnected (PRD AC-WATCH-07,
  // AC-VIEW-08): the Models card, how models are picked and its link to Model defaults, where they
  // are changed (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-02; the plan's rows show each
  // activity's); keep-awake, which
  // applies at once (AC-KEEP-07: closing the lid can still sleep); and the worktree, feature
  // branch and one pull request, fixed for the PRD. Without a live Kiln, Change and the checkbox
  // are disabled in place (technical design, "Connection"). A multi-repository PRD lists the
  // workspace folder and each repository's base, fixed, as Documents found draws them without
  // their help text (multi-repo AC-PRS-04, AC-SHOW-01). Under keep-awake, which covers a wait for
  // usage too, "Resume after a usage limit" applies at once, as the waiting screen draws it
  // (usage-limit recovery AC-AUTO-03, AC-AUTO-04). Last, the two audit loop limits, changeable
  // while Kiln runs and applied from its next decision whether to run that audit, each at or above
  // the runs already made (Kiln Deliver When Audit Loops Run Out AC-CHOICE-02), with Each
  // implementation phase runs directly above them (Kiln Optional Implementation Steps AC-STEPS-01).
  // Laid out as the Kiln Run Settings and Early Merges prototype draws it: the Models block with its
  // Change models button and, beneath, the line that a started phase keeps its model; the switches;
  // Allow early merges with its collapsed list of what Kiln does in each repository (Kiln Development
  // Deployments AC-PERMIT-04), with Auto merge when done between the switch and the list (Kiln After Delivery
  // AC-MERGE-10); then Where Kiln works, tagged Fixed for this PRD.
  import DevelopmentDelivery from "./DevelopmentDelivery.svelte";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { Settings } from "../../../src/state/records.js";
  import { changeSettings } from "../lib/api.js";
  import { addedLabel, folderShown, repositoriesLine } from "../lib/progress.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import { mergeAgent } from "../lib/agents.js";
  import AuditLoopSettings from "./AuditLoopSettings.svelte";
  import PhasesRunSettings from "./PhasesRunSettings.svelte";
  import OptionalStepsSettings from "./OptionalStepsSettings.svelte";
  import { auditsCanRun } from "../lib/optional-steps.js";
  import ModelsCard from "./ModelsCard.svelte";
  import EarlyMergesSetting from "./EarlyMergesSetting.svelte";
  import AutoMergeSetting from "./AutoMergeSetting.svelte";
  import Icon from "./Icon.svelte";
  import { shownLoopSettings } from "../lib/audit-loops.js";

  let { snapshot, connected }: { snapshot: Snapshot; connected: boolean } = $props();
  const lock = instructionLock();
  const { config } = viewContext();
  const settings = $derived(snapshot.settings);
  const folder = $derived(folderShown(settings.workspaceFolder));
  let reason = $state<string | undefined>(undefined);

  // Until the build starts, a requirements run's activities are stages (Kiln Requirements Stages AC-MODEL-05).
  const inRequirements = $derived(!!snapshot.requirements && snapshot.feature.phasesTotal === 0);
  const keepsModel = $derived(`A ${inRequirements ? "stage" : "phase"} that has started keeps the model it started with.`);

  async function save(change: Partial<Omit<Settings, "phasesRun">>) {
    const answer = await changeSettings(config, change);
    reason = answer.ok ? undefined : answer.reason;
  }
</script>

<DevelopmentDelivery {snapshot} {config} {connected} />

<section class="card" aria-labelledby="set-h">
  <div class="intro"><h2 id="set-h" class="eyebrow">Settings for this PRD</h2>{#if !connected}<span class="note">Reconnect to Kiln before changing settings.</span>{/if}</div>
  <dl>
    <div class="setting"><ModelsCard {snapshot} settings note={keepsModel} /></div>
    <div class="setting">
      <div class="words">
        <dt>Keep awake</dt><dd class="value">While a session works or Kiln waits</dd><dd class="help">Closing the lid can still put the computer to sleep.</dd>
        {#if settings.keepAwakeError}<dd class="message">{settings.keepAwakeError}</dd>{/if}
      </div>
      <label class="awake"><input type="checkbox" checked={settings.keepAwake} disabled={lock.on || !connected} aria-label="Keep this computer awake" onchange={(event) => save({ keepAwake: event.currentTarget.checked })} />{settings.keepAwake ? "On" : "Off"}</label>
    </div>
    <div class="setting">
      <div class="words"><dt>Resume after a usage limit</dt><dd class="help limit-help">Switch off to finish the {inRequirements ? "stage" : "phase"} yourself; Needs you then shows how.</dd></div>
      <label class="awake"><input type="checkbox" checked={settings.resumeAfterUsageLimit} disabled={lock.on || !connected} aria-label="Resume after a usage limit" onchange={(event) => save({ resumeAfterUsageLimit: event.currentTarget.checked })} />{settings.resumeAfterUsageLimit ? "On" : "Off"}</label>
    </div>
    {#if settings.waitAtEarlyReview}
      <div class="setting">
        <div class="words"><dt>Wait for me at the early review</dt><dd class="help limit-help">{settings.waitAtEarlyReview.canChange ? "You can change this until the refinement finishes." : "The PRD's refinement has finished, so this is fixed."}</dd></div>
        <label class="awake"><input type="checkbox" checked={settings.waitAtEarlyReview.value} disabled={lock.on || !connected || !settings.waitAtEarlyReview.canChange} aria-label="Wait for me at the early review" onchange={(event) => save({ waitAtEarlyReview: event.currentTarget.checked })} />{settings.waitAtEarlyReview.value ? "On" : "Off"}</label>
      </div>
    {/if}
    {#if reason}<span class="message">{reason}</span>{/if}
    {#if settings.earlyMerges}<div class="group"><EarlyMergesSetting {snapshot} {connected} working={snapshot.feature.state === "implementing"}><AutoMergeSetting {snapshot} {connected} /></EarlyMergesSetting></div>
    {:else if settings.autoMerge}<div class="group"><AutoMergeSetting {snapshot} {connected} /></div>{/if}
    <div class="group fixed" role="group" aria-labelledby="where-h">
      <div class="where-head"><span id="where-h" class="lab">Where Kiln works</span><span class="fixed-tag"><Icon name="lock" size={11} />Fixed for this PRD</span></div>
      {#if snapshot.feature.multiRepository}
        <div class="more">
          <dt>Workspace folder</dt>
          <dd class="value mono path">{folder[0]}<wbr /><span class="nowrap">{folder[1]}</span></dd>
          <dd class="count">{repositoriesLine(snapshot.repositories)}</dd>
        </div>
        <div class="more">
          <dt>Feature branch</dt>
          <dd class="value mono path">{settings.featureBranch}</dd>
        </div>
        <div class="more">
          <dt class="repos-head"><span>Repositories</span><span>Branch from, and PR into</span></dt>
          <dd>
            <ul class="repos">
              {#each snapshot.repositories as row (row.name)}
                <li>
                  <!-- Each row as Documents found's found row: label, address path and checkout folder, fixed (find repositories anywhere AC-SEE-04). -->
                  <span class="repo-text">
                    <span class="repo"><span class="mono repo-name">{row.label}</span>{#if row.kind === "prd"}<span class="tag">PRD’s repository</span>{:else if row.addedInPhase !== undefined}<span class="tag">{addedLabel(row.addedInPhase)}</span>{/if}</span>
                    <span class="where"><span class="mono">{row.addressPath}</span>{#if row.checkoutFolder}<span class="dot">{" · "}</span><span class="mono">{row.checkoutFolder}</span>{/if}</span>
                  </span>
                  <span class="mono base">{row.baseBranch}</span>
                </li>
              {/each}
            </ul>
          </dd>
        </div>
      {:else}
        <div class="more">
          <dt>Worktree</dt>
          <dd class="value mono path">{settings.worktreePath}</dd>
        </div>
        <div class="more">
          <dt>Feature branch</dt>
          <dd class="value mono path">{settings.featureBranch}</dd>
        </div>
        <div class="more">
          <dt>Branch from, and PR into</dt>
          <dd class="value mono path">{settings.baseBranch}</dd>
        </div>
      {/if}
      <!-- The commit Kiln started from, and what changed since Documents found was drawn (run restart AC-FROM-06). -->
      {#if settings.startedFrom}<div class="more"><dt>Started from</dt><dd class="started-from">{settings.startedFrom}</dd></div>{/if}
    </div>
  </dl>
  {#if !inRequirements && snapshot.estimates}<PhasesRunSettings {snapshot} {config} disabled={!connected} editInline />{/if}
  <!-- Each implementation phase runs, directly above the Audit loops settings and disabled as they are (Kiln Optional Implementation Steps AC-STEPS-01, AC-STEPS-05). -->
  <OptionalStepsSettings steps={settings.steps} canRun={auditsCanRun(snapshot)} {config} disabled={!connected} />
  <AuditLoopSettings settings={shownLoopSettings(snapshot)} {config} view={snapshot.auditLoops} disabled={!connected} short />
</section>

<style>
  .intro { display: flex; flex-direction: column; gap: 4px; }
  .note { font-size: 13px; color: var(--dim); line-height: 1.5; }
  dl { margin: 0; display: flex; flex-direction: column; gap: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  .setting { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .words { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  dt { font-size: 12.5px; color: var(--dim); }
  dd { margin: 0; }
  .value { font-size: 14.5px; color: var(--text); }
  .help { font-size: 12.5px; color: var(--dim); line-height: 1.5; }
  .limit-help { font-size: 13px; }
  .message { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
  .awake { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); cursor: pointer; flex: 0 0 auto; }
  .awake input { width: 18px; height: 18px; margin: 0; accent-color: var(--red); }
  .group { padding-top: 14px; border-top: 1px solid var(--line); }
  .fixed { display: flex; flex-direction: column; gap: 12px; }
  .where-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .lab { font-size: 12.5px; color: var(--dim); }
  .fixed-tag { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--line-strong); font-size: 12px; color: var(--muted); white-space: nowrap; }
  .fixed dd, .more dd { font-size: 13.5px; color: var(--muted); line-height: 1.55; }
  .more { display: flex; flex-direction: column; gap: 3px; }
  .started-from { overflow-wrap: anywhere; }
  .fixed dd.value, .more dd.value { color: var(--text); }
  .path { font-size: 13px; overflow-wrap: anywhere; }
  .fixed dd.count { font-size: 13px; }
  .repos-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; }
  .repos { list-style: none; margin: 4px 0 0; padding: 0; border-top: 1px solid var(--line); }
  .repos li { display: grid; grid-template-columns: minmax(0, 1fr) max-content; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .repo { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-width: 0; }
  .repo-name { font-size: 13px; color: var(--text); overflow-wrap: anywhere; }
  .repo-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .where { font-size: 12px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  .where .mono { font-size: 12px; }
  .dot { color: var(--dim); }
  .base { font-size: 13px; color: var(--muted); }
  .nowrap { white-space: nowrap; }
</style>
