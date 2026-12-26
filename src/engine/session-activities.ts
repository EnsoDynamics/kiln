// What each session's agent said last and is doing, as the engine shows it (Kiln Follow Your Run UI
// technical design, "What the Agent Said and Is Doing").

import { statSync } from "node:fs";
import { AgentActivity, type AgentActivityFacts } from "../session/agent-activity.js";
import type { OutputLine } from "../session/session-output.js";
import { readJsonLines } from "../state/state-files.js";

/** The least time between two publications of one session's facts. */
export const ACTIVITY_PUBLISH_MS = 1_000;

interface Live { activity: AgentActivity; published: AgentActivityFacts; publishedAt: number; timer?: NodeJS.Timeout }

/**
 * The facts of the sessions running now, published at most once a second for each.
 *
 *   const live = new LiveActivities(() => engine.changed());
 *   live.note("session-id", reader.activity);  // after each output line
 *   live.of("session-id")                      // the facts as last published
 */
export class LiveActivities {
  private readonly sessions = new Map<string, Live>();
  constructor(private readonly publish: () => void) {}

  note(sessionId: string, activity: AgentActivity): void {
    const live = this.sessions.get(sessionId);
    if (!live || live.activity !== activity) {
      clearTimeout(live?.timer);
      this.sessions.set(sessionId, { activity, published: activity.facts, publishedAt: performance.now() });
      this.publish();
      return;
    }
    if (live.timer) return;
    live.timer = setTimeout(() => {
      delete live.timer;
      live.published = live.activity.facts;
      live.publishedAt = performance.now();
      this.publish();
    }, Math.max(0, live.publishedAt + ACTIVITY_PUBLISH_MS - performance.now()));
    live.timer.unref();
  }

  of(sessionId: string): AgentActivityFacts | undefined {
    return this.sessions.get(sessionId)?.published;
  }

  /** The session's process ended: what it said is read from its saved output from here on. */
  end(sessionId: string): void {
    clearTimeout(this.sessions.get(sessionId)?.timer);
    this.sessions.delete(sessionId);
  }
}

/** The facts of sessions that aren't running, from their saved output, read again only when the file changes. */
export class SavedActivities {
  private readonly read = new Map<string, { size: number; modified: number; facts: AgentActivityFacts }>();

  of(outputFile: string): AgentActivityFacts {
    const file = statSync(outputFile, { throwIfNoEntry: false });
    if (!file) return { lastActions: [] };
    const known = this.read.get(outputFile);
    if (known?.size === file.size && known.modified === file.mtimeMs) return known.facts;
    const { facts } = new AgentActivity(readJsonLines<OutputLine>(outputFile));
    this.read.set(outputFile, { size: file.size, modified: file.mtimeMs, facts });
    return facts;
  }
}
