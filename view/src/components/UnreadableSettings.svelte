<script lang="ts">
  // Saved settings Kiln can't read, on the Settings tab and the start card (Kiln Follow Your Run UI
  // AC-DEFAULTS-01, "The Person's Defaults"): where the file is, why it can't be read, and Kiln's own
  // values in its place on a press. A file a newer Kiln wrote is never replaced.
  import type { SettingsTabView } from "../../../src/engine/settings-tab.js";
  import { settingsDefaults } from "../lib/api.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";

  let { unreadable }: { unreadable: NonNullable<SettingsTabView["unreadable"]> } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  let busy = $state(false);
  let refused = $state<string | undefined>(undefined);

  async function replace() {
    busy = true; refused = undefined;
    try { const answer = await settingsDefaults(config, { action: "replace_unreadable" }); if (!answer.ok) refused = answer.reason; }
    finally { busy = false; }
  }
</script>

<div class="unreadable" role="alert" data-unreadable-settings>
  <p>{unreadable.reason}{#if !unreadable.reason.includes(unreadable.path)}{" "}<span class="mono">{unreadable.path}</span>{/if}</p>
  {#if unreadable.holdsStart}<p>Until it can be read, this PRD shows Kiln’s own settings and can’t start on them.</p>{/if}
  {#if unreadable.canReplace}<button type="button" class="button small" disabled={busy || lock.on} onclick={replace}>Replace it with Kiln’s settings</button>{/if}
  {#if refused}<p>{refused}</p>{/if}
</div>

<style>
  .unreadable { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 14px 16px; border: 1px solid var(--amber-border); border-radius: 12px; font-size: 13.5px; line-height: 1.55; color: var(--amber); overflow-wrap: anywhere; }
  p { margin: 0; }
  .mono { font-size: 12.5px; }
  .button { min-height: 40px; white-space: normal; }
</style>
