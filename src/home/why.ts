// Why a home line is where it is (Kiln Home Why Is This Here AC-WHY-04, AC-WHY-05) and the prompt that hands the
// question to an agent (AC-ASK-05, AC-ASK-06). The scan knows the facts a line's place rests on, so it builds the
// reason as it places the line; the page adds the time since the documents changed and the prompt. Nothing here
// reads Git or the network, and nothing here changes anything (AC-ASK-07).

import type { BranchMark, HomeItem } from "./scan.js";
import type { NextStep } from "./next-step.js";
import type { Group } from "./place.js";

/**
 * A line's reason (AC-WHY-04, AC-WHY-05), on lines under Idle, Ready to start and Not ready yet only (AC-WHY-01).
 * `because` is the one sentence, `facts` what Kiln read for this line, `move` what would show it elsewhere.
 * `changed` is when its documents last changed, given among the facts in the reader's time; `sharedBranch` the
 * repository's shared branch, which the prompt names, absent when Kiln can't tell it.
 */
export interface LineWhy { because: string; facts: string[]; move: string; changed?: string; sharedBranch?: string }

/** The groups whose lines Kiln placed from its own reading of the repository (AC-WHY-01). */
export const WHY_GROUPS = ["idle", "ready", "notReady"] as const satisfies readonly Group[];
export const hasWhy = (group: Group): boolean => (WHY_GROUPS as readonly Group[]).includes(group);

const KIND = { brief: { a: "A brief", the: "brief" }, intake: { a: "An intake record", the: "intake record" } } as const;

/**
 * Source material nothing was written from, under Ready to start (AC-WHY-04 and AC-WHY-05, the brief or intake record rows).
 *
 *   readySourceWhy({ kind: "brief", where: "source-material/kiln-optional-steps/", folder: "kiln-optional-steps", shared: "develop" }).because
 *   // "Kiln found a brief, and no PRD written from it."
 */
export function readySourceWhy(input: { kind: "brief" | "intake"; where: string; folder: string; shared: string }): LineWhy {
  const kind = KIND[input.kind];
  return {
    because: `Kiln found ${kind.a.toLowerCase()}, and no PRD written from it.`,
    facts: [
      `${kind.a} is in ${input.where} on ${input.shared}.`,
      `No PRD, change or initiative folder is named ${input.folder}, on any branch.`,
      `No Kiln run started from this ${kind.the}.`,
    ],
    move: `Kiln stops showing it here once a PRD, change or initiative folder named ${input.folder} is on any branch, or a Kiln run starts from it.`,
    sharedBranch: input.shared,
  };
}

/**
 * A planned PRD from an initiative, under Ready to start (AC-WHY-04 and AC-WHY-05, the planned PRD rows).
 *
 *   readyPlannedWhy({ list: "docs/initiatives/shop/shop-initiative-prds.md", row: "Redemption", directory: "redemption", shared: "develop" }).facts[0]
 *   // "docs/initiatives/shop/shop-initiative-prds.md on develop lists Redemption with the status planned."
 */
export function readyPlannedWhy(input: { list: string; row: string; directory: string; shared: string; fromLine: boolean }): LineWhy {
  // A row whose contracts entry names no PRD directory is matched to no folder: only its status or a run moves it (AC-WHY-04, AC-WHY-05).
  return {
    because: "Its initiative lists it as planned, and it hasn't been written.",
    facts: [
      `${input.list} on ${input.shared} lists ${input.row} with the status planned.`,
      input.fromLine ? `No PRD or change folder is named ${input.directory}, on any branch.` : `Its entry in the initiative names no PRD directory, so Kiln looks for no PRD folder written from it.`,
      "No Kiln run started from it.",
    ],
    move: input.fromLine ? `Kiln stops showing it here once its row in ${input.list} is no longer marked planned, a PRD or change folder named ${input.directory} is on any branch, or a Kiln run starts from it.`
      : `Kiln stops showing it here once its row in ${input.list} is no longer marked planned, or a Kiln run starts from it.`,
    sharedBranch: input.shared,
  };
}

/**
 * Material one step from ready, under Not ready yet (AC-WHY-04 and AC-WHY-05, the Not ready yet rows). Its next step's
 * sentence says what holds it and what moves it; `because` is all of that sentence but the last, the step itself. `held`
 * are the facts that hold it back, and `once` what would move it up, in this line's own names; `move` replaces the whole
 * sentence where the line goes somewhere other than Ready to start.
 *
 *   notReadyWhy({ where: "source-material/x/", sentence: "Brief not yet committed on develop. Commit it there and it moves up.", held: ["It isn't committed on develop."], once: "the brief is committed on develop", shared: "develop" }).because
 *   // "Brief not yet committed on develop."
 */
export function notReadyWhy(input: { where: string; sentence: string; held: string[]; shared?: string } & ({ once: string } | { move: string })): LineWhy {
  return {
    because: holdingPart(input.sentence),
    facts: [`It's in ${input.where}.`, ...input.held],
    move: "move" in input ? input.move : `Kiln shows it under Ready to start once ${input.once}.`,
    ...(input.shared ? { sharedBranch: input.shared } : {}),
  };
}

/** A next-step sentence without its last sentence, the step that moves the line up: what holds it. */
export function holdingPart(sentence: string): string {
  const cut = sentence.trimEnd().replace(/\.$/, "").lastIndexOf(". ");
  return cut < 0 ? sentence : sentence.slice(0, cut + 1);
}

/** What the scan read for a PRD line under Idle, or a run from source material whose PRD isn't written yet. */
export interface IdleFacts {
  where: string;
  branch?: { name: string; marks: BranchMark[] };
  /** The shared branch, or the branch a started run merges into where Kiln can't tell it. */
  shared?: string;
  /** Kiln can't tell the shared branch: `shared`, when given, is the run's base, which the prompt doesn't call the shared branch. */
  noShared?: true;
  /** False for a run from source material whose PRD isn't written yet. */
  prdWritten: boolean;
  /** The plan's leaves, by id, with their Closed lines; empty when the PRD has no phase documents. */
  leaves: readonly { id: string; closed: boolean }[];
  cancelled: number;
  builtWhole: boolean;
  nextStep?: NextStep;
  state?: HomeItem["state"];
  /** A refinement or feedback round is part-way through in its documents. */
  roundPartWay: boolean;
  /** Where a run from source material started. */
  startedFrom?: string;
  lastChanged?: string;
}

/**
 * A line under Idle (AC-WHY-04 and AC-WHY-05, the Idle rows): what the track shows done and what is next, or the state
 * its run is in; where its documents are, whether their branch is merged, what is marked built, its run, its next step and
 * when its documents last changed; and what would show it under Finished.
 */
export function idleWhy(input: IdleFacts): LineWhy {
  const shared = input.shared;
  const branch = input.branch;
  const notMerged = !!branch?.marks.includes("not_merged");
  const onShared = !!branch && branch.name === shared;
  const open = input.leaves.filter(leaf => !leaf.closed).map(leaf => leaf.id);
  const closed = input.leaves.filter(leaf => leaf.closed).map(leaf => leaf.id);
  const phased = input.leaves.length > 0 || input.cancelled > 0;
  const runState = input.state && input.state.kind !== "not_running" ? input.state : undefined;

  const facts: string[] = [];
  const originOnly = !!branch?.marks.includes("origin_only");
  if (input.startedFrom) facts.push(`A Kiln run started from ${input.startedFrom}${branch ? ` on ${branch.name}` : ""}.`);
  // Only origin's copy of the shared branch holds it: the local branch is behind, not missing.
  else if (onShared && originOnly) facts.push(`Its documents are in ${input.where} on origin's ${branch.name}, and your local ${branch.name} doesn't have them yet.`);
  else facts.push(`Its documents are in ${input.where}${branch ? ` on ${branch.name}` : ""}${originOnly ? ", which is only on origin, not on this machine" : ""}.`);
  if (input.noShared) facts.push(shared ? `Kiln can't tell the repository's shared branch; its run merges into ${shared}.` : "Kiln can't tell the shared branch, so it can't tell whether this is merged.");
  if (branch && shared && !onShared) facts.push(notMerged ? `${branch.name} isn't merged into ${shared}.` : `${branch.name} has no documents of it that ${shared} lacks.`);
  if (!shared && !input.noShared) facts.push("Kiln can't tell the shared branch, so it can't tell whether this is merged.");
  if (!input.prdWritten) facts.push("Its PRD isn't written yet.");
  else if (input.builtWhole) facts.push("The PRD has a Closed line and no phase documents: it was built whole.");
  else if (!phased) facts.push("The PRD has no Closed line and no phase documents, so Kiln counts nothing as built.");
  else facts.push(...builtFacts(closed, open, input.cancelled));
  facts.push(runState ? `Its Kiln run: ${runState.words}.` : "No Kiln run is working on it.");
  if (input.roundPartWay) facts.push("A refinement or feedback round is part-way through in its documents.");
  const next = nextFact(input.nextStep);
  if (next) facts.push(next);

  const because = runState ? `Its Kiln run ${runClause(runState)}.` : `${doneWords(input, closed.length, phased)}, and ${nextClause(input.nextStep)}.`;
  return { because, facts, move: idleMove(input, open, phased, onShared, notMerged), ...(input.lastChanged ? { changed: input.lastChanged } : {}), ...(shared && !input.noShared ? { sharedBranch: shared } : {}) };
}

function builtFacts(closed: string[], open: string[], cancelled: number): string[] {
  const facts: string[] = [];
  const total = closed.length + open.length;
  if (!total) facts.push("Every phase is cancelled, so none is left to build.");
  else if (!open.length) facts.push(total === 1 ? `Phase ${closed[0]} has a Closed line.` : `Phases ${idList(closed)} each have a Closed line.`);
  else if (!closed.length) facts.push(total === 1 ? `Phase ${open[0]} has no Closed line.` : `None of its ${total} phases has a Closed line.`);
  else {
    facts.push(closed.length === 1 ? `Phase ${closed[0]} has a Closed line.` : `Phases ${idList(closed)} each have a Closed line.`);
    facts.push(open.length === 1 ? `Phase ${open[0]} doesn't.` : `Phases ${idList(open)} don't.`);
  }
  if (cancelled) facts.push(`${cancelled} ${cancelled === 1 ? "phase is" : "phases are"} cancelled.`);
  return facts;
}

/**
 * Phase ids as a reader says them: a run of whole numbers as a range, others listed.
 *
 *   idList(["1", "2", "3", "4"])  // "1 to 4"
 *   idList(["2a", "2b", "3"])     // "2a, 2b and 3"
 */
export function idList(ids: readonly string[]): string {
  const numbers = ids.map(Number);
  if (ids.length > 2 && ids.every(id => /^\d+$/.test(id)) && numbers.every((n, i) => i === 0 || n === numbers[i - 1]! + 1)) return `${ids[0]} to ${ids[ids.length - 1]}`;
  if (ids.length > 8) return `${ids.slice(0, 7).join(", ")} and ${ids.length - 7} more`;
  return ids.length > 1 ? `${ids.slice(0, -1).join(", ")} and ${ids[ids.length - 1]}` : ids[0] ?? "";
}

function doneWords(input: IdleFacts, closed: number, phased: boolean): string {
  if (!input.prdWritten) return "Its PRD isn't written yet";
  if (input.builtWhole) return "It is built whole";
  if (!phased || !input.leaves.length) return phased ? "Every phase is cancelled" : "Nothing is marked built yet";
  if (closed === input.leaves.length) return "Every phase is marked built";
  return closed ? `${closed} of ${input.leaves.length} phases are marked built` : "No phase is marked built yet";
}

function nextClause(next: NextStep | undefined): string {
  if (!next || next.state === "checking") return "Kiln is still checking its next step";
  if (next.state === "unknown") return "Kiln can't tell its next step";
  return `its next step is “${next.title.replace(/\.$/, "")}”`;
}

function nextFact(next: NextStep | undefined): string | undefined {
  if (!next) return undefined;
  if (next.state === "checking") return "Kiln is still checking its next step.";
  if (next.state === "unknown") return `Kiln can't tell its next step: ${next.detail}`;
  return `Its next step is “${next.title.replace(/\.$/, "")}”${next.skill ? `, with ${next.skill}` : ""}.`;
}

/** Keep an open reason panel in step with a check that a failed refresh could not settle. */
export function withUnknownNextStep(why: LineWhy, before: NextStep, after: NextStep): LineWhy {
  const previous = nextFact(before);
  const settled = nextFact(after);
  return { ...why, because: why.because.replace(nextClause(before), nextClause(after)),
    facts: why.facts.map(fact => fact === previous && settled ? settled : fact) };
}

function runClause(state: NonNullable<HomeItem["state"]>): string {
  if (state.kind === "unreadable") return "is running, but Kiln can't read its state";
  if (state.kind === "unconfirmed") return "is open, and Kiln is checking whether its session is still running";
  if (state.kind === "not_started") return "is open, and Start hasn't been pressed";
  if (state.kind === "held") return "finished its step, and ends when the home screen exits";
  return `is ${state.words.charAt(0).toLowerCase()}${state.words.slice(1)}`;
}

function idleMove(input: IdleFacts, open: string[], phased: boolean, onShared: boolean, notMerged: boolean): string {
  if (input.state?.kind === "unreadable") return "Kiln places it once it can read its run's state.";
  if (input.state?.kind === "unconfirmed") return "Kiln places it once it knows whether the session is still running.";
  const closure = !input.prdWritten ? "its PRD is written and built (a Closed line on the PRD or on each of its phases)"
    : input.builtWhole || phased && !open.length ? undefined
    : !phased ? "its PRD, or each of its phases, has a Closed line"
    : open.length === 1 ? `phase ${open[0]} has a Closed line`
    : open.length <= 3 ? `phases ${idList(open)} each have a Closed line`
    : `each of the ${open.length} phases not yet marked built has a Closed line`;
  const branch = input.branch?.name;
  const merge = !input.shared ? "its branch is merged into the shared branch, once Kiln can tell it"
    : branch && (!onShared || notMerged) ? `${branch} is merged into ${input.shared}` : undefined;
  const round = input.roundPartWay ? "the round part-way through in its documents is finished" : undefined;
  const needs = [closure, merge, round].filter((one): one is string => !!one);
  if (!needs.length) return `Kiln shows it under Finished once ${input.shared}'s copy of ${input.where} has every phase, or the PRD, closed.`;
  return `Kiln shows it under Finished once ${needs.length > 1 ? `${needs.slice(0, -1).join(", ")} and ${needs[needs.length - 1]}` : needs[0]}.`;
}

/**
 * How long ago, as a sentence says it.
 *
 *   changedWords("2026-11-13T12:00:00Z", new Date("2026-12-11T12:00:00Z"))  // "4 weeks ago"
 */
export function changedWords(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  const unit = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"} ago`;
  if (minutes < 1) return "just now";
  if (minutes < 60) return unit(minutes, "minute");
  if (minutes < 48 * 60) return unit(Math.floor(minutes / 60), "hour");
  if (minutes < 14 * 24 * 60) return unit(Math.floor(minutes / (24 * 60)), "day");
  return unit(Math.floor(minutes / (7 * 24 * 60)), "week");
}

/** The facts the panel lists (AC-WHY-04): the scan's, then when the documents last changed, in the reader's time. */
export function whyFacts(why: LineWhy, changedWords?: string): string[] {
  return [...why.facts, ...(why.changed && changedWords ? [`Its documents last changed ${changedWords}.`] : [])];
}

/** The line's next step as the line shows it, for the prompt (AC-ASK-05). */
export function nextStepWords(next: NextStep | undefined): string {
  if (!next) return "none shown";
  if (next.state === "checking") return "Kiln is still checking it";
  if (next.state === "unknown") return `Kiln can't tell: ${next.detail}`;
  return next.skill ? `${next.skill} (${next.title.replace(/\.$/, "")})` : next.title;
}

const MARK_NOTES: Record<BranchMark, string> = { not_merged: "", origin_only: "only on origin", not_committed: "not committed" };

/** The line's branch with whether it is merged into the shared branch, for the prompt (AC-ASK-05). */
function branchWords(branch: HomeItem["branch"], shared: string | undefined): string {
  if (!branch) return "none Kiln can name";
  const notes = [
    ...(branch.marks.includes("not_merged") ? [`not merged into ${shared ?? "the shared branch"}`] : branch.name === shared ? ["the shared branch"] : shared && !branch.marks.includes("not_committed") ? [`nothing on it that ${shared} lacks`] : []),
    ...branch.marks.filter(mark => mark !== "not_merged").map(mark => mark === "origin_only" && branch.name === shared ? "only origin's copy has it; the local one is behind" : MARK_NOTES[mark]),
  ];
  return `${branch.name}${notes.length ? ` (${notes.join(", ")})` : ""}`;
}

/**
 * The prompt a person pastes into a new agent session (AC-ASK-05, AC-ASK-06): what Kiln shows and why, and a request
 * to check, reading only, before anything changes. It stands on its own: it names nothing outside the repository.
 * `group` is the group's heading, `facts` the panel's facts (whyFacts), `version` the Kiln that placed the line.
 */
export function whyPrompt(input: { item: Pick<HomeItem, "title" | "repository" | "checkout" | "where" | "branch" | "nextStep">; why: LineWhy; group: string; facts: string[]; version: string }): string {
  const { item, why, group } = input;
  const shared = why.sharedBranch;
  return [
    `Kiln's home screen shows this line under ${group}, and I think the work may already be done or further along. Find out where it really stands. Change nothing until I say so.`,
    "",
    `Line: ${item.title}`,
    `Placed by: Kiln ${input.version}`,
    `Repository: ${item.repository}, at ${item.checkout} (${shared ? `shared branch ${shared}` : "Kiln can't tell its shared branch"})`,
    `Kiln shows it under: ${group}`,
    `Kiln's next step for it: ${nextStepWords(item.nextStep)}`,
    `Documents: ${item.where}`,
    `Branch: ${branchWords(item.branch, shared)}`,
    "",
    `Why Kiln shows it there: ${why.because}`,
    ...input.facts.map(fact => `- ${fact}`),
    `What would move it: ${why.move}`,
    "",
    "What I need:",
    `1. Read only, first. Check the documents, the git history and every branch, local and on origin, to see whether this work was already written, built or merged, under this name or another.`,
    "2. Tell me in a few lines where it really stands and whether Kiln has it right.",
    "3. If Kiln has it wrong, say what in the repository would make Kiln show it correctly, following the Enso Method's own conventions. Change, commit, merge or delete nothing until I say so.",
  ].join("\n");
}
