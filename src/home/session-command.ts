// The command the home screen's bring-in panel offers for starting the person's own agent session
// in the repository (Kiln Requirements Stages AC-HOME-06). The home process builds it, not the
// page: the page may be open on another machine, and the path has to be quoted for the shell of
// the machine Kiln runs on (technical design, "Staying current", the panel).

/**
 * `cd` to the repository and start Claude Code there, or nothing when the path can't be quoted
 * for every shell the machine is likely to use.
 *
 *   sessionCommand("/work/acme-shop", "darwin")   // "cd /work/acme-shop && claude"
 *   sessionCommand("/work/acme shop", "linux")         // "cd '/work/acme shop' && claude"
 *   sessionCommand("C:\\work\\acme shop", "win32")          // 'cd "C:\\work\\acme shop"\nclaude'
 *   sessionCommand("C:\\work\\100%", "win32")               // undefined, as for C:\\
 */
export function sessionCommand(path: string, platform: NodeJS.Platform = process.platform): string | undefined {
  // A control character, a newline above all, can't be pasted as part of one command.
  if ([...path].some(c => c.charCodeAt(0) < 32)) return undefined;
  // PowerShell, the command prompt and Git Bash share double quotes and a line break, and no joining
  // operator; each expands one of these characters inside double quotes, and Git Bash reads a
  // backslash before the closing quote as escaping it.
  if (platform === "win32") return /["$`%!]|\\$/.test(path) ? undefined : `cd "${path}"\nclaude`;
  const quoted = /^[A-Za-z0-9_/.:@%+,=-]+$/.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`;
  return `cd ${quoted} && claude`;
}
