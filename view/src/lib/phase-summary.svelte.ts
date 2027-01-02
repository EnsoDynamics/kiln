// One phase's Summary, closed until it is pressed (Kiln Follow Your Run UI AC-PLAN-05). Its document is
// read each time it is opened, so it says what the document says now.

import type { PhaseDocumentView } from "../../../src/engine/engine.js";
import { phaseDocument, type PageConfig } from "./api.js";

export class PhaseSummary {
  open = $state(false);
  document = $state<PhaseDocumentView | undefined>();
  /** Why the document can't be shown. */
  problem = $state<string | undefined>();
  private asked = 0;

  constructor(private config: PageConfig, private phase: () => string) {}

  async toggle(): Promise<void> {
    this.open = !this.open;
    const asked = ++this.asked;
    if (!this.open) return;
    this.document = this.problem = undefined;
    const answer = await phaseDocument(this.config, this.phase());
    // Closed, or opened again, while Kiln was reading.
    if (asked !== this.asked) return;
    if (answer.ok) this.document = answer.document; else this.problem = answer.reason;
  }
}

/** The phase document open over the page, if any. */
export class DocumentPanel {
  document = $state<PhaseDocumentView | undefined>();
  show(document: PhaseDocumentView): void { this.document = document; }
  close(): void { this.document = undefined; }
}
