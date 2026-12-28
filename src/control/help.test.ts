// Top-level text help is a one-screen guide for people (AC-HELP-01); the JSON help keeps the
// complete reference for bots (AC-HELP-02).

import { describe, expect, it } from "vitest";
import { AGENT_IDS } from "../state/agent-ids.js";
import { commandContracts, commandHelp, parseCommand, wrapNames } from "./help.js";

const GROUPS = ["start", "home", "answer", "live", "models", "inspect", "reset", "kiln-sessions"];
const text = commandHelp([], false);
const lines = text.trimEnd().split("\n");

describe("top-level text help", () => {
  it("fits one terminal screen: at most 40 lines of at most 80 characters", () => {
    expect(lines.length).toBeLessThanOrEqual(40);
    for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(80);
  });

  it("opens with how to start and how to see what's running", () => {
    // The home screen joins how to start (Kiln Requirements Stages AC-HOME-01).
    expect(lines.slice(0, 7)).toEqual([
      "Kiln runs an Enso Method phase plan with Claude Code, Codex, Cursor CLI or",
      "Antigravity CLI.",
      "",
      "Start:        kiln run <PRD-path>",
      "Home screen:  kiln new, or kiln alone",
      "See work:     kiln status",
      "",
    ]);
  });

  it("groups every people-facing command under its task heading, in a fixed order", () => {
    // A group's names wrap past 80 characters, breaking after the last comma that fits (run restart "Command line").
    const names = (group: string) => wrapNames(commandContracts.filter(c => c.group === group && c.side_effect !== "group").map(c => c.path.join(" "))).join("\n");
    expect(text).toContain(`Use the home screen from a terminal\n${names("home")}\nAnswer a stopped phase\n${names("answer")}\nMessage, pause or take over\n${names("live")}\nChoose models\n${names("models")}\nLook closer\n${names("inspect")}\nStart over\n${names("reset")}\n`);
    // Choose models lists each command by its full name (Kiln Phase Model Tiers, "Command line").
    expect(names("models")).toBe("  model, model-defaults, model-defaults set, model-defaults remember,\n  model-defaults forget, model-defaults restore, model-defaults fallback,\n  model-defaults mode, model-defaults one-model,\n  model-defaults save-as-defaults, model-defaults use-defaults");
    // Reset is the only command of the last group (run restart "Command line").
    expect(names("reset")).toBe("  reset");
    for (const c of commandContracts.filter(c => c.group !== "kiln-sessions")) expect(text, c.path.join(" ")).toMatch(new RegExp(`(?<![\\w-])${c.path.join(" ")}(?![\\w-])`));
  });

  it("collapses the helpers Kiln's sessions call into one line with their count, naming none of them", () => {
    const helpers = commandContracts.filter(c => c.group === "kiln-sessions");
    const runnable = helpers.filter(c => c.side_effect !== "group").length;
    expect(runnable).toBeGreaterThan(0);
    expect(lines).toContain(`Used by Kiln's sessions: ${runnable} helper commands (kiln <command> --help for each).`);
    for (const name of new Set(helpers.map(c => c.path[0]!))) expect(text, name).not.toMatch(new RegExp(`(?<![\\w-])${name}(?![\\w-])`));
  });

  it("points bots at the JSON help in one closing sentence instead of the guidance paragraph", () => {
    expect(lines.at(-1)).toBe("Bots and scripts: kiln --help --json lists every command with full metadata.");
    const { guidance } = JSON.parse(commandHelp([], true)) as { guidance: string };
    expect(text).not.toContain(guidance);
  });
});

describe("the command contracts", () => {
  // Pinned by task, not read back from the contracts: a people-facing command moved into
  // kiln-sessions would vanish from kiln --help behind the helper count.
  it("put each command in the group its task belongs to", () => {
    const expected: Record<string, string> = {
      run: "start", new: "start", status: "start",
      reply: "answer", resume: "answer", "carry-on": "answer", "start-again": "answer", "run-audit-again": "answer", "verify-and-advance": "answer", "check-again": "answer", "stop-waiting": "answer", "waive-and-advance": "answer", "locate-repository": "answer", "check-for-new-phases": "answer", "continue-with-phases": "answer", merge: "answer", exit: "answer", "cancel-exit": "answer",
      // The home screen's commands (Kiln Home Status and Navigation AC-CLI-01).
      home: "home", "home list": "home", "home set-aside": "home", "home put-back": "home", "home fetch": "home", "home exit": "home", "home keep-open": "home",
      message: "live", "take-over": "live", "request-pause": "live", "cancel-pause": "live", continue: "live", "start-build": "live", feedback: "live",
      logs: "inspect", handoff: "inspect", account: "inspect", settings: "inspect", "command-status": "inspect",
      reset: "reset",
      model: "models", "model-defaults": "models", "model-defaults set": "models", "model-defaults remember": "models", "model-defaults forget": "models", "model-defaults restore": "models", "model-defaults fallback": "models", "model-defaults mode": "models", "model-defaults one-model": "models", "model-defaults save-as-defaults": "models", "model-defaults use-defaults": "models",
    };
    for (const c of commandContracts) {
      const name = c.path.join(" ");
      const sessionHelper = name === "add-repository" || ["audit", "delivery", "preparation"].includes(c.path[0]!);
      expect(GROUPS, name).toContain(c.group);
      expect(c.group, name).toBe(sessionHelper ? "kiln-sessions" : expected[name]);
    }
    expect(Object.keys(expected).every(name => commandContracts.some(c => c.path.join(" ") === name))).toBe(true);
  });

  // AC-RESET-06: the help is the warning, before any option, and there is no confirming flag.
  it("warn in kiln reset --help that it can't be undone, what Kiln forgets and that nothing runs until Start", () => {
    const text = commandHelp(["reset"], false);
    const warning = text.slice(0, text.indexOf("--"));
    for (const part of ["This can't be undone.", "which phase it was on and each phase's result", "its sessions and their output", "stops, completion waivers and audit results", "its settings for this PRD", "its record of earlier deliveries", "nothing runs until someone opens the browser view with kiln run <PRD-path> and presses Start on the start page"]) expect(warning).toContain(part);
    expect(Object.keys(commandContracts.find(c => c.path.join(" ") === "reset")!.flags).sort()).toEqual(["command-id", "help", "json", "only-if-status-matches"]);
  });

  it("keep every command, helpers included, in the JSON help, each with its group", () => {
    const json = JSON.parse(commandHelp([], true)) as { commands: { path: string[]; group: string }[] };
    expect(json.commands.map(c => c.path.join(" "))).toEqual(commandContracts.map(c => c.path.join(" ")));
    expect(json.commands.map(c => c.path.join(" "))).toEqual(expect.arrayContaining(["add-repository", "audit submit", "delivery evidence", "preparation submit"]));
    expect(json.commands.map(c => c.group)).toEqual(commandContracts.map(c => c.group));
  });
});

describe("the commands that start a stopped phase's session (run restart AC-CARRY-04)", () => {
  it("lists carry-on and start-again after resume under Answer a stopped phase, wrapping the group onto a second line", () => {
    const answer = commandContracts.filter(c => c.group === "answer").map(c => c.path.join(" "));
    expect(answer.slice(0, 5)).toEqual(["reply", "resume", "carry-on", "start-again", "run-audit-again"]);
    expect(text).toContain("Answer a stopped phase\n  reply, resume, carry-on, start-again, run-audit-again, verify-and-advance,\n  check-again, stop-waiting, waive-and-advance, locate-repository,\n  check-for-new-phases, continue-with-phases, merge, exit, cancel-exit\n");
  });

  it("wraps names after the last comma that fits, with the two-space indent", () => {
    expect(wrapNames(["alpha", "beta"], 14)).toEqual(["  alpha, beta"]);
    expect(wrapNames(["alpha", "beta", "gamma"], 14)).toEqual(["  alpha, beta,", "  gamma"]);
  });

  it("gives each a changing command contract whose name, help and outcomes never promise to resume", () => {
    for (const name of ["carry-on", "start-again", "run-audit-again"]) {
      const contract = commandContracts.find(c => c.path.join(" ") === name)!;
      expect(contract).toMatchObject({ group: "answer", side_effect: "change", implemented: true });
      expect(contract.flags).toHaveProperty("only-if-status-matches");
      expect(contract.flags).toHaveProperty("command-id");
      const help = commandHelp([name], false);
      expect(help).toContain(`kiln ${name} <PRD-path>`);
      expect(`${contract.purpose} ${contract.result_fields["operation.outcome"]}`).not.toMatch(/resum/i);
      expect(contract.result_fields["operation.outcome"]).toContain("session_started");
    }
    const carry = commandContracts.find(c => c.path.join(" ") === "carry-on")!;
    // The reply is optional, in the same forms as kiln reply.
    expect(Object.keys(carry.flags)).toEqual(expect.arrayContaining(["message-file", "message-from-stdin", "message-reviewed"]));
    expect(carry.required_exclusive_groups).toEqual([{ at_most_one: ["message-file", "message-from-stdin"] }]);
    expect(commandHelp(["carry-on"], false)).toContain("At most one: message-file, message-from-stdin");
    const changing = ["--only-if-status-matches", "s", "--command-id", "c"];
    expect(parseCommand(["carry-on", "prd.md", ...changing]).flags["message-file"]).toBeUndefined();
    expect(() => parseCommand(["carry-on", "prd.md", ...changing, "--message-file", "reply.txt", "--message-from-stdin"])).toThrow(/At most one of --message-file, --message-from-stdin/);
    expect(Object.keys(commandContracts.find(c => c.path.join(" ") === "start-again")!.flags)).not.toContain("message-file");
  });
});

describe("what status says of an Antigravity CLI session (Kiln Antigravity CLI AC-RUN-03, AC-RUN-05)", () => {
  const status = commandContracts.find(c => c.path.join(" ") === "status")!;

  it("documents the refused actions on a stop and Antigravity CLI's notice name", () => {
    expect(status.result_fields.stop).toContain("refusedActions: [{tool, action, at}]");
    expect(status.result_fields.stop).toContain("never on a preflight's stop");
    expect(status.result_fields.compatibility).toContain("antigravity_commands");
  });
});

describe("the Model defaults commands (Kiln Model Modes AC-CLI-01)", () => {
  const contract = (name: string) => commandContracts.find(c => c.path.join(" ") === name)!;
  const saving = ["model-defaults set", "model-defaults mode", "model-defaults one-model", "model-defaults fallback", "model-defaults restore"];

  it("take one PRD as an option on the same commands, not a second set of them", () => {
    for (const name of ["model-defaults", ...saving, "model-defaults use-defaults"]) {
      expect(contract(name).flags.prd, name).toMatchObject({ value: "PRD-path" });
      expect(contract(name).usage, name).toContain("--prd <PRD-path>");
    }
    // Use my defaults here is for one PRD, so its PRD is required; the others read or change Model defaults without one.
    expect(contract("model-defaults use-defaults").required_exclusive_groups).toEqual([{ required: ["prd"] }]);
    expect(() => parseCommand(["model-defaults", "use-defaults"])).toThrow(/Required flags: --prd/);
    expect(parseCommand(["model-defaults", "restore"]).flags.prd).toBeUndefined();
  });

  it("change a settings file, not a run: a computer setting with no controller and neither safety flag", () => {
    for (const name of [...saving, "model-defaults use-defaults"]) {
      expect(contract(name), name).toMatchObject({ group: "models", side_effect: "computer_setting", implemented: true });
      expect(Object.keys(contract(name).flags), name).not.toEqual(expect.arrayContaining(["command-id", "only-if-status-matches"]));
    }
  });

  it("offer the two ways to pick models and the three fallback settings, keeping --on and --off", () => {
    // Model for each kind of work is --each-kind-of-work, with --recommended kept as its second spelling (Kiln Accounts and Usage AC-NAME-01).
    expect(contract("model-defaults mode").required_exclusive_groups).toEqual([{ exactly_one: ["each-kind-of-work", "recommended", "one-model"] }]);
    expect(() => parseCommand(["model-defaults", "mode"])).toThrow(/Exactly one of --each-kind-of-work, --recommended, --one-model/);
    expect(parseCommand(["model-defaults", "mode", "--each-kind-of-work"]).flags["each-kind-of-work"]).toBe(true);
    expect(parseCommand(["model-defaults", "mode", "--recommended"]).flags.recommended).toBe(true);
    expect(() => parseCommand(["model-defaults", "mode", "--each-kind-of-work", "--recommended"])).toThrow(/Exactly one of/);
    // The one model has a command of its own that leaves the mode as it is, so it needs the agent and the model.
    expect(contract("model-defaults one-model").required_exclusive_groups).toEqual([{ required: ["agent", "model"] }]);
    expect(() => parseCommand(["model-defaults", "one-model", "--agent", "codex"])).toThrow(/Required flags: --agent, --model/);
    expect(Object.keys(contract("model-defaults one-model").flags)).not.toEqual(expect.arrayContaining(["each-kind-of-work", "recommended", "one-model"]));
    expect(parseCommand(["model-defaults", "mode", "--one-model", "--agent", "codex", "--model", "sol", "--effort", "high"]).flags).toEqual({ "one-model": true, agent: "codex", model: "sol", effort: "high" });
    expect(contract("model-defaults fallback").required_exclusive_groups).toEqual([{ at_most_one: ["never", "at-threshold", "for-everything", "on", "off"] }]);
    expect(() => parseCommand(["model-defaults", "fallback", "--on", "--for-everything"])).toThrow(/At most one of --never, --at-threshold, --for-everything, --on, --off/);
    expect(contract("model-defaults fallback").flags.on!.source).toBe("The same as --at-threshold.");
    expect(contract("model-defaults fallback").flags.off!.source).toBe("The same as --never.");
  });

  it("say in restore's help that it turns the fallback off (SAVE-008)", () => {
    expect(commandHelp(["model-defaults", "restore"], false)).toContain("Turns the fallback off: it returns the way models are picked, the eight rows, the one model, and the fallback setting with every agent's threshold to Kiln's choices");
  });
});

describe("the home screen's commands and a run's exit choices (Kiln Home Status and Navigation AC-CLI-01, AC-CLI-02)", () => {
  const contract = (name: string) => commandContracts.find(c => c.path.join(" ") === name)!;
  const home = ["home list", "home set-aside", "home put-back", "home fetch", "home exit", "home keep-open"];

  it("give each kiln home command a home side effect: no PRD path, no controller and no command ID", () => {
    for (const name of home) {
      expect(contract(name), name).toMatchObject({ group: "home", side_effect: "home", implemented: true });
      expect(Object.keys(contract(name).flags), name).not.toContain("command-id");
      expect(contract(name).arguments.map(a => a.name), name).not.toContain("PRD-path");
      for (const code of contract(name).errors) expect(contract(name).error_meanings?.[code], `${name} ${code}`).toMatch(/^Exit [234]:/);
      const text = commandHelp(name.split(" "), false);
      expect(text, name).toContain(contract(name).usage);
      expect(text, name).toContain("the home screen of the folder the command is run in");
    }
    // `kiln home --help` lists its subcommands.
    for (const name of home) expect(commandHelp(["home"], false)).toContain(`Subcommand: kiln ${name} --help`);
    expect(contract("home set-aside").arguments).toEqual([expect.objectContaining({ name: "path", required: true })]);
  });

  it("parse kiln home exit's two modes, at most one, with the exit token optional: no home running needs none", () => {
    expect(parseCommand(["home", "exit", "--now", "--only-if-status-matches", "t"]).flags).toMatchObject({ now: true, "only-if-status-matches": "t" });
    // A running home refuses an exit without its token (src/home/home-commands.integration.test.ts); parsing alone can't know.
    expect(parseCommand(["home", "exit", "--now"]).flags).toMatchObject({ now: true });
    expect(() => parseCommand(["home", "exit", "--now", "--after-current-step", "--only-if-status-matches", "t"])).toThrow(/At most one of --after-current-step, --now/);
    expect(() => parseCommand(["home", "set-aside"])).toThrow(/Invalid arguments/);
    expect(parseCommand(["home", "list"]).contract.path).toEqual(["home", "list"]);
  });

  it("give kiln exit its two flags, at most one, and kiln cancel-exit a changing contract", () => {
    const changing = ["--only-if-status-matches", "s", "--command-id", "c"];
    expect(parseCommand(["exit", "prd", "--after-current-step", ...changing]).flags["after-current-step"]).toBe(true);
    expect(() => parseCommand(["exit", "prd", "--after-current-step", "--now", ...changing])).toThrow(/At most one of --after-current-step, --now/);
    expect(contract("exit").availability).toContain("kiln home exit");
    expect(contract("exit").error_meanings?.exit_unavailable).toMatch(/^Exit 3:/);
    expect(contract("cancel-exit")).toMatchObject({ group: "answer", side_effect: "change", usage: "kiln cancel-exit <PRD-path> [options]" });
    expect(commandHelp(["cancel-exit"], false)).toContain("Keep Kiln open");
    expect(() => parseCommand(["cancel-exit", "prd"])).toThrow(/command-id/);
  });

  it("documents and parses kiln feedback --start-build and --refinement-confirmed, mutually exclusive with --stop-again (AC-FINAL-03, AC-STAGE-05)", () => {
    const fb = contract("feedback");
    expect(Object.keys(fb.flags)).toEqual(expect.arrayContaining(["start-build", "refinement-confirmed"]));
    expect(fb.required_exclusive_groups).toContainEqual({ at_most_one: ["stop-again", "start-build"] });
    const parsed = parseCommand(["feedback", "prd", "--text", "hi", "--start-build", "--refinement-confirmed", "--only-if-status-matches", "s", "--command-id", "c"]);
    expect(parsed.flags["start-build"]).toBe(true);
    expect(parsed.flags["refinement-confirmed"]).toBe(true);
    expect(() => parseCommand(["feedback", "prd", "--text", "hi", "--stop-again", "--start-build", "--only-if-status-matches", "s", "--command-id", "c"])).toThrow(/At most one of --stop-again, --start-build/);
  });
});

describe("agent lists in command help", () => {
  // Every list of the agents in command help names every agent Kiln runs (Kiln Antigravity CLI AC-GUIDE-01).
  it("give every agent flag and usage the whole agent list, and name Antigravity CLI wherever Claude is named with Cursor, or Claude Code with Codex", () => {
    const all = AGENT_IDS.join("|");
    const agentFlags = commandContracts.flatMap(c => Object.entries(c.flags ?? {}).filter(([name]) => /(^|-)agent$/.test(name)).map(([name, flag]) => [`${c.path.join(" ")} --${name}`, flag.value] as const));
    expect(agentFlags.length).toBeGreaterThan(4);
    for (const [where, value] of agentFlags) expect(value, where).toBe(all);
    for (const c of commandContracts) for (const usage of c.usage.match(/--[\w-]*agent <[^>]*\|[^>]*>/g) ?? []) expect(usage, c.path.join(" ")).toContain(`<${all}>`);
    const strings = (value: unknown): string[] => typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
    const lists = strings(commandContracts).filter(text => text.includes("Claude") && text.includes("Cursor") || text.includes("Claude Code") && text.includes("Codex"));
    expect(lists.length).toBeGreaterThan(0);
    for (const text of lists) expect(text).toContain("Antigravity");
  });
});

describe("the final review's answers in command help (Kiln Start the Build Repositories AC-CLI-02)", () => {
  const contract = (name: string) => commandContracts.find(one => one.path.join(" ") === name)! as unknown as { errors: string[]; error_meanings: Record<string, string>; result_fields: Record<string, string>; limits: string[]; arguments: { name: string; source: string }[] };

  it("gives every refusal of a base branch, and what ended a merge permission", () => {
    const settings = contract("settings");
    expect(settings.errors).toEqual(expect.arrayContaining(["setting_fixed", "check_unavailable"]));
    expect(settings.error_meanings).toMatchObject({ setting_fixed: expect.stringMatching(/^Exit 3:/), check_unavailable: expect.stringMatching(/^Exit 4:/) });
    for (const field of ["label", "base_branch", "early_merges_stay_on"]) expect(settings.result_fields["operation.ended_by"]).toContain(field);
  });

  it("says a repository is answered for at the final review and during its feedback, not only at a stop", () => {
    const locate = contract("locate-repository");
    const said = [locate.limits.find(one => one.startsWith("Accepted "))!, locate.error_meanings.control_unavailable!, locate.arguments.find(one => one.name === "address-path")!.source];
    for (const text of said) for (const words of ["final review", "feedback", "review_repositories"]) expect(text).toContain(words);
  });
});
