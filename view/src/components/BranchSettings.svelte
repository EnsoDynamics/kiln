<script lang="ts">
  // The Settings tab's Branch section (Kiln Follow Your Run UI AC-SETTINGS-01, AC-KEEP-01): a new
  // branch or one that exists, the base each repository's work is merged into, and the worktree or
  // workspace folder; why a branch can't be used, which checkout Kiln uses, bringing a branch up to
  // date, linked documents Kiln didn't follow, and the commit it started from with what had changed
  // by then. Before the run starts each is a field, saved as it is typed or picked; from then on it
  // is the text it was fixed at. At the final review of a PRD in several repositories, the base
  // branches still open are fields again, and each repository says what it needs before the build can
  // start (Kiln Start the Build Repositories AC-LIST-01 to 04, AC-HOLD-01).
  import { delivered } from "../../../src/engine/run-state.js";
  import type { RepositoryRow, Snapshot } from "../../../src/engine/snapshot.js";
  import type { StartPause } from "../../../src/engine/start-from.js";
  import { BASE_SET } from "../../../src/engine/setting-rows.js";
  import { changeRepositoryLocation, changeSettings, checkStart, locateRepository, type SettingsPageChange } from "../lib/api.js";
  import { adoptedWorktreeHelp, linkedDocumentsLine, setOnce } from "../lib/documents-found.js";
  import { folderShown, repositoriesLine, repositoryLabel } from "../lib/progress.js";
  import { repositoryWork } from "../lib/settings-tab.js";
  import type { SettingsSaves } from "../lib/settings-saves.svelte.js";
  import { viewContext } from "../lib/view-context.js";
  import CatchUpOffer from "./CatchUpOffer.svelte";
  import RepositoryQuestion from "./RepositoryQuestion.svelte";
  import Segments from "./Segments.svelte";
  import TakenBranch from "./TakenBranch.svelte";

  let { snapshot, saves, changed = [], onchange }: {
    snapshot: Snapshot; saves: SettingsSaves;
    /** What a paused Start found had changed, drawn in amber (run restart AC-FROM-06). */ changed?: StartPause["changed"];
    /** Any change here ends that pause. */ onchange?: (() => void) | undefined;
  } = $props();
  const { config } = viewContext();
  const uid = $props.id();
  const NEVER_REWRITES = "Kiln adds its commits to this branch and pushes them. It never rewrites, resets or force-pushes it.";

  const settings = $derived(snapshot.settings);
  const row = $derived(saves.row("branch")!);
  const open = $derived(row.canChange);
  const inParallel = $derived(settings.phasesRun?.choice === "in_parallel");
  const several = $derived(snapshot.feature.multiRepository);
  const documents = $derived(snapshot.documents);
  // Where the run would start, whichever way it starts: from finished documents, or with a PRD Kiln writes.
  const written = $derived(snapshot.requirements?.start);
  const planned = $derived(documents?.start ?? written);
  const existing = $derived(planned?.from === "existing");
  const branchOpen = $derived(open && !settings.fixed.featureBranch);
  /** Whether a new branch or an existing one is offered: once Kiln has read the branches, and still in its place once a Start that failed partway fixed the branch. */
  const choosing = $derived(!!planned && snapshot.feature.state === "not_started");
  /** A run under way: its branch and folders are fixed, whatever a base branch still is. */
  const underway = $derived(snapshot.feature.startedAt !== undefined);
  /** Why the branch and its folders are fixed before the run has started. */
  const made = $derived(choosing && !branchOpen ? row.reason : undefined);
  const startRepository = (name: string) => planned?.repositories.find(one => one.name === name);
  const prdRow = $derived(snapshot.repositories.find(one => one.kind === "prd"));
  const adopted = $derived(planned && existing ? startRepository(snapshot.feature.repositoryName)?.worktree : undefined);
  const adoptedFolder = $derived(existing ? planned?.workspaceFolder : undefined);
  const offer = $derived(open && existing ? planned?.catchUp : undefined);
  const baseLabel = $derived(existing || settings.startedOn === "existing" ? "Merge into" : "Branch from, and merge into");
  const finished = $derived(delivered(snapshot));
  const folder = $derived(folderShown(settings.workspaceFolder));
  const prdBases = $derived(settings.baseBranches?.length ? settings.baseBranches : settings.baseBranch ? [settings.baseBranch] : []);
  const basesOf = (one: RepositoryRow) => one.baseBranches?.length ? one.baseBranches : one.baseBranch ? [one.baseBranch] : [];
  const withSlash = (path: string) => path === "" || path.endsWith("/") ? path : `${path}/`;

  async function save(change: SettingsPageChange) {
    onchange?.();
    await saves.send(() => changeSettings(config, change), "branch");
  }
  // Text fields keep what the person types; the saved value comes back with the next snapshot.
  type TextField = "workspaceFolder" | "worktreePath" | "featureBranch";
  let drafts = $state<Partial<Record<TextField, string>>>({});
  const timers: Partial<Record<TextField, ReturnType<typeof setTimeout>>> = {};
  function typed(field: TextField, value: string) {
    drafts[field] = value;
    clearTimeout(timers[field]);
    timers[field] = setTimeout(() => void save({ [field]: value }), 400);
  }
  function committed(field: TextField) {
    clearTimeout(timers[field]);
    const value = drafts[field];
    if (value !== undefined && value !== settings[field]) void save({ [field]: value });
    delete drafts[field];
  }
  const startFrom = (from: "new" | "existing") => void save({ start: { from, bringUpToDate: planned?.bringUpToDate ?? true } });
  /** The PRD's repository's base is `baseBranch`; every other repository's goes under `bases`, by name (multi-repo HTTP API). */
  const chooseBase = (one: RepositoryRow, base: string) => void save(one.kind === "prd" ? { baseBranch: base } : { bases: { [one.name]: base } });

  /** An answer to a row's question (find repositories anywhere AC-ASK-03). */
  async function answer(one: RepositoryRow, place: string): Promise<{ ok: boolean; reason?: string }> {
    const result = await locateRepository(config, one.question!.repository, place);
    return result.ok ? { ok: true } : { ok: false, reason: result.reason };
  }
  /** Change: the row asks again, its remembered answer standing until another is accepted (AC-ASK-05). */
  const askAgain = (one: RepositoryRow) => { onchange?.(); void saves.send(() => changeRepositoryLocation(config, one.addressPath!), "branch"); };
  /** Check again, under what the person did in a terminal. */
  let checking = $state(false);
  async function checkAgain() {
    if (checking) return;
    checking = true;
    await saves.send(() => checkStart(config), "branch");
    checking = false;
  }
  /** A base branch the person can still choose: not of an origin Kiln has never read, which has none to offer. */
  const choosable = (one: RepositoryRow) => open && !one.fixed && (!one.needs || !!one.baseBranches?.length);
  const files = (count: number | undefined) => `${count === undefined ? "an unknown number of" : count === 0 ? "no" : count} uncommitted ${count === 1 ? "file" : "files"}`;
</script>

{#snippet message(text: string | undefined)}{#if text}<span class="message" role="alert">{text}</span>{/if}{/snippet}

<section class="branch" aria-labelledby="{uid}-h" data-setting="branch" data-can-change={open}>
  <h3 id="{uid}-h">Branch</h3>
  {#if !open || choosing || underway && row.reason}
    <div class="on" data-work-on>
      <span class="name">Work on</span>
      {#if choosing}
        <Segments label="Work on" options={[{ value: "new", name: "A new branch" }, { value: "existing", name: "A branch that exists" }]} value={existing ? "existing" : "new"} disabled={!branchOpen} onpick={(from) => startFrom(from as "new" | "existing")} />
        {#if made}<span class="fixed" data-fixed>{made}</span>{/if}
      {:else}<span class="fixed" data-fixed>{row.reason}</span>{/if}
    </div>
  {/if}
  {#if !branchOpen}<span class="help" data-branch-does>{several ? "Kiln’s work lands on this branch in every repository, and is merged into each one’s base branch." : "Kiln’s work lands on this branch, and is merged into the base branch."}</span>{/if}
  {#if saves.reason("branch")}{@render message(saves.reason("branch"))}{/if}

  <div class="fields">
    <div class="field">
      <label for="{uid}-branch">Feature branch</label>
      {#if !branchOpen}<span class="value mono" class:changed={changed.includes("branch")} id="{uid}-branch">{settings.featureBranch}</span>
      {:else if existing}
        <!-- Every name, available or not; an unavailable name's reason is the field's message (run restart "The branch list"). -->
        {@const branches = planned!.branches}
        <select id="{uid}-branch" class="mono" class:changed={changed.includes("branch")} value={settings.featureBranch} onchange={(event) => void save({ featureBranch: event.currentTarget.value })}>
          {#if !branches.some(branch => branch.name === settings.featureBranch)}<option value={settings.featureBranch}>{settings.featureBranch}</option>{/if}
          {#each branches as branch (branch.name)}<option value={branch.name}>{branch.name}</option>{/each}
        </select>
      {:else}
        <input id="{uid}-branch" type="text" class="mono" value={drafts.featureBranch ?? settings.featureBranch} oninput={(event) => typed("featureBranch", event.currentTarget.value)} onblur={() => committed("featureBranch")} />
      {/if}
      {#if open && settings.branchNote}<span class="help branch-note">{settings.branchNote}</span>{/if}
      {@render message(settings.fieldErrors.featureBranch)}
      {#if branchOpen && !existing && settings.fieldErrors.featureBranch && settings.branchSuggestion}<button type="button" class="use-name" data-action="use-free-branch" onclick={() => { delete drafts.featureBranch; void save({ featureBranch: settings.branchSuggestion! }); }}>Use <span class="mono">{settings.branchSuggestion}</span></button>{/if}
    </div>
    {#if !several}
      <div class="field">
        <label for="{uid}-base">{baseLabel}</label>
        {#if open && prdRow?.fixed !== true}
          <select id="{uid}-base" class="mono" value={settings.baseBranch} onchange={(event) => void save({ baseBranch: event.currentTarget.value })}>
            {#if settings.baseBranch === ""}<option value=""></option>{/if}
            {#each prdBases as base (base)}<option value={base}>{base}</option>{/each}
          </select>
        {:else}<span class="value mono" id="{uid}-base">{settings.baseBranch}</span>{/if}
        {@render message(settings.fieldErrors.baseBranch)}
      </div>
    {/if}
  </div>
  {#if branchOpen}
    {#if existing}<span class="help">{written && written.holds === settings.featureBranch ? "The branch that holds this PRD’s documents and hasn’t merged. Every stage and phase lands on it. " : ""}{NEVER_REWRITES}</span>
    {:else if snapshot.requirements}<span class="help">Cut from <span class="mono">{settings.baseBranch}</span> as your clone has it when the run starts, and kept whatever the PRD’s folder is named. Every stage and phase lands on it.</span>
    {:else if several}<span class="help">Used in every repository.</span>
    {:else}<span class="help">{inParallel ? "The PRD has its own worktree and feature branch." : "One worktree and one branch for the whole PRD. Every phase works here in turn."} {setOnce("These three are")}</span>{/if}
  {/if}
  {#if offer}<CatchUpOffer {offer} nameRepositories={underway && several} where="start" button={snapshot.start?.button ?? "Start the build"} ticked={planned!.bringUpToDate} onchange={(bringUpToDate) => void save({ start: { from: "existing", bringUpToDate } })} />{/if}

  {#if several}
    <div class="repositories" data-repositories>
      <span class="label" id="{uid}-repos">{baseLabel}, in each repository</span>
      <ul aria-labelledby="{uid}-repos">
        {#each snapshot.repositories as one (one.name)}
          <li data-repository={one.name}>
            <div class="repository">
              <label for="{uid}-base-{one.name}" class="mono">{one.label}</label>
              <span class="work">{repositoryWork(snapshot, one)}</span>
              {#if one.question && !one.baseSet}<select id="{uid}-base-{one.name}" class="mono" aria-label="Base branch in {one.label}" disabled><option value="">—</option></select>
              {:else if choosable(one)}
                <select id="{uid}-base-{one.name}" class="mono" aria-label="Base branch in {one.label}" value={one.baseBranch} onchange={(event) => chooseBase(one, event.currentTarget.value)}>
                  {#if one.baseBranch === ""}<option value=""></option>{/if}
                  {#each basesOf(one) as base (base)}<option value={base}>{base}</option>{/each}
                </select>
              {:else}<span class="value mono" id="{uid}-base-{one.name}">{one.baseBranch}</span>{/if}
            </div>
            <!-- Which checkout Kiln uses (find repositories anywhere AC-SEE-04, AC-ASK-05). -->
            {#if one.addressPath}<span class="where"><span class="mono">{one.addressPath}</span>{#if one.checkoutFolder}{" · "}<span class="mono">{one.checkoutFolder}</span>{/if}{#if one.baseSet}{" · "}<span data-base-set>{BASE_SET[one.baseSet]}</span>{/if}{#if open && one.located === "answer" && !one.question}{" · "}You told Kiln where this is <button type="button" class="link" disabled={!underway && documents?.checksFailed} onclick={() => askAgain(one)}>Change</button>{/if}</span>{/if}
            {#if open && existing && startRepository(one.name)?.hasBranch === false}<span class="where">The branch isn’t here yet. Kiln cuts it from this base.</span>{/if}
            {@render message(one.fieldErrors.baseBranch)}
            {#each one.needs ?? [] as need (need.text)}{#if need.taken}<TakenBranch label={one.label} taken={need.taken} disabled={!open} {checking} onagain={checkAgain} />{:else}{@render message(need.detail)}{/if}{/each}
            {#if one.question}{#key one.question.kind + one.question.checkouts.length + (one.question.field ?? "")}<RepositoryQuestion question={one.question} disabled={!open} beside={prdRow?.label} {checking} onagain={checkAgain} onanswer={(place) => answer(one, place)} />{/key}{/if}
          </li>
        {/each}
      </ul>
    </div>
    <div class="field">
      <label for="{uid}-folder">Workspace folder, with a worktree of each repository</label>
      {#if open && !settings.fixed.workspaceFolder && !adoptedFolder}
        <input id="{uid}-folder" type="text" class="mono" class:changed={changed.includes("worktree")} value={drafts.workspaceFolder ?? withSlash(settings.workspaceFolder)} oninput={(event) => typed("workspaceFolder", event.currentTarget.value)} onblur={() => committed("workspaceFolder")} />
      {:else if adoptedFolder}<span class="value mono" class:changed={changed.includes("worktree")} id="{uid}-folder">{withSlash(adoptedFolder)}</span>
      {:else}<span class="value mono" class:changed={changed.includes("worktree")} id="{uid}-folder">{folder[0]}<wbr /><span class="end">{folder[1]}</span></span>{/if}
      {@render message(settings.fieldErrors.workspaceFolder)}
      {#if underway && existing && planned?.repositories.some(one => one.worktree)}
        {#each planned.repositories as one}
          {#if one.worktree}<span class="help">{repositoryLabel(snapshot, one.name)} at <span class="mono">{one.worktree.path}</span> with {files(one.worktree.uncommittedFiles)}</span>{/if}
        {/each}
      {:else if adoptedFolder}<span class="help">The branch’s worktrees are in this folder, so Kiln works here: {planned!.repositories.filter(one => one.worktree).map(one => `${repositoryLabel(snapshot, one.name)} with ${files(one.worktree!.uncommittedFiles)}`).join(", ")}. {setOnce("These are")}</span>
      {:else if made}<span class="help" data-folder-fixed>{made}</span>
      {:else if finished}<span class="help">{repositoriesLine(snapshot.repositories)}. Kiln keeps the folder and its worktrees until you remove them.</span>
      {:else if !open}<span class="help">{repositoriesLine(snapshot.repositories)}</span>
      {:else if !underway}<span class="help">Holds a worktree of each repository, all on the feature branch.{inParallel ? "" : " Every phase works here in turn."} {setOnce("These are")}</span>{/if}
    </div>
  {:else}
    <div class="field">
      <label for="{uid}-worktree">Worktree</label>
      {#if adopted}<span class="value mono" class:changed={changed.includes("worktree")} id="{uid}-worktree">{adopted.path}</span>
      {:else if open && !settings.fixed.worktreePath}
        <input id="{uid}-worktree" type="text" class="mono" class:changed={changed.includes("worktree")} value={drafts.worktreePath ?? settings.worktreePath} oninput={(event) => typed("worktreePath", event.currentTarget.value)} onblur={() => committed("worktreePath")} />
      {:else}<span class="value mono" id="{uid}-worktree">{settings.worktreePath}</span>{/if}
      {@render message(settings.fieldErrors.worktreePath)}
      {#if adopted}<span class="help">{adoptedWorktreeHelp(adopted.uncommittedFiles)}</span>
      {:else if made}<span class="help" data-folder-fixed>{made}</span>
      {:else if finished}<span class="help">Kiln keeps it until you remove it.</span>{/if}
    </div>
  {/if}

  {#if settings.startedFrom}<div class="field"><span class="label">Started from</span><span class="value" data-started-from>{settings.startedFrom}</span></div>{/if}
  {#if documents?.unfollowedLinks?.length}
    <!-- Neither passed nor failed: Kiln starts anyway and tells the agent (Kiln Linked Documents AC-LINK-04). -->
    <div class="field" data-linked-documents>
      <span class="label">Linked documents</span>
      <span class="help">{linkedDocumentsLine(documents.unfollowedLinks.length)}</span>
      <ul class="links">
        {#each documents.unfollowedLinks as link (`${link.from} ${link.target} ${link.reason}`)}
          <li><span class="mono target">{link.target}</span><span class="help">linked from <span class="mono">{link.from}</span> · {link.reason}</span></li>
        {/each}
      </ul>
    </div>
  {/if}
  {#if open && several && !underway}
    <span class="help sessions">Sessions follow each repository’s CLAUDE.md, but not its .claude/settings.json or hooks.</span>
  {/if}
</section>

<style>
  .branch { display: flex; flex-direction: column; gap: 10px; padding: 20px 0 12px; border-top: 1px solid var(--line); min-width: 0; }
  h3 { margin: 0; font-size: 16px; font-weight: 600; }
  .on { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 24px; min-height: 48px; }
  .name { font-size: 14.5px; font-weight: 500; }
  .fixed { font-size: 14px; color: var(--muted); }
  .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr)); gap: 12px; }
  .field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
  label, .label { font-size: 13px; color: #a39c8e; }
  input, select { height: 40px; min-width: 0; max-width: 100%; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--line-stronger); border-radius: 10px; background: var(--field); color: var(--text); font-size: 13px; }
  .field > input, .field > select { width: 100%; }
  .value { font-size: 13.5px; line-height: 1.6; color: var(--text); overflow-wrap: anywhere; }
  .value.mono { font-size: 13px; }
  .end { display: inline-block; max-width: 100%; overflow-wrap: anywhere; }
  .changed { border-color: var(--amber); color: var(--amber); }
  .help { font-size: 13px; line-height: 1.5; color: #a39c8e; overflow-wrap: anywhere; }
  .help .mono { font-size: 12.5px; }
  .message { font-size: 12.5px; line-height: 1.5; color: var(--amber); overflow-wrap: anywhere; }
  .use-name { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; min-height: 40px; max-width: 100%; box-sizing: border-box; padding: 6px 16px; border-radius: 999px; border: 1px solid var(--amber-border); background: rgba(230, 180, 80, 0.08); color: var(--text); font-size: 13px; font-weight: 600; overflow-wrap: anywhere; cursor: pointer; }
  .repositories { display: flex; flex-direction: column; gap: 4px; }
  ul { margin: 0; padding: 0; list-style: none; }
  .repositories li { display: flex; flex-direction: column; gap: 4px; padding: 8px 0 10px; border-top: 1px solid var(--line); }
  /* A select is as wide as its longest branch name, so its column is capped and the repository keeps its name. */
  .repository { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) fit-content(40%); align-items: center; gap: 6px 14px; }
  .repository label { font-size: 13.5px; color: var(--text); overflow-wrap: anywhere; }
  .work { font-size: 13px; line-height: 1.45; color: #a39c8e; }
  .where { font-size: 12px; line-height: 1.5; color: var(--dim); overflow-wrap: anywhere; }
  .where .mono { font-size: 12px; }
  .link { padding: 0; border: 0; background: none; color: var(--muted); font-size: 12px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:hover:not(:disabled) { color: var(--text); }
  .link:disabled { opacity: 0.4; cursor: default; }
  .links { display: flex; flex-direction: column; gap: 8px; }
  .links li { display: flex; flex-direction: column; gap: 2px; }
  .target { font-size: 12.5px; color: var(--text); overflow-wrap: anywhere; }
  @media (max-width: 640px) {
    .repository { grid-template-columns: minmax(0, 1fr) fit-content(50%); }
    .repository .work { grid-column: 1 / -1; order: 1; }
    input, select { font-size: 16px; }
  }
</style>
