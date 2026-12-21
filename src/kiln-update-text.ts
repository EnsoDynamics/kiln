// The words Kiln's update strip and its terminal lines share (Kiln Update Notice AC-UPD-10, AC-UPD-11), so the page and the
// terminal say the same. Imported by the browser view too, so it uses nothing of Node's.

export const INSTALL_COMMAND = "npm install -g @ensodynamics/kiln";
export const RELEASE_NOTES = "https://ensomethod.org/kiln/release-notes/";

/** Why a home screen stays on its version after an install (AC-UPD-10). */
export type StaysWhy = "exiting" | "exit_waiting" | "no_hand_over" | "failed";

/**
 * Why the home screen stays on `running` after an install, and what to do.
 *
 *   staysText("exit_waiting", "1.6.1")             // on the home screen's own page
 *   // "This home screen is waiting to exit after the current step, so it stays on 1.6.1. Run kiln again once it has exited."
 */
export function staysText(why: StaysWhy, running: string, reason?: string, seenFrom: "home" | "run" = "home"): string {
  const home = seenFrom === "home" ? "This home screen" : "The home screen";
  const exitFirst = "Use Exit Kiln once nothing is working, then run kiln again.";
  switch (why) {
    case "exiting": return `${home} is exiting, so it stays on ${running}. Run kiln again once it has exited.`;
    case "exit_waiting": return `${home} is waiting to exit after the current step, so it stays on ${running}. Run kiln again once it has exited.`;
    case "no_hand_over": return `${home} can't start again by itself here, so it stays on ${running}. ${exitFirst}`;
    case "failed": return `The home screen couldn't start again on it${reason ? `: ${reason.replace(/\.$/, "")}` : ""}. It stays on ${running}. ${exitFirst}`;
  }
}

/** What a failed install's strip tells the person to do (AC-UPD-11). */
export function failureAdvice(permission: boolean, windows: boolean): string {
  if (!permission) return "Run the command yourself in a terminal to see what npm needs.";
  return windows
    ? "npm needs permission to change the folder Kiln is installed in. Run the command yourself in a terminal run as administrator."
    : "npm needs permission to change the folder Kiln is installed in. Run the command yourself in a terminal, with sudo in front if it asks for permission again.";
}

/**
 * The line saying updating stops nothing, or undefined when nothing is working (AC-UPD-04). `version` is given only when Kiln
 * knows every named run is on it.
 *
 *   keepsBuildingText(["Gift card balance"], "1.6.1")  // "Updating stops nothing. Gift card balance keeps building on 1.6.1 until it finishes."
 */
export function keepsBuildingText(titles: string[], version?: string): string | undefined {
  if (!titles.length) return undefined;
  const names = titles.length === 1 ? titles[0]! : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}`;
  const one = titles.length === 1;
  return `Updating stops nothing. ${names} ${one ? "keeps" : "keep"} building${version ? ` on ${version}` : ""} until ${one ? "it finishes" : "they finish"}.`;
}
