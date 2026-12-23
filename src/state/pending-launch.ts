// What a series of launches sends, saved beside its first session until the agent has it (Kiln Run
// It Again technical design, "Data Models", Pending launch): a Kiln started again can make the next
// launch exactly as this one would. It holds the prompt, so it is never shown, listed or logged.

import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { sessionDirectory, sessionStorageKey, type AgentId, type SessionRecord, type SessionRun } from "./records.js";
import { writeDurableMetadata } from "../control/durable-file.js";
import { readJson } from "./state-files.js";

export interface PendingLaunch {
  version: 1;
  executionId: string;
  seriesId: string;
  phaseKey: string;
  cause: SessionRun["cause"];
  note?: string;
  /** The prompt with everything Kiln adds to it, before the wrapping each agent's own launch gives it. */
  prompt: string;
  promptSha256: string;
  /** What the instruction that launched it was about. */
  target: string;
  agentId: AgentId;
  model: string;
  effort?: string;
  launchSpec?: string;
}

const pathOf = (stateDirectory: string, session: SessionRecord): string => join(sessionDirectory(stateDirectory, sessionStorageKey(session), session.sessionId), "pending-launch.json");

/** Saves what the series sends beside its first session; the answer removes it. */
export function writePendingLaunch(stateDirectory: string, session: SessionRecord, launch: Omit<PendingLaunch, "version" | "promptSha256" | "agentId" | "model" | "effort" | "launchSpec">): () => void {
  const path = pathOf(stateDirectory, session);
  const pending: PendingLaunch = {
    version: 1, ...launch, promptSha256: createHash("sha256").update(launch.prompt).digest("hex"), agentId: session.agentId ?? "claude_code", model: session.model,
    ...(session.effort === undefined ? {} : { effort: session.effort }), ...(session.cursor ? { launchSpec: session.cursor.launchSpec } : {}),
  };
  writeDurableMetadata(path, pending);
  return () => removePendingLaunch(stateDirectory, session);
}

export function removePendingLaunch(stateDirectory: string, session: SessionRecord): void { rmSync(pathOf(stateDirectory, session), { force: true }); }

/** What a series was to send, or undefined when there is no copy or its text is no longer what was saved. */
export function readPendingLaunch(stateDirectory: string, session: SessionRecord): PendingLaunch | undefined {
  const pending = readJson<PendingLaunch>(pathOf(stateDirectory, session));
  return pending?.version === 1 && pending.promptSha256 === createHash("sha256").update(String(pending.prompt)).digest("hex") ? pending : undefined;
}
