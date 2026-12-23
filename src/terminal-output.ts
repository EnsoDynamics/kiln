// What `kiln run` prints, in the terminal mockup's words and colors
// (docs/design/mockups/kiln-screen-terminal-kickoff.html; assumptions UI-010 item 10).

import type { BrowserOpening } from "./platform/open-browser.js";
import type { StartCheckReport } from "./start-checks.js";

export interface TerminalColors {
  amber(text: string): string;
  grey(text: string): string;
  lightGrey(text: string): string;
  red(text: string): string;
  green(text: string): string;
}

const rgb = (red: number, green: number, blue: number) => (text: string) => `\x1b[38;2;${red};${green};${blue}m${text}\x1b[39m`;

/** The mockup's colors, or plain text when the stream isn't a terminal or NO_COLOR is set. */
export function terminalColors(stream: { isTTY?: boolean }, env: NodeJS.ProcessEnv): TerminalColors {
  if (!stream.isTTY || (env.NO_COLOR !== undefined && env.NO_COLOR !== "")) {
    const plain = (text: string) => text;
    return { amber: plain, grey: plain, lightGrey: plain, red: plain, green: plain };
  }
  return {
    amber: rgb(230, 180, 80),
    grey: rgb(140, 133, 119),
    lightGrey: rgb(189, 182, 168),
    red: rgb(226, 105, 79),
    green: rgb(156, 196, 154),
  };
}

/**
 * The start-check failure, as drawn:
 *
 *   ✗ Can’t start Gift cards. Missing from docs/prds/gift-cards/:
 *       technical-design.md   the technical design, or gift-cards-technical-design.md
 *     Kiln needs the PRD, its technical design and its phase documents. Nothing was started.
 */
export function formatStartFailure(featureName: string, prdDirectoryFromRoot: string, report: Pick<StartCheckReport, "missingDocuments" | "problems">, colors: TerminalColors): string {
  const lines: string[] = [];
  const missing = report.missingDocuments;
  lines.push(
    `${colors.amber("✗")} Can’t start ${featureName}.` + (missing.length > 0 ? ` Missing from ${prdDirectoryFromRoot}/:` : ""),
  );
  const width = Math.max(0, ...missing.map((document) => document.name.length)) + 3;
  for (const document of missing) lines.push(colors.grey(`    ${document.name.padEnd(width)}`) + colors.lightGrey(document.description));
  for (const problem of report.problems) lines.push(colors.lightGrey(`    ${problem}`));
  lines.push(
    colors.grey(
      missing.length > 0 ? "  Kiln needs the PRD, its technical design and its phase documents. Nothing was started." : "  Nothing was started.",
    ),
  );
  return lines.join("\n");
}

/** A terminal time: local, 12-hour, no day, right-aligned in five columns (` 9:17`, `11:04`). */
export function terminalTime(at: Date): string {
  const hours = at.getHours() % 12 === 0 ? 12 : at.getHours() % 12;
  return `${hours}:${String(at.getMinutes()).padStart(2, "0")}`.padStart(5);
}

export interface PlanColumns {
  idWidth: number;
  titleWidth: number;
}

/** Column widths for phase lines: the longest id and title in the plan, plus two spaces, as drawn. */
export function planColumns(plan: { id: string; title: string }[]): PlanColumns {
  return {
    idWidth: Math.max(2, ...plan.map((phase) => phase.id.length)) + 2,
    titleWidth: Math.max(0, ...plan.map((phase) => phase.title.length)) + 2,
  };
}

export type PhaseLineEvent =
  | { kind: "started" }
  | { kind: "stopped"; viewAddress?: string }
  /** Pause now completed: in the normal colour, never the amber of what needs the person (PAUSE-009). */
  | { kind: "paused"; viewAddress?: string }
  | { kind: "interrupted" }
  | { kind: "resumed" }
  | { kind: "waiting"; label: string; resetsAt?: string }
  | { kind: "done"; pushedSha: string; pushes?: { name: string; sha: string }[] }
  | { kind: "opened"; number: number; opened?: { repository: string; number: number }[] }
  | { kind: "completed"; summary: string; /** The summary in amber, as a warning (build preflight No report). */ warn?: boolean }
  | { kind: "added"; name: string };

/**
 * One line per phase event, as drawn: the time and id in grey, the title, then the event in
 * its color (started red, done green, stopped amber).
 *
 *   10:09  1   Return intake      done · pushed a1c4e09
 *   10:42  2   Store credit       stopped · waiting for you at http://127.0.0.1:4700/customer-returns
 *   10:42  2   Store credit       paused · at http://127.0.0.1:4700/customer-returns
 */
export function formatPhaseLine(at: Date, id: string, title: string, event: PhaseLineEvent, columns: PlanColumns, colors: TerminalColors): string {
  const pad = (text: string, width: number) => (text.length + 2 > width ? `${text}  ` : text.padEnd(width));
  // Red is Kiln's accent for the phase in progress, amber what needs the person, green done (AC-LOOK-04).
  const what =
    event.kind === "started" || event.kind === "resumed"
      ? colors.red(event.kind)
      : event.kind === "stopped"
        ? colors.amber("stopped") + colors.grey(" · waiting for you") + (event.viewAddress ? colors.grey(" at ") + colors.red(event.viewAddress) : "")
      : event.kind === "paused"
        ? "paused" + (event.viewAddress ? colors.grey(" · at ") + colors.red(event.viewAddress) : "")
      : event.kind === "interrupted"
        ? colors.amber("interrupted")
        : event.kind === "waiting"
          ? `waiting${colors.grey(` · ${event.label}${event.resetsAt === undefined ? "" : ` resets ${resetClock(new Date(event.resetsAt), at)}`}`)}`
          : event.kind === "done"
          ? colors.green("done") +
            colors.grey(event.pushes ? ` · pushed ${event.pushes.map((push) => `${push.name} ${push.sha.slice(0, 7)}`).join(" · ")}` : ` · pushed ${event.pushedSha.slice(0, 7)}`)
          : event.kind === "completed"
            ? colors.green("complete") + (event.summary ? (event.warn ? colors.grey(" · ") + colors.amber(event.summary) : colors.grey(` · ${event.summary}`)) : "")
          : event.kind === "added"
            ? `added ${event.name}`
            : colors.green("opened") + colors.grey(event.opened ? ` ${event.opened.map((pull) => `${pull.repository} #${pull.number}`).join(" · ")}` : ` #${event.number}`);
  return `${colors.grey(`${terminalTime(at)}  ${pad(id, columns.idWidth)}`)}${pad(title, columns.titleWidth)}${what}`;
}

/**
 * A reset time as the terminal says it (usage-limit recovery AC-LIMIT-05): local, 12-hour,
 * rounded to the minute, with the weekday when it isn't today: "3:40 PM", "Wed 8:00 AM".
 */
export function resetClock(at: Date, now: Date): string {
  const rounded = new Date(Math.round(at.getTime() / 60_000) * 60_000);
  const time = rounded.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return rounded.toDateString() === now.toDateString() ? time : `${rounded.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
}

/** After a reset, in the Started line's form: ` 9:17  Reset  ·  back to the start page` (run restart "Doing it"). */
export function formatResetLine(at: Date, colors: TerminalColors): string {
  return `${colors.grey(`${terminalTime(at)}  `)}Reset${colors.grey("  ·  back to the start page")}`;
}

/**
 * ` 9:17  Started  ·  feature/customer-returns from develop`, or with several repositories
 * ` 9:17  Started  ·  feature/customer-returns in 3 repositories`.
 */
export function formatStartedLine(at: Date, branch: string, baseBranch: string, colors: TerminalColors, repositoryCount = 1): string {
  const where = repositoryCount > 1 ? `in ${repositoryCount} repositories` : `from ${baseBranch}`;
  return `${colors.grey(`${terminalTime(at)}  `)}Started${colors.grey(`  ·  ${branch} ${where}`)}`;
}

/**
 * The ● line for a feature not started, as drawn, then the grey line under it:
 *
 *   ● Opened http://127.0.0.1:4700/customer-returns. Review it there and press Start the build.
 *     Kiln works in this terminal, so keep it open. Ctrl+C interrupts; kiln run picks it back up.
 *
 * When the browser wasn't opened, the line gives the address and says where to open it: over
 * SSH, from the person's own computer through a tunnel to the same port (the view accepts only
 * its own port in the Host header), with an example command under it; with no opener, in their
 * browser. Only an opener that failed gets an amber ✗ line saying why. `start` names the page's
 * button and the repositories Kiln has still to find; without it the feature is underway and the
 * ● line above says what Kiln does next, so the lines here only say where the view is.
 */
export function formatOpenedLine(address: string, opening: BrowserOpening, colors: TerminalColors, start?: { button: string; locating?: string[] }): string {
  const { button, locating = [] } = start ?? {};
  const pressStart = (joiner: string) => (start ? `${joiner} press ${button}` : "");
  // While a repository needs locating, the line says to tell Kiln where it is first (find repositories anywhere AC-SEE-02).
  // On every way the view is reached: opened, opened by hand, or through a tunnel from another computer.
  const where = locating.length === 1 ? `where ${locating[0]} is` : `where ${locating.length} repositories are`;
  const review = locating.length === 0 ? `. Review it there and press ${button}.` : `. Tell Kiln ${where} there, then review it and press ${button}.`;
  const thenPressStart = (joiner: string) => (locating.length === 0 ? `${pressStart(joiner)}.` : `, tell Kiln ${where} there, then review it and press ${button}.`);
  const viewAt = (rest: string) => `${colors.red("●")} Kiln’s view is at ${colors.red(address)}${colors.grey(rest)}`;
  let lines: string[];
  switch (opening.kind) {
    case "opened":
      lines = !start ? [] : [`${colors.red("●")} Opened ${colors.red(address)}${colors.grey(review)}`];
      break;
    case "failed":
      lines = [...(!start ? [] : [viewAt(review)]), `${colors.amber("✗")} Couldn’t open the browser: ${opening.reason}. Open ${address} yourself.`];
      break;
    case "no_opener":
      lines = [viewAt(`. Open it in your browser${thenPressStart(" and")}`)];
      break;
    case "remote": {
      const port = new URL(address).port;
      lines = [
        viewAt(` on this remote machine. Open it from your own computer through an SSH tunnel to port ${port}${thenPressStart(", then")}`),
        colors.grey(`  For example: ssh -N -L ${port}:127.0.0.1:${port} <this host>`),
      ];
      break;
    }
  }
  if (start) lines.push(colors.grey("  Kiln works in this terminal, so keep it open. Ctrl+C interrupts; kiln run picks it back up."));
  return lines.join("\n");
}

/**
 * A line about finding a repository, in the Started line's form (find repositories anywhere AC-SEE-02):
 *
 *    9:14  Located acme-labs/storefront at /Volumes/work/storefront. Kiln will remember that on this computer.
 */
export function formatRepositoryLine(at: Date, text: string, colors: TerminalColors, rest = ""): string {
  return `${colors.grey(`${terminalTime(at)}  `)}${text}${rest === "" ? "" : colors.grey(rest)}`;
}

/**
 * What Kiln found for a feature not started, as drawn:
 *
 *   Customer returns  ·  PRD, technical design, assumptions, 6 phase docs  ·  all checks passed
 */
export function formatDocumentsFound(featureName: string, found: StartCheckReport["found"], colors: TerminalColors, repositoryCount = 1, locatingCount = 0): string {
  const documents = ["PRD", "technical design"];
  if (found.assumptionsFile) documents.push("assumptions");
  documents.push(`${found.phaseDocCount} ${found.phaseDocCount === 1 ? "phase doc" : "phase docs"}`);
  // The repository count only when more than one (multi-repo AC-REPO-03).
  if (repositoryCount > 1) documents.push(`${repositoryCount} repositories`);
  // While a repository needs locating, that count replaces "all checks passed" (find repositories anywhere AC-SEE-02).
  const outcome = locatingCount === 0 ? "all checks passed" : `${locatingCount} ${locatingCount === 1 ? "repository" : "repositories"} to locate`;
  return featureName + colors.grey(`  ·  ${documents.join(", ")}  ·  `) + (locatingCount === 0 ? colors.grey(outcome) : colors.amber(outcome));
}

/** Back to the line's start, erasing it. */
const ERASE_LINE = "\r\x1b[2K";

/** How long a status shows before it counts its seconds, so a quick check never does. */
const STATUS_SECONDS_AFTER = 5;

/** The room the seconds take: " 9999s". */
const STATUS_SECONDS_WIDTH = 6;

/**
 * A grey line shown only on a terminal while Kiln works quietly, erased before the next line is
 * written so the output reads the same once the work is done:
 *
 *   const status = new TransientStatus(stdout, env);
 *   status.show("Checking what comes next…");  // shown until clear()
 *   // after 5 seconds, and every second from then: "Checking what comes next… 5s"
 *   status.clear();
 */
export class TransientStatus {
  private shown = false;
  private timer: NodeJS.Timeout | undefined;
  constructor(private readonly stream: { isTTY?: boolean; columns?: number; write(text: string): unknown }, private readonly env: NodeJS.ProcessEnv) {}

  show(text: string): void {
    if (!this.stream.isTTY) return;
    this.clear();
    const { grey } = terminalColors(this.stream, this.env);
    this.stream.write(grey(text));
    this.shown = true;
    // A line that wraps can't be erased whole, so a terminal too narrow for the seconds shows none.
    if (this.stream.columns && text.length + STATUS_SECONDS_WIDTH > this.stream.columns) return;
    const since = Date.now();
    this.timer = setInterval(() => {
      const seconds = Math.round((Date.now() - since) / 1000);
      if (seconds >= STATUS_SECONDS_AFTER) this.stream.write(`${ERASE_LINE}${grey(`${text} ${seconds}s`)}`);
    }, 1000);
    this.timer.unref();
  }

  /** Stops the seconds and writes nothing, for a stop under way: a closed terminal can't be written to. */
  hold(): void {
    clearInterval(this.timer);
  }

  clear(): void {
    this.hold();
    if (!this.shown) return;
    this.stream.write(ERASE_LINE);
    this.shown = false;
  }
}
