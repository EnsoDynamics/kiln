// Which early merges a stopped piece of work asks the person to allow (Kiln Follow Your Run UI
// AC-KEEP-01; Kiln Development Deployments AC-PERMIT-05): the repositories its card offers, and no
// others. Work asks in one of three ways: its phase document has an `**Early merge:**` line, it
// recorded a merge no permission covers, or its session stopped and named the branch, as its prompt
// tells it to. Pure: no clock, no files.

import { mergeTargetKey, ownerKey, deliveryOwner, permitsTarget, type DeliveryOwner } from "../state/development-delivery.js";
import type { PrdRecord, RepositoryEntry } from "../state/records.js";

/** What a session that needs a permission says: that something is to be merged or deployed, and that a person has to allow it. */
const ASKS = /\b(merg|deploy)/i;
const FOR_LEAVE = /\b(approv|authori[sz]|permission|permit|allow)/i;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whether the words have the name standing alone: `develop`, not `development`. */
const names = (words: string, name: string): boolean => new RegExp(`(?<![\\w-])${escaped(name)}(?![\\w-])`, "i").test(words);

const goesBy = (entry: RepositoryEntry): string[] => [entry.name, entry.shortName, entry.github, entry.github.split("/").at(-1)].filter(name => !!name) as string[];

/**
 * The names of the repositories a stop asks to merge into early, in the run's order; none when it
 * doesn't ask. One allowed since the stop stays, so its card says it is authorized.
 *
 *   earlyMergeRequest(record, { owner: { kind: "phase", phaseId: "3" }, phaseId: "3", at: stop.at, said: "I need approval to merge acme/web into develop." })
 *   // ["web"]
 */
export function earlyMergeRequest(record: PrdRecord, stop: { owner: DeliveryOwner; /** The plan's phase, when the work is one. */ phaseId?: string; at: string; /** The session's question or its last message. */ said?: string }): string[] {
  const grants = record.developmentAuthorization?.grants ?? [];
  const target = (entry: RepositoryEntry) => ({ repository: `github.com/${entry.github}`.toLowerCase(), baseBranch: entry.baseBranch });
  const asked = new Set<string>();
  const entries = record.repositories.filter(entry => entry.setupCompletedAt !== undefined);

  const phase = record.plan?.find(one => one.id === stop.phaseId);
  if (phase?.earlyMerge !== undefined) {
    const its = phase.repositories.length ? entries.filter(entry => phase.repositories.some(name => goesBy(entry).some(one => one.toLowerCase() === name.toLowerCase()))) : entries.filter(entry => entry.kind === "prd");
    const branch = phase.earlyMerge.split(",", 1)[0]!.trim();
    const into = its.filter(entry => entry.baseBranch === branch);
    for (const entry of into) asked.add(entry.name);
  }
  for (const checkpoint of record.developmentDelivery?.checkpoints ?? []) {
    if (checkpoint.merge || ownerKey(deliveryOwner(checkpoint)) !== ownerKey(stop.owner) || grants.some(grant => permitsTarget(grant.target, checkpoint.target) && grant.confirmedAt < stop.at)) continue;
    for (const entry of entries) if (mergeTargetKey(target(entry)) === mergeTargetKey(checkpoint.target)) asked.add(entry.name);
  }
  const { said } = stop;
  if (said && ASKS.test(said) && FOR_LEAVE.test(said)) {
    for (const entry of entries) if (names(said, entry.baseBranch) && (entries.length === 1 || goesBy(entry).some(name => names(said, name)))) asked.add(entry.name);
  }
  // Allowed before the stop, for the whole branch: it isn't what the work lacks.
  return entries.filter(entry => asked.has(entry.name) && !grants.some(grant => grant.target.environment === undefined && mergeTargetKey(grant.target) === mergeTargetKey(target(entry)) && grant.confirmedAt < stop.at)).map(entry => entry.name);
}
