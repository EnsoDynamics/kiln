<script lang="ts">
  // One row of the Settings tab (Kiln Follow Your Run UI AC-SETTINGS-01): its name and the line
  // saying what it does, its control, and, once it can't be changed, why, in the same place.
  import type { Snippet } from "svelte";
  import { SETTING_ROW_NAMES, type SettingRowView } from "../../../src/engine/setting-rows.js";
  import Icon from "./Icon.svelte";

  let { row, help, problem, keeps = false, beside = false, about, children }: {
    row: SettingRowView; help: string;
    /** Why the last change here wasn't saved. */ problem?: string | undefined;
    /** The control stays in view, showing what was chosen, once the row can't be changed. */ keeps?: boolean;
    /** The control keeps to the name's line at every width. */ beside?: boolean;
    /** What stands beside the name. */ about?: Snippet; children?: Snippet;
  } = $props();
</script>

<div class="row" class:beside data-setting={row.key} data-can-change={row.canChange}>
  <span class="what"><span class="name">{SETTING_ROW_NAMES[row.key]}{@render about?.()}</span><span class="help">{help}</span></span>
  {#if children && (row.canChange || keeps) || row.reason}
    <span class="control">
      {#if row.canChange || keeps}{@render children?.()}{/if}
      {#if !row.canChange && row.reason}
        <span class="fixed" data-fixed>{#if row.mark}<span class={row.mark}><Icon name={row.mark === "done" ? "check" : "person"} size={row.mark === "done" ? 14 : 15} /></span>{/if}{row.reason}</span>
      {/if}
    </span>
  {/if}
</div>
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}

<style>
  .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 24px; min-height: 52px; padding: 6px 0; }
  .beside { flex-wrap: nowrap; }
  .what { display: flex; flex: 1 1 260px; flex-direction: column; gap: 2px; min-width: 0; }
  .name { display: inline-flex; align-items: center; gap: 4px; font-size: 14.5px; font-weight: 500; line-height: 1.45; color: var(--text); }
  .help { font-size: 13px; line-height: 1.45; color: #a39c8e; overflow-wrap: anywhere; }
  .control { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; max-width: 100%; }
  .beside .control { flex: 0 1 auto; justify-content: flex-end; max-width: 55%; text-align: right; }
  .fixed { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; line-height: 1.4; color: var(--muted); }
  .done { display: inline-flex; color: var(--green); }
  .person { display: inline-flex; }
  .problem { margin: 0 0 8px; font-size: 12.5px; line-height: 1.5; color: var(--amber); overflow-wrap: anywhere; }
</style>
