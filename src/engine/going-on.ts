// What going on without a fix passes over and leads to (Kiln Follow Your Run UI AC-WAIVE-02,
// technical design "Going On Without a Fix"). The engine gives the facts; the page's question and
// `kiln waive-and-advance` are both worded here, so they can't differ.

// No Node imports: the browser view uses it too.

import { listed, phasesWord } from "./parallel-view.js";

export interface GoingOn {
  kind: "phase" | "audit" | "pull_request" | "stage" | "preflight" | "plan" | "readiness" | "hold";
  /** The work inside a sentence: "phase 3", "the delivery audit". */
  name: string;
  /** Each check passed over, by name, with what it found. */
  checks: { name: string; found: string[] }[];
  /** Why the latest check couldn't finish; `checks` are then an earlier check's. */
  unfinished?: string;
  /** What Kiln does next, as a sentence; absent when the phases that wait for this work say it. */
  next?: string;
  phase?: {
    /** The phases still to build that wait for this one. */
    waiting: string[];
    /** Something holds the run, so they start only once that ends. */
    later?: true;
    /** What the final pull request will lack, as far as Kiln can read it: commits only in the phase's own folder, commits not on origin, and what isn't committed. */
    commits: number; notPushed: boolean; uncommittedFiles: number; notClosed: boolean;
    /** Nothing was built, or Kiln couldn't read what was. */
    built: "something" | "nothing" | "unknown";
    /** Where the work is: only in the phase's own folder, merged back from it, on the feature branch in the PRD's, or gone with that folder and its branch. */
    place: "own_folder" | "merged_back" | "prd_folder" | "gone";
    /** Part of the work is merged back already, and only the rest is in the phase's own folder. */
    partMerged?: true;
    /** Already done, so nothing about its work changes. */
    done?: true;
    /** Done, but its document is open again, so Kiln builds it again. */
    again?: true;
  };
  /** How the audit counts: by its report, or as passed because none can be read. */
  audit?: "report" | "no_report";
  /** An audit whose work Kiln has still to read: when it can't, the run stops here again. */
  mayStopAgain?: true;
  /** For each phase in question, the document Kiln builds from and the ones it leaves out; `repository`: the phase itself is left out, because Kiln can't add a repository it needs; `built`: it is already done, and `finishing`: going on counts it as done, so neither is built again. */
  plan?: { id: string; from?: string; leftOut: string[]; repository?: true; built?: true; finishing?: true }[];
  /** Repositories with work that isn't committed and pushed. */
  repositories?: string[];
  /** A requirements stage's commits that Kiln couldn't push. */
  notPushed?: true;
  /** The final pull request stopped before its session ran, so nothing opened one. */
  noPullRequest?: true;
  /** Resuming would finish it instead. */
  resume: boolean;
}

export interface GoingOnWords { title: string; lines: string[]; confirm: string }

const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const ended = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`;
/** A check by the name the page and the terminal give it. */
export const checkTitle = (name: string) => name === "Phase doc closed" ? "Phase document closed" : name;

function phaseLines({ name, phase, resume }: GoingOn): string[] {
  if (!phase) return [];
  if (phase.again) return [`${capital(name)}’s document is open again, so Kiln builds it again.`];
  if (phase.done) return [`${capital(name)} stays done.`];
  const lines: string[] = [];
  const waiting = phase.waiting.length;
  // In the folder and branch they share, or merged back, the work is there for the next phases as it is.
  const there = (phase.place === "merged_back" || phase.place === "prd_folder") && phase.built !== "nothing";
  const part = phase.place === "own_folder" && phase.partMerged;
  if (waiting) lines.push(`${capital(phasesWord(phase.waiting))} ${phase.later ? "will start" : waiting > 1 ? "start" : "starts"} ${phase.place === "gone" ? `with only what ${name} has merged back` : there ? `from ${name}’s work as it is now` : part ? `with only the part of ${name}’s work that is merged back` : `without ${name}’s work`}.`);
  else if (part) lines.push(`Part of ${name}’s work is merged back into the feature branch.`);
  const its = part ? "The rest" : waiting ? "That work" : `${capital(name)}’s work`;
  const files = phase.uncommittedFiles ? [count(phase.uncommittedFiles, "uncommitted file")] : [];
  if (phase.place === "gone") lines.push(`${capital(name)}’s own folder and its branch are gone, so the final pull request has only what was merged back from them.`, ...(phase.notClosed ? ["Its document stays without a Closed line."] : []));
  else if (phase.built === "nothing") lines.push(`${capital(name)} has built nothing: no commits and no uncommitted changes.`);
  else if (phase.place === "own_folder") {
    const lacks = [...(phase.commits ? [count(phase.commits, "commit")] : []), ...files, ...(phase.notClosed ? ["its document not closed"] : [])];
    lines.push(`${its} stays in ${name}’s own folder and will be missing from the final pull request${lacks.length ? ` (${lacks.join(", ")})` : ""}.`);
  } else {
    lines.push(phase.place === "merged_back" ? `${its} is merged back into the feature branch.` : `${its} stays on the feature branch, in the PRD’s folder.`);
    const lacks = [...(phase.notPushed ? ["commits that aren’t pushed"] : []), ...files];
    if (lacks.length) lines.push(`The final pull request will be missing ${listed(lacks)}.`);
    if (phase.notClosed) lines.push("Its document stays without a Closed line.");
  }
  if (phase.built === "unknown" && phase.place !== "gone") lines.push(`Kiln couldn’t read what ${name} has built.`);
  if (resume) lines.push(`To finish it instead, resume ${name}.`);
  return lines;
}

function planLines(plan: NonNullable<GoingOn["plan"]>, audited: boolean): string[] {
  const unaddable = plan.filter(one => one.repository).map(one => one.id);
  const lines = [...(unaddable.length ? [`Kiln leaves ${phasesWord(unaddable)} out and counts ${unaddable.length > 1 ? "them" : "it"} as closed, because it can’t add a repository ${unaddable.length > 1 ? "they need" : "the phase needs"}.`] : []),
    ...plan.filter(one => !one.repository).map(one => one.built || one.finishing ? `${one.leftOut.length ? `Kiln leaves ${listed(one.leftOut)} out. ` : ""}${one.built ? `Phase ${one.id} is already done, so Kiln` : `Kiln then counts phase ${one.id} as done and`} doesn’t build it again.` : one.from === undefined ? one.leftOut.length ? `Kiln leaves ${listed(one.leftOut)} out.` : `Kiln leaves phase ${one.id} out: it has no document.`
    : one.leftOut.length ? `Kiln builds phase ${one.id} from ${one.from} and leaves ${listed(one.leftOut)} out.`
    : `Kiln builds phase ${one.id} from ${one.from} as it is.`)];
  if (audited && plan.some(one => !one.built && !one.finishing && one.from === undefined || one.leftOut.length)) lines.push("The delivery audit can still find what that leaves missing.");
  return lines;
}

/**
 * The question asked once before going on: its title, its sentences and the button that says yes.
 *
 *   goingOnWords({ kind: "phase", name: "phase 3", checks: [{ name: "Phase doc closed", found: ["Not yet"] }, { name: "Everything committed", found: ["12 new files in src/store-credit/"] }], phase: { waiting: ["5", "7"], … }, resume: true })
 *   // { title: "Mark phase 3 done with 2 checks waived?",
 *   //   lines: ["Kiln passes over two checks: Phase document closed and Everything committed.", "Phases 5 and 7 start without phase 3’s work.", …, "To finish it instead, resume phase 3."],
 *   //   confirm: "Yes, mark it done" }
 */
export function goingOnWords(facts: GoingOn): GoingOnWords {
  const n = facts.checks.length;
  const names = listed(facts.checks.map(check => checkTitle(check.name)));
  const over = facts.unfinished !== undefined
    ? [`Kiln couldn’t finish checking: ${ended(facts.unfinished)}`, n ? `It passes over that check, and what the one before it found missing: ${names}.` : "It goes on without that check."]
    : [`Kiln passes over ${COUNT[n] ?? n} ${n === 1 ? "check" : "checks"}: ${names}.`];
  const next = facts.next === undefined ? [] : [facts.next];
  // A phase says it with its own work, and only work resuming can add to is worth finishing.
  const finish = (facts.repositories?.length || facts.notPushed) && facts.resume ? [`To finish it instead, resume ${facts.name}.`] : [];
  const work = facts.repositories?.length ? [`${listed(facts.repositories)} ${facts.repositories.length === 1 ? "has" : "have"} work that isn’t committed and pushed. It will be missing from the final pull request.`, ...finish] : [];
  const pushed = facts.notPushed && !work.length ? [`${capital(facts.name)}’s commits aren’t pushed.`, ...finish] : [];
  const pull = facts.noPullRequest ? ["There is no pull request, because its session never ran."] : [];
  const plan = facts.kind === "plan" ? [] : planLines(facts.plan ?? [], facts.kind === "phase");
  const title = `Mark ${facts.name} done ${facts.unfinished !== undefined ? "without Kiln’s check" : `with ${count(n, "check")} waived`}?`;
  const done = (lines: string[]): GoingOnWords => ({ title, lines, confirm: "Yes, mark it done" });
  switch (facts.kind) {
    case "phase": return done([...over, ...phaseLines(facts), ...plan, ...next]);
    case "audit": return done([...over, facts.audit === "no_report" ? "Kiln can’t read a report from this audit, so it can’t tell what the audit found, and counts it as passed." : "Kiln counts the audit as its report says.", ...work, ...plan, ...next]);
    case "pull_request": return done([...over, ...work, ...plan, ...pull, facts.unfinished !== undefined ? "Kiln couldn’t confirm the pull request, and the run completes without one confirmed." : facts.next!]);
    case "stage": return done([...over, ...work, ...pushed, ...next]);
    case "preflight": {
      const items = facts.checks.reduce((total, check) => total + check.found.length, 0);
      return { title: `Mark the preflight done with ${count(items, "item")} still open?`, lines: next, confirm: "Yes, mark it done" };
    }
    case "plan": return { title: "Carry on without fixing it?", lines: [...(facts.unfinished === undefined && facts.plan?.length ? [] : over), ...planLines(facts.plan ?? [], true), ...next], confirm: "Yes, carry on" };
    case "readiness": return { title: "Carry on without fixing it?", lines: [...over, ...(facts.audit === "no_report" ? [`Kiln counts ${facts.name} as passed without running it, and can’t tell what it would have found.`] : []), ...(facts.mayStopAgain ? ["If Kiln can’t read the work it covers, the run stops here again."] : []), ...next], confirm: "Yes, carry on" };
    case "hold": {
      const items = facts.checks.reduce((total, check) => total + check.found.length, 0);
      return { title: `Continue with ${count(items, "item")} still open?`, lines: [...(facts.unfinished === undefined ? [] : over), "Kiln records each item as waived, never as settled. The items stay open and are listed under For you, each marked Waived.", ...next], confirm: "Yes, continue" };
    }
  }
}
