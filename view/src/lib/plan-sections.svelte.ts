// Which sections of the plan are open while the page is: each opens and closes by itself as the
// run moves (its `open` in the snapshot) until the person presses it, and then stays as they left it,
// also when the start, run and session pages take turns (Kiln Follow Your Run UI, "The Plan").

import type { PlanSection, SectionKey } from "../../../src/engine/run-view.js";

export class PlanSections {
  private chosen = $state<Partial<Record<SectionKey, boolean>>>({});

  isOpen(section: PlanSection): boolean {
    return this.chosen[section.key] ?? section.open;
  }

  toggle(section: PlanSection): void {
    this.chosen[section.key] = !this.isOpen(section);
  }

  /** Pressing a part of the bar opens its section, whatever it was. */
  open(key: SectionKey): void {
    this.chosen[key] = true;
  }
}
