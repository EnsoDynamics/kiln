// The settings as one control shows them while its changes are being saved (Kiln Follow Your Run UI
// AC-DEFAULTS-01, AC-PARALLEL-01): what a person just picked, then what Kiln answered until the
// next snapshot carries it, then the snapshot. A refused change goes back to what holds, and says
// why under its row. The Settings tab and the button over the run's cards each hold one.

import type { SettingRowKey, SettingRowView } from "../../../src/engine/setting-rows.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { changeSettings, type CommandAnswer, type PageConfig, type SettingsPageChange, type SettingsRowsView } from "./api.js";

export class SettingsSaves {
  private answered = $state.raw<SettingsRowsView | undefined>(undefined);
  private picked = $state.raw<Partial<Record<SettingRowKey, { value: SettingRowView["value"] }>>>({});
  private underWay = $state(0);
  /** Why the last change to a row changed nothing. */
  refused = $state<{ key: SettingRowKey; reason: string } | undefined>(undefined);

  /** Made while a component is being set up: each snapshot takes the place of what was answered before it. */
  constructor(private readonly config: PageConfig, private readonly snapshot: () => Snapshot) {
    $effect.pre(() => { void this.snapshot().settingsRows; this.answered = undefined; });
  }

  get view(): SettingsRowsView { return this.answered ?? this.snapshot().settingsRows; }
  get busy(): boolean { return this.underWay > 0; }
  row(key: SettingRowKey): SettingRowView | undefined { return this.view.rows.find(row => row.key === key); }
  /** What the row shows: the pick being saved, or what holds. */
  value(key: SettingRowKey): SettingRowView["value"] { return this.picked[key] ? this.picked[key]!.value : this.row(key)?.value; }
  reason(key: SettingRowKey): string | undefined { return this.refused?.key === key ? this.refused.reason : undefined; }

  /** Saves one row's change at once; the row shows `value` meanwhile. */
  async save(key: SettingRowKey, value: SettingRowView["value"], change: SettingsPageChange): Promise<boolean> {
    const mine = { value };
    this.picked = { ...this.picked, [key]: mine };
    const answer = await this.send(() => changeSettings(this.config, change), key);
    // A later pick of the same row is still on its way, and shows until it is answered.
    if (this.picked[key] === mine) this.picked = { ...this.picked, [key]: undefined };
    return answer.ok;
  }

  /** Sends one request, taking the settings it answers with; a refusal is said under the row it is about, or by the caller for none. */
  async send(request: () => Promise<CommandAnswer>, key?: SettingRowKey): Promise<CommandAnswer> {
    this.refused = undefined;
    this.underWay += 1;
    try {
      const answer = await request();
      if (answer.settingsRows) this.answered = answer.settingsRows as SettingsRowsView;
      if (!answer.ok && key) this.refused = { key, reason: Object.values(answer.fieldErrors ?? {}).find(Boolean) ?? answer.reason };
      return answer;
    } finally { this.underWay -= 1; }
  }
}
