// The four presses of a pause (Kiln Follow Your Run UI AC-PAUSE-01 to AC-PAUSE-03), shared by the menu,
// the bands over the cards and the session page. With `alone` they act on one phase and leave the rest.

import type { Receipt } from "../../../src/control/commands.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { cancelPauseRun, cancelTakeOver, keepGoing, pause, pauseRun, resumeAll, takeOver, type CommandAnswer, type PageConfig } from "./api.js";
import { messageOpen } from "./live-drafts.svelte.js";

export const MESSAGE_FIRST = "Wait for this message submission’s outcome before pausing.";

export class Pausing {
  pressing = $state(false);
  /** Why the last press was refused. */
  reason = $state<string | undefined>();

  constructor(private readonly config: PageConfig, private readonly snapshot: () => Snapshot, private readonly alone: () => boolean = () => false) {}

  private get ofRun(): boolean { return !this.alone() && this.snapshot().pause.words?.scope === "run"; }
  /** A message to the session a Pause now would stop hasn't settled yet. */
  get messageFirst(): boolean { return !this.ofRun && messageOpen(this.snapshot().liveControl); }

  private async press(send: () => Promise<CommandAnswer>): Promise<void> {
    if (this.pressing) return;
    this.pressing = true;
    const answer = await send();
    this.pressing = false;
    this.reason = answer.ok ? this.leftPaused(answer) : answer.reason;
  }
  /** The phases Resume them all left paused, each with its reason. */
  private leftPaused(answer: CommandAnswer): string | undefined {
    const refused = (answer as { receipt?: Receipt }).receipt?.resume_all?.refused ?? [];
    return refused.map(one => `Phase ${this.snapshot().inProgress?.find(entry => entry.key === one.phase)?.phaseId ?? one.phase}: ${one.reason}`).join(" ") || undefined;
  }
  now = () => this.press(() => this.ofRun ? pauseRun(this.config, this.snapshot().pause.runOffer?.targets ?? []) : takeOver(this.config, this.snapshot().liveControl!.target));
  after = () => this.press(() => pause(this.config));
  keepGoing = () => this.press(() => keepGoing(this.config));
  cancel = () => this.press(() => {
    const { pause: { run }, liveControl } = this.snapshot();
    return this.ofRun && run ? cancelPauseRun(this.config, run.instructionId, run.targets) : cancelTakeOver(this.config, liveControl!.target, liveControl!.takeover!.instructionId);
  });
  resumeAll = () => this.press(() => resumeAll(this.config, this.snapshot().pause.resumeAll!.pauseInstructionId));
}
