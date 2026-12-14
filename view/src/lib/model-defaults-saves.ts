// Model defaults' saves, one at a time in the order they are made (Kiln Accounts and Usage,
// "Model Defaults", A refused save and Browser Back and Forward). A change made while a save is in
// flight is sent once that save has answered, and a change waiting behind a refused one is still
// sent. The queue belongs to the page, not to the screen: saves waiting when the person leaves
// Model defaults by the browser's Back or Forward are still sent.

/** Runs work one at a time, in the order it was queued; each runs whatever the one before answered. */
export class SaveQueue {
  private last: Promise<unknown> = Promise.resolve();

  /**
   * Queues one save and answers with what it answered.
   *
   *   const answer = await modelDefaultsSaves.queue(() => saveModelDefaults(config, "every_prd", { fallback: { use: "never" } }));
   */
  queue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.last.then(work, work);
    this.last = run.catch(() => undefined);
    return run;
  }
}

/** One page is one PRD's view, so it has one queue of Model defaults saves. */
export const modelDefaultsSaves = new SaveQueue();
