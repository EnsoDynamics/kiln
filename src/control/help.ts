import { readFileSync } from "node:fs";
import { commandText, ControlFailure } from "./result.js";
export type CommandGroup = "start" | "home" | "answer" | "live" | "models" | "inspect" | "reset" | "kiln-sessions";
export interface CommandContract {
  path: string[]; group: CommandGroup; purpose: string; side_effect: string; implemented: boolean; availability: string; usage: string;
  arguments: { name: string; required: boolean; source: string }[];
  flags: Record<string, { value: string | null; source: string; repeatable?: boolean }>;
  required_exclusive_groups: { exactly_one?: string[]; at_most_one?: string[]; required?: string[] }[];
  limits: string[]; result_fields: Record<string, string>; errors: string[]; error_meanings?: Record<string, string>; exits: Record<string, string>;
  input_contract?: { fields: Record<string, string>; types?: Record<string, unknown>; rules: string[] };
  examples: { request: string; argv: string[]; stdin?: string; preparation?: string; files?: Record<string, unknown> }[];
}
const reference = JSON.parse(readFileSync(new URL("../../prompts/kiln-command-contracts.json", import.meta.url), "utf8")) as { schema_version: "1"; commands: CommandContract[]; guidance: string };
export const commandContracts = reference.commands;
export function commandHelp(path: string[], json: boolean): string {
  const contract = commandContracts.find(c => c.path.join(" ") === path.join(" "));
  if (path.length && !contract) throw new ControlFailure("command_not_found", "Unknown command. Use kiln --help.", 2);
  const data = path.length ? { schema_version: "1", command: contract, subcommands: commandContracts.filter(c => c.path.length > path.length && path.every((p, i) => c.path[i] === p)), guidance: reference.guidance } : reference;
  if (json) return `${JSON.stringify(data)}\n`;
  if (!path.length) return topLevelHelp();
  const c = contract!;
  return [c.usage, c.purpose, `Availability: ${c.availability}`, `Side effects: ${c.side_effect}`,
    ...c.arguments.map(a => `${a.name}${a.required ? " (required)" : " (optional)"}: ${a.source}`),
    ...Object.entries(c.flags).map(([name, f]) => `--${name}${f.value ? ` <${f.value}>` : ""}: ${f.source}`),
    ...c.required_exclusive_groups.map(g => g.exactly_one ? `Exactly one: ${g.exactly_one.join(", ")}` : g.at_most_one ? `At most one: ${g.at_most_one.join(", ")}` : `Required together: ${g.required?.join(", ")}`),
    ...c.limits, "Result fields:", ...Object.entries(c.result_fields).map(([k, v]) => `${k}: ${v}`),
    ...(c.input_contract ? ["JSON file input contract:", JSON.stringify(c.input_contract, null, 2)] : []),
    `Errors: ${c.errors.join(", ")}`, ...Object.entries(c.error_meanings ?? {}).map(([code, meaning]) => `${code}: ${meaning}`), ...Object.entries(c.exits).map(([code, meaning]) => `Exit ${code}: ${meaning}`),
    ...c.examples.flatMap(e => [`Request: ${e.request}`, ...(e.preparation ? [`Preparation: ${e.preparation}`] : []), ...Object.entries(e.files ?? {}).map(([path, content]) => `File ${path}:\n${JSON.stringify(content, null, 2)}`), `Invocation: ${commandText(e.argv)}`, `Invocation argv: ${JSON.stringify(e.argv)}`, ...(e.stdin ? [`Standard input: ${e.stdin}`] : [])]),
    ...commandContracts.filter(child => child.path.length > c.path.length && c.path.every((p, i) => child.path[i] === p)).map(child => `Subcommand: kiln ${child.path.join(" ")} --help`), reference.guidance, ""].join("\n");
}
/** The task headings of top-level text help, in the order they print; `start` and `kiln-sessions` print as lines of their own. */
const TASK_HEADINGS: [CommandGroup, string][] = [["home", "Use the home screen from a terminal"], ["answer", "Answer a stopped phase"], ["live", "Message, pause or take over"], ["models", "Choose models"], ["inspect", "Look closer"], ["reset", "Start over"]];

/**
 * Top-level text help: a one-screen guide for people (AC-HELP-01). The full reference, helpers
 * included, stays in `kiln --help --json` and `kiln <command> --help` (AC-HELP-02).
 *
 *   Kiln runs an Enso Method phase plan with Claude Code, Codex, Cursor CLI or
 *   Antigravity CLI.
 *
 *   Start:        kiln run <PRD-path>
 *   Home screen:  kiln new, or kiln alone
 *   See work:     kiln status
 *   …
 */
function topLevelHelp(): string {
  // A group entry such as `kiln home` is named by its subcommands.
  const names = (group: CommandGroup) => commandContracts.filter(c => c.group === group && c.side_effect !== "group").map(c => c.path.join(" "));
  const helpers = commandContracts.filter(c => c.group === "kiln-sessions" && c.side_effect !== "group").length;
  return [
    "Kiln runs an Enso Method phase plan with Claude Code, Codex, Cursor CLI or",
    "Antigravity CLI.",
    "",
    "Start:        kiln run <PRD-path>",
    "Home screen:  kiln new, or kiln alone",
    "See work:     kiln status",
    "",
    ...TASK_HEADINGS.flatMap(([group, heading]) => [heading, ...wrapNames(names(group))]),
    "",
    "Use kiln <command> --help for what a command does and its flags.",
    `Used by Kiln's sessions: ${helpers} helper commands (kiln <command> --help for each).`,
    "Bots and scripts: kiln --help --json lists every command with full metadata.",
    "",
  ].join("\n");
}

/**
 * A group's names on lines of at most 80 characters, each with the two-space indent, breaking
 * after the last comma that fits (run restart "Command line").
 *
 *   wrapNames(["reply", "resume", "carry-on"])  // ["  reply, resume, carry-on"]
 */
export function wrapNames(names: string[], width = 80): string[] {
  const lines: string[] = [];
  let line = "";
  for (const [index, name] of names.entries()) {
    const piece = index < names.length - 1 ? `${name},` : name;
    const next = line ? `${line} ${piece}` : `  ${piece}`;
    if (line && next.length > width) { lines.push(line); line = `  ${piece}`; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export interface ParsedCommand { contract: CommandContract; positionals: string[]; flags: Record<string, string | true | string[]> }
export function parseCommand(args: string[]): ParsedCommand {
  const contract = [...commandContracts].sort((a, b) => b.path.length - a.path.length).find(c => c.path.every((p, i) => args[i] === p));
  if (!contract) throw new ControlFailure("command_not_found", "Unknown command. Use kiln --help.", 2);
  const flags: ParsedCommand["flags"] = {}; const positionals: string[] = [];
  for (let index = contract.path.length; index < args.length; index++) {
    const arg = args[index]!;
    if (!arg.startsWith("-")) { positionals.push(arg); continue; }
    const name = arg === "-h" ? "help" : arg.slice(2); const spec = contract.flags[name];
    if (!arg.startsWith("--") && arg !== "-h" || !spec || flags[name] !== undefined && !spec.repeatable) throw new ControlFailure("invalid_input", `Unknown or duplicate flag ${arg}. Use kiln ${contract.path.join(" ")} --help.`, 2);
    if (spec.value === null) flags[name] = true;
    else { const value = args[++index]; if (!value || value.startsWith("--")) throw new ControlFailure("invalid_input", `Missing value for --${name}.`, 2); if (spec.repeatable) flags[name] = [...(flags[name] as string[] | undefined ?? []), value]; else flags[name] = value; }
  }
  if (!flags.help) {
    if (positionals.length > contract.arguments.length || positionals.length < contract.arguments.filter(a => a.required).length) throw new ControlFailure("invalid_input", `Invalid arguments. Use kiln ${contract.path.join(" ")} --help.`, 2);
    for (const g of contract.required_exclusive_groups) if (g.exactly_one && g.exactly_one.filter(name => flags[name] !== undefined).length !== 1) throw new ControlFailure("invalid_input", `Exactly one of ${g.exactly_one.map(n => `--${n}`).join(", ")} is required.`, 2);
    for (const g of contract.required_exclusive_groups) if (g.at_most_one && g.at_most_one.filter(name => flags[name] !== undefined).length > 1) throw new ControlFailure("invalid_input", `At most one of ${g.at_most_one.map(n => `--${n}`).join(", ")} may be given.`, 2);
    for (const g of contract.required_exclusive_groups) if (g.required?.some(name => flags[name] === undefined)) throw new ControlFailure("invalid_input", `Required flags: ${g.required.map(n => `--${n}`).join(", ")}.`, 2);
    if (contract.side_effect === "change" && (!flags["command-id"] || !flags["only-if-status-matches"])) throw new ControlFailure("invalid_input", "Changing commands require --command-id and --only-if-status-matches.", 2);
  }
  return { contract, positionals, flags };
}
