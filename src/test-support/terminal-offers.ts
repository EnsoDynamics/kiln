// What the page offers for the terminal at a real engine's stop, wait or review, read from the
// snapshot it publishes, with the file a new session's command tells it to read.

import { readFileSync } from "node:fs";
import type { Engine } from "../engine/engine.js";
import { buildSnapshot, type Snapshot } from "../engine/snapshot.js";
import type { TerminalAnswer } from "../engine/terminal-answer.js";

/**
 * The answer on the card of `key`, on the run's own stop (`run`) or on the waiting review (`review`).
 *
 *   terminalOffer(engine, "1")  // { kind: "starts_new", command: "cd ~/… && claude 'Phase 1 stopped … Read /…/1.md first and follow it.'", file: "/…/1.md", told: "# Phase 1 stopped…" }
 */
export function terminalOffer(engine: Engine, key: string, snapshot: Snapshot = buildSnapshot(engine)): (TerminalAnswer & { file?: string; told?: string }) | undefined {
  const answer = key === "review" ? snapshot.requirements?.review?.terminal
    : snapshot.runStops?.find(stop => stop.phaseId === key)?.terminal ?? snapshot.work?.find(card => card.key === key)?.terminal;
  const file = answer && "command" in answer ? /Read (\S.*?\.md) first and follow it\./.exec(answer.command)?.[1] : undefined;
  return answer && { ...answer, ...(file ? { file, told: readFileSync(file, "utf8") } : {}) };
}
