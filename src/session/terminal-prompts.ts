// What a new session opened in a person's own terminal is told (Kiln Follow Your Run UI AC-STOP-02,
// technical design "A New Session's Instructions"): the body of the private file its command names.
// Templates in `prompts/`, as every prompt is. Pure: `session-instructions.ts` writes the files.

import type { PersonItem } from "../audit/person-items.js";
import type { CheckResult } from "../state/records.js";
import { CARRY_ON_MESSAGE_LIMIT, fill, template } from "./prompts.js";

const list = (lines: readonly string[]) => lines.map(line => `- ${line}`).join("\n");
/** Text from a session or a tool, quoted so it can't be read as an instruction of Kiln's. */
const quoted = (text: string) => text.trim().split("\n").map(line => `> ${line}`.trimEnd()).join("\n");

/** The same on a list's own line, where only what follows its first line could be read as one. */
const inList = (text: string, indent: string) => text.trim().split(/\r?\n/).filter((line, index) => index === 0 || line.trim()).map((line, index) => index ? `${indent}> ${line}`.trimEnd() : line).join("\n");

/** What a check found missing, with its facts. Billing rows are left out: their facts name accounts. */
export const missingLines = (checks: readonly CheckResult[]): string => {
  const failed = checks.filter(check => !check.passed && check.name !== "Billing approval");
  return failed.map(check => [`- ${check.name}`, ...check.facts.map(fact => `  - ${inList(fact, "    ")}`)].join("\n")).join("\n");
};

export interface GoOnValues {
  title: string;
  /** Kiln's own prompt for a fresh session of this work. */
  instructions: string;
  /** What the last check found, when it ran. */
  checks: readonly CheckResult[];
  /** What Kiln got when it couldn't start the work's latest session. */
  failure?: { sentence: string; error: string } | undefined;
  question?: string | undefined;
  lastMessage?: string | undefined;
  /** Why its session is gone, or that none began. */
  why: string;
  /** The button the person presses afterwards. */
  button: string;
}

/** A phase, stage, audit, pull request, merge or push of the plan, taken up where it stopped. */
export function terminalGoOnPrompt(values: GoOnValues): string {
  const missing = missingLines(values.checks);
  const message = values.lastMessage?.trim();
  const standing = [
    values.why,
    ...(values.failure ? [`Kiln couldn't start a session for it. ${values.failure.sentence} This is what it got:\n\n${quoted(values.failure.error)}`] : []),
    ...(missing ? [`Kiln's last check found this still missing:\n\n${missing}`] : []),
    ...(values.question ? [`The session that stopped asked the person this:\n\n${quoted(values.question)}`] : []),
    ...(message ? [`The last thing it said:\n\n${quoted(message.length > CARRY_ON_MESSAGE_LIMIT ? `${message.slice(0, CARRY_ON_MESSAGE_LIMIT)}\n\n[Kiln cut this message at ${CARRY_ON_MESSAGE_LIMIT.toLocaleString("en-US")} characters.]` : message)}`] : []),
  ].join("\n\n");
  return fill(template("terminal-go-on.txt"), { title: values.title, standing, instructions: values.instructions,
    finish: `Tell the person to press **${values.button}** on Kiln's page. Kiln then checks the work and starts what comes next, so don't start any later part of it here.` });
}

export interface SettleValues {
  title: string;
  checks: readonly CheckResult[];
  /** The documents, branch or folder it is about. */
  concerns: readonly string[];
  /** The work that waits: "phase 3", "the delivery audit". */
  waiting: string;
  button: string;
  /** Items for the person that hold the run, each with its action and what waits on it. */
  items?: readonly PersonItem[];
}

/** One problem Kiln found itself, to settle and nothing more. */
export function terminalSettlePrompt(values: SettleValues): string {
  const found = values.items?.length
    ? values.items.map((item, index) => [`${index + 1}. ${inList(item.problem, "   ")}`, `   - What to do: ${inList(item.action, "     ")}`, ...(item.waitsOn ? [`   - What waits on it: ${inList(item.waitsOn, "     ")}`] : [])].join("\n")).join("\n")
    : missingLines(values.checks);
  return fill(template("terminal-settle.txt"), { title: values.title, found, concerns: list(values.concerns), waiting: values.waiting, button: values.button,
    extra: values.items?.length ? " Don't open or edit a pull request." : "",
    after: values.items?.length ? ". If Kiln still lists an item after that, they press **Continue anyway** once they have done what it asks" : "" });
}

export interface ReviewValues {
  title: string;
  waiting: readonly string[];
  branch: string;
  kind: "review" | "pull_request";
}

/** A review or a pull request that waits for the person, whose own conversation is gone. */
export function terminalReviewPrompt(values: ReviewValues): string {
  return fill(template("terminal-review.txt"), { title: values.title, waiting: list(values.waiting), branch: values.branch,
    limits: values.kind === "review"
      ? "Don't start the next requirements stage or the build: the person does that on Kiln's page, and presses **Recheck the documents** there first if you committed anything."
      : `Push them to \`origin/${values.branch}\`. Don't merge or close the pull request: the person does that, or asks Kiln to.` });
}

/** What a preflight found, once its own conversation is gone. */
export function terminalPreflightPrompt(values: { title: string; items: readonly string[]; report: string | undefined }): string {
  return fill(template("terminal-preflight-items.txt"), { title: values.title, items: values.items.map((item, index) => `${index + 1}. ${inList(item, "   ")}`).join("\n"), report: values.report?.trim() ? quoted(values.report) : "No report was recorded." });
}

/** The step the method puts before the PRD. */
export function terminalStepPrompt(values: { title: string; step: string; skill: string; startedFrom: string }): string {
  return fill(template("terminal-step-before-prd.txt"), values);
}
