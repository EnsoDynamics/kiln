// The README states the same minimums Kiln enforces (AC-AGENT-05, AC-SYNC-01), each worded as a
// minimum, and the package's engines field agrees. The minimums module is the one source.

import { readFileSync } from "node:fs";
import { SAVABLE_ROWS, SETTING_ROW_NAMES } from "./engine/setting-rows.js";
import { describe, expect, it } from "vitest";
import { displayMinimum, TOOLING_MINIMUMS, toolName, type Tool } from "./agents/tooling-minimums.js";
import { GROUPS } from "./home/place.js";
import { ANTIGRAVITY_LIMITS, ANTIGRAVITY_MINIMUM } from "./agents/antigravity-models.js";
import { GROUP_HEADINGS } from "../view/src/lib/home.js";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string; engines: { node: string } };
const tools = Object.keys(TOOLING_MINIMUMS) as Tool[];
/** "Node.js" and "Node" both name Node.js in prose. */
const spellings: Record<Tool, string> = { node: "Node(?:\\.js)?", git: "Git", claudeCode: "Claude Code", codex: "Codex", powershell: "PowerShell" };

function section(heading: string): string {
  const start = readme.indexOf(`\n## ${heading}\n`);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const end = readme.indexOf("\n## ", start + 1);
  return readme.slice(start, end < 0 ? undefined : end);
}

const guide = readFileSync(new URL("../docs/kiln-command-line-and-bot-control.md", import.meta.url), "utf8");

/** A `###` subsection of the README, up to the next heading of any level from 2 to 3. */
function subsection(heading: string): string {
  const start = readme.indexOf(`\n### ${heading}\n`);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const end = readme.slice(start + 1).search(/\n##+ /);
  return readme.slice(start, end < 0 ? undefined : start + 1 + end);
}

/** Every "<tool> <version>" in the text, with what follows it. */
function statements(text: string): { tool: Tool; version: string; after: string }[] {
  return tools.flatMap(tool => [...text.matchAll(new RegExp(`(?<![\\w-])${spellings[tool]} (\\d+\\.\\d+(?:\\.\\d+)?)(?![\\d.]*\\d)(.{0,9})`, "g"))].map(m => ({ tool, version: m[1]!, after: m[2]! })));
}

describe("the README's requirements", () => {
  it("state every minimum in the minimums module, in the requirements table", () => {
    const table = section("Requirements").split("\n").filter(line => line.startsWith("|"));
    for (const tool of tools) {
      const row = table.find(line => new RegExp(`${displayMinimum(tool).replace(/\./g, "\\.")} or later`).test(line) && new RegExp(`(?<![\\w-])${spellings[tool]}(?![\\w-])`).test(line));
      expect(row, `${toolName(tool)} ${displayMinimum(tool)} or later`).toBeDefined();
    }
  });

  it("word every stated version as the enforced minimum, or later, throughout, development instructions included", () => {
    const found = statements(readme);
    for (const tool of ["node", "git"] as Tool[]) expect(statements(section("Development")).map(s => s.tool), toolName(tool)).toContain(tool);
    expect(found.length).toBeGreaterThanOrEqual(tools.length);
    for (const { tool, version, after } of found) {
      expect(version.replace(/\.0$/, ""), `${toolName(tool)} ${version}`).toBe(displayMinimum(tool));
      expect(after, `${toolName(tool)} ${version}`).toMatch(/^ or later/);
    }
  });

  it("never call a requirement a stable-only version", () => {
    expect(section("Requirements")).not.toMatch(/\bstable\b/i);
  });

  it("state the platform support Kiln has: macOS validated, Linux and Windows best effort", () => {
    expect(section("Requirements")).toMatch(/\| Platform \| macOS is validated\. Linux and Windows are best effort/);
  });

  // AC-RUN-04: installation guidance names the tested Cursor prerequisites, the platform exercised and the controls.
  it("name Cursor's tested prerequisites and platform, and the version the release note says was tested", () => {
    const note = readFileSync(new URL("../docs/release/kiln-cursor-macos-validation.md", import.meta.url), "utf8");
    const tested = /tested with CLI `([^`]+)`/.exec(note)?.[1];
    expect(tested).toBeDefined();
    const row = section("Requirements").split("\n").find(line => line.startsWith("| An agent |"));
    expect(row).toMatch(/\[Cursor CLI\]\([^)]+\) signed in \(`agent login`\), on macOS with `tmux` on the PATH/);
    expect(row).toContain(`tested with CLI ${tested}`);
    const control = readme.split("\n").find(line => line.startsWith("- **Message or pause now.**"));
    expect(control).toMatch(/on Cursor CLI with `tmux` on your PATH, or on Antigravity CLI has a message field on its card/);
    expect(control).toMatch(/\*\*Pause now\*\*/);
    expect(readme).toContain("[Cursor CLI prerequisites and validation](docs/release/kiln-cursor-macos-validation.md)");
  });

  it("agree with the package's engines field", () => {
    expect(manifest.engines.node).toBe(`>=${TOOLING_MINIMUMS.node}`);
  });
});

// AC-NOTES-01: the 1.0.0 notes say what Kiln is, how to install it, what it requires and where to report problems.
describe("the 1.0.0 release notes", () => {
  // The 1.0.0 section of the changelog, up to the next release's heading.
  const notes = /^## \[1\.0\.0\][^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8"))?.[1] ?? "";

  it("say what Kiln is, how to install it and where to report problems", () => {
    expect(notes.trim()).not.toBe("");
    expect(notes).toContain("Kiln builds a PRD you already planned with the [Enso Method]");
    expect(notes).toContain("npm install -g @ensodynamics/kiln");
    expect(notes).toContain("https://github.com/EnsoDynamics/kiln/issues");
  });

  it("state every enforced minimum, each as a minimum", () => {
    for (const tool of tools) expect(notes, toolName(tool)).toContain(`${toolName(tool)} ${displayMinimum(tool)} or later`);
    for (const { tool, version, after } of statements(notes)) {
      expect(version.replace(/\.0$/, ""), `${toolName(tool)} ${version}`).toBe(displayMinimum(tool));
      expect(after, `${toolName(tool)} ${version}`).toMatch(/^ or later/);
    }
    expect(notes).toContain("macOS is validated. Linux and Windows are best effort.");
  });
});

// AC-GUIDE-01: the README and the command-line guide say where the tier comes from, how to change a
// phase's model and Model defaults in the browser and from a terminal, and what the usage fallback does.
describe("the guide to model tiers, Model defaults and the usage fallback", () => {
  const choosing = subsection("Choosing models");
  const fallback = subsection("The usage fallback");
  const terminal = subsection("Driving Kiln from the terminal or a bot");
  const guideModels = guide.slice(guide.indexOf("\n## Choosing models\n"));

  it("say the tier comes from the phase document's Model tier line, and a phase without one runs as standard", () => {
    expect(choosing).toContain("phase document's `**Model tier:**` line");
    expect(choosing).toMatch(/\*\*demanding\*\*, \*\*standard\*\* or \*\*mechanical\*\*/);
    expect(choosing).toContain("A phase document with no such line is **Not rated** and runs as standard.");
  });

  it("say how to change a phase's model in the browser and from a terminal", () => {
    expect(choosing).toMatch(/press \*\*Change\*\* on a phase that hasn't started/);
    expect(choosing).toContain("until you press **Use the model from the Models tab**");
    expect(terminal).toContain("`kiln model` changes a phase's model, or the Audits, Preflight or Final pull request choice, in a run underway.");
    expect(guide.indexOf("\n## Choosing models\n")).toBeGreaterThanOrEqual(0);
    expect(guideModels).toContain("kiln model <PRD-path> --phase 3 --agent codex");
    expect(guideModels).toContain("kiln model <PRD-path> --audits --use-default");
  });

  it("say how to change Model defaults in the browser and from a terminal", () => {
    expect(choosing).toContain("Press a choice to change it where it stands.");
    expect(choosing).toContain("**Open Model defaults** on the tab opens the page that holds them, with the same table and");
    expect(choosing).toContain("**Restore Kiln's defaults**");
    expect(terminal).toContain("`kiln model-defaults` prints and saves everything the Model defaults page does, for every PRD or, with `--prd`, for one");
    for (const command of ["kiln model-defaults set --row mechanical", "kiln model-defaults restore", "kiln model-defaults fallback --at-threshold --threshold 90"]) {
      expect(guideModels, command).toContain(command);
    }
  });

  it("say the fallback is never used by default, decided only at launch, and spends the other agent's account", () => {
    expect(fallback).toContain("- **Never**, the default");
    expect(fallback).toContain("It is decided only at launch, never partway through an activity");
    expect(fallback).toContain("**The fallback spends your other agent's account**");
    expect(guideModels).toContain("`--at-threshold`, the page's **Near a usage limit**, when a limit on the first choice's account reads at or above the threshold");
    expect(guideModels).toContain("The fallback spends the other agent's account.");
  });

  // Kiln Model Modes AC-GUIDE-01.
  it("say how to choose one model for everything or for one PRD, in the browser and from a terminal", () => {
    expect(choosing).toContain("- **One for everything**: every phase, both audits, the preflight, and the pull request, merge and push sessions run on one agent, model and effort that you pick");
    expect(choosing).toContain("- **By kind of work**, the default");
    expect(choosing).toContain("Each change is saved as you make it, for this PRD only, and reaches everything that hasn't started.");
    expect(guideModels).toContain("kiln model-defaults mode --one-model --agent codex --model sol --effort high");
    expect(guideModels).toContain("kiln model-defaults mode --each-kind-of-work --prd <PRD-path>");
  });

  it("say what the three fallback settings do and what For everything is for", () => {
    for (const setting of ["- **Never**", "- **Near a usage limit.**", "- **Always**"]) expect(fallback, setting).toContain(setting);
    expect(fallback).toContain("- **Never**, the default: at a usage limit the run waits and picks up again.");
    expect(fallback).toContain("- **Always**: every activity that hasn't started launches on its row's fallback without reading usage.");
    expect(fallback).toContain("This is how you keep a run off an account you want to spare");
    expect(guideModels).toContain("kiln model-defaults fallback --for-everything --prd <PRD-path>");
    expect(guideModels).toContain("`--on` and `--off` still work and mean `--at-threshold` and `--never`");
  });

  it("say that the preflight and the pull request session each have a row of their own, and the commands that change them (AC-SPLIT-04)", () => {
    expect(choosing).toContain("The preflight has a row of its own, **Preflight**");
    expect(choosing).toContain("The pull request session, and the merge and push sessions after delivery, which can mean resolving merge conflicts, have theirs, **Final pull request**.");
    expect(choosing).toContain("| Preflight | Claude Code · Opus · medium | Codex · GPT Sol · medium |");
    expect(choosing).toContain("| Final pull request, and the merge and push sessions after delivery | Claude Code · Opus · high | Codex · GPT Sol · high |");
    expect(choosing).not.toContain("Preflight and pull request");
    expect(choosing).toContain("**Change** on the Preflight row its Preflight choice, and **Change** on the Final pull request row its Final pull request choice.");
    expect(guideModels).toContain("kiln model-defaults set --row pull-request");
    expect(guideModels).toContain("its Preflight choice (`--preflight`), or its Final pull request choice (`--pull-request`)");
    expect(guideModels).toContain("`--preflight-pr`, from before the preflight and the pull request had a row each, is refused.");
    expect(guideModels).toContain("for the `demanding`, `standard`, `mechanical`, `audits`, `preflight`, `pull-request`, `requirements` or `refining-design` row; `preflight` covers the preflight, and `pull-request` the pull request session and the merge and push sessions after delivery. `preflight-pr`, the row they replaced, is refused.");
    expect(guideModels).not.toContain("`preflight-pr` covers");
    expect(guideModels).toContain("returns the mode, the eight rows,");
  });

  it("say a change is saved for every PRD or for one PRD, in the browser and from a terminal", () => {
    expect(choosing).toContain("**Save as my defaults** makes this PRD's models the ones every PRD follows, and **Go back to my defaults** drops its changes.");
    expect(choosing).toContain("A change there never reaches a PRD with models of its own.");
    expect(guideModels).toContain("without `--prd`, Model defaults, as that page does; with `--prd <PRD-path>`, that PRD only, as its **Models** tab does");
    expect(guideModels).toContain("kiln model-defaults use-defaults --prd <PRD-path>");
  });

  // Kiln Accounts and Usage AC-GUIDE-01, AC-NAME-01.
  it("describe the Accounts card, each agent's threshold and where settings are changed, under the names the pages use", () => {
    const accounts = subsection("The Accounts card");
    // The card, and what an account the run doesn't use shows.
    expect(accounts).toContain("It lists each signed-in agent account this PRD's choices name, Cursor CLI's included with its two usage pools and Antigravity CLI's with its four limits.");
    for (const tag of ["**In use now**", "**First choice**", "**Fallback 1** or **Fallback 2**", "**Used later**", "**Not used by this run**"]) expect(accounts, tag).toContain(tag);
    expect(accounts).toContain("The PRD's other choices are one line each: every limit of the account with how much of it is used, that its usage is unknown, or that it is charged separately from a subscription. **Show every limit** opens them in full, and adds a line for an account that none of the PRD's choices name");
    expect(accounts).toContain("A limit Kiln couldn't read says **Unknown**, never 0%.");
    expect(accounts).toContain("**Refresh** rereads every account's sign-in, usage and billing");
    expect(guideModels).toContain("`kiln account <PRD-path>` reports the run's accounts.");
    expect(guideModels).toContain("lists every signed-in account as the Accounts card shows it");
    // Each agent has its own threshold, set in the browser and from a terminal.
    expect(fallback).toContain("Each agent has its own threshold, a whole-number percent of a limit from 1 to 100, 95 until you change it.");
    expect(fallback).toContain("The setting has one field for each provider the table names, beside what its account reads now; a percentage is saved when you leave its field or press Enter.");
    expect(fallback).toContain("measures each choice against its own agent's threshold");
    expect(guideModels).toContain("kiln model-defaults fallback --threshold 80 --agent cursor");
    expect(guideModels).toContain("`--threshold <1..100>` sets every agent's, and with `--agent <claude_code|codex|cursor|antigravity>` only that agent's");
    // The command line guide says what Antigravity CLI needs, where it reads skills from and when Google charges outside the plan (Kiln Antigravity CLI AC-GUIDE-01).
    expect(guideModels).toContain(`Antigravity CLI needs \`agy\` ${ANTIGRAVITY_MINIMUM} or later on the PATH, signed in with \`agy login\``);
    expect(guideModels).toContain("It reads the method's skills from `.agents/skills` in the repository, `~/.agents/skills` and `~/.gemini/config/skills`");
    expect(guideModels).toContain("A Gemini API key or a Google Cloud project is billed by Google for every request");
    expect(guideModels).toContain("A personal Google account, free or on a Google AI plan, runs within the plan's limits and isn't charged outside the plan; with AI credits on");
    // The validation page says what was seen and what was simulated (Kiln Antigravity CLI AC-PROOF-03).
    const validation = readFileSync(new URL("../docs/release/kiln-antigravity-macos-validation.md", import.meta.url), "utf8");
    expect(validation).toContain("- **Pause after the activity, taking effect.** **Not observed live**");
    expect(validation).toMatch(/\| Google Cloud project \| \*\*Simulated\*\*.*The plan read on a Cloud sign-in is simulated and was never observed live \(ACCT-001\)/);
    // One PRD's models are changed on its Models tab, and Model defaults has no switch (Kiln Follow Your Run UI AC-GUIDE-01).
    expect(choosing).toContain("The **Models** tab, on the start page and the run's page, lists every kind of work in three groups");
    expect(guideModels).toContain("they are removed and the PRD follows the defaults again");
    expect(guideModels).toContain("`mode` chooses how models are picked: by kind of work (`--each-kind-of-work`; `--recommended`, its earlier spelling, still works)");
    // The old name, the Save button and the switch on a PRD's page are gone from both.
    for (const text of [readme, guide]) {
      expect(text).not.toMatch(/recommended model for each phase/i);
      expect(text).not.toMatch(/press \*\*Save\*\*|\*\*Discard\*\*|Models block|One model for this PRD|Audits line|Show and save settings for|This PRD only|Every PRD on this computer|Use my defaults here|Documents found|Phases run\b|Auto merge when done|Show usage/);
      // The reread controls the pages no longer have: the Accounts card's Refresh replaces them (AC-ACCT-06).
      // The review's Recheck the documents (Kiln Requirements Stages AC-EARLY-03) is not one of them.
      expect(text).not.toMatch(/recheck(?! the documents)|refresh (codex|cursor|agent) information/i);
    }
    expect(readme).toContain("then press Refresh in the Accounts card |");
    expect(guide).not.toContain("goes into both");
  });
});

describe("the README's guide to the requirements stages (Kiln Requirements Stages AC-GUIDE-01)", () => {
  it("says Kiln can start from source material, what it is and how to bring it in, where Kiln waits and stops, how to give feedback and how stage models are chosen", () => {
    const source = section("Starting from source material");
    expect(source).toContain("**Source material** is what a PRD is written from");
    for (const kind of ["`source-material/<name>/<name>-brief.md`", "`source-material/<name>/<name>-requirements-intake.md`", "`docs/initiatives/<name>/<name>-initiative-prds.md`"]) expect(source).toContain(kind);
    expect(source).toContain("**Bringing it in** is a conversation");
    expect(source).toContain("**The early review**");
    expect(source).toContain("**The final review**, always");
    expect(source).toContain("only **Start the build** begins it");
    expect(source).toContain("the final review lists them under **Settings → Branch**. Choose each repository’s base branch there");
    const repositories = guide.split("## Repositories at the final review")[1]!.split("\n## ")[0]!;
    expect(repositories).toContain("`review_repositories`");
    for (const example of ['locate-repository "$prd" acme/api "$HOME/code/api"', 'settings "$prd" --repository acme/api --base-branch main', 'check-again "$prd"', 'start-build "$prd"']) {
      expect(repositories).toContain(`kiln ${example} --only-if-status-matches "$token" --command-id "$id"`);
    }
    // What status says of each repository, and what its values mean (Kiln Start the Build Repositories AC-CLI-01, AC-GUIDE-01).
    const says = repositories.replace(/\s+/g, " ");
    for (const meaning of [
      "to see each repository's phases, checkout, base branch and what it needs before the build can start",
      "`review_repositories` gives the card's `line`, `checking` and `repositories`. It is null outside a final review and its feedback, or for a single repository.",
      "Use `address_path` to identify a row. A fixed base has `base_set` and `base_can_change: false`.",
      "With `base_set: null`, false means not now: Kiln is asking where the checkout is, hasn't read the origin's branches yet, or the origin has none.",
      "`needs: null` means unchecked. An empty list means nothing is needed.",
      // The command that settles each need, and what a rename does before it is run.
      "Each need gives `next_argv` and `next_command` when an answer can run.",
      "For `where`, you can first run `git_command` to clone into `clone_folder`, or supply an existing checkout. For `which`, pick a listed checkout. For `taken`, read the warning about `other_prd` and `taken_branch` before running the rename command.",
      "`taken_branch` says where the branch is and how many commits it holds that the base branch doesn't. When `renames_on_origin` is true, the command renames the branch on GitHub too, which closes any pull request open from it. Check again after making the change.",
      // When each command can be given, and how it is refused (AC-CLI-02).
      "Use a fresh status and a new ID for each instruction. Location and base choices can also change while Kiln works in feedback.",
      "A missing branch returns `invalid_input` with the available branches. An unreadable origin, or a repository Kiln hasn't read yet, returns `check_unavailable`: try again once it has. A repository whose checkout Kiln is asking about returns `control_unavailable`: answer that first.",
      "At the review itself, `check-again` also works in a single repository. Its completion means the check finished. Read status for any remaining needs.",
      // Which permission to merge a base branch ended, and where it is given again.
      "The receipt's `operation.ended` names permissions the change ended, and `operation.ended_by` the repository, its new base branch and whether early merges stay on for others. Give them again in the browser.",
      // Start the build is refused with everything the card says.
      "`start-build` doesn't wait for a clear review. While anything holds the build it is refused with `control_unavailable`, and when the check it makes itself finds something, its receipt fails. In a PRD in several repositories the reason gives every sentence the start card lists: each need, failed checks, documents that changed since their review, what holds the models, and a check still running. Settle those, then send a new instruction.",
      "If the branch or its worktree changed, read the reason in status. Once you are sure it is safe, use a new `start-build` instruction to go ahead. If setup stopped partway, fix the reported problem first.",
    ]) expect(says).toContain(meaning);
    expect(source).toContain("**Giving feedback.** Say it whenever it comes to mind");
    expect(source).toContain("**A PRD started by hand** continues from where it stands.");
    expect(section("Quick start")).toContain("kiln run source-material/<name>");
    const models = readme.slice(readme.indexOf("### Choosing models"), readme.indexOf("### The usage fallback"));
    expect(models).toContain("| Requirements stages, and the sessions that read the plan and apply feedback | Claude Code · Fable · high | Codex · GPT Astra · high |");
    expect(models).toContain("| Refining the design | Claude Code · Opus · high | Codex · GPT Sol · extra high |");
    expect(models).toContain("**Change one requirements stage.**");
  });

  it("no longer says Kiln starts only where planning ends, and the agent instructions no longer say it drives only the implementation half", () => {
    expect(readme).not.toContain("starts where planning ends");
    const agents = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");
    expect(agents).not.toContain("drives the implementation half");
    expect(agents).toContain("the requirements stages, then the implementation");
  });
});

describe("the README's guide to the home screen (Kiln Home Status and Navigation AC-GUIDE-01)", () => {
  const start = section("Quick start");

  it("describes the groups in the order the home screen shows them", () => {
    // The headings and their order are the home screen's own.
    const groups = GROUPS.map(group => start.indexOf(`| **${GROUP_HEADINGS[group]}** |`));
    expect(groups).toHaveLength(7);
    expect(groups.every(at => at >= 0)).toBe(true);
    expect(groups).toEqual([...groups].sort((a, b) => a - b));
  });

  it("says a run opens in the same tab with All work to return, and describes Set aside and Exit Kiln from the header", () => {
    expect(start).toContain("**Open**, or **Review and start** on source material, shows the run in the same tab.");
    expect(start).toContain("**All work** at the top of the start page and the run's page returns to the home screen; a session's page has **Back to the run** there instead");
    expect(start).toContain("**Set aside** moves a line under Needs you, Idle, Ready to start or Not ready yet to the Set aside group");
    expect(start).toContain("**Put back** returns it");
    expect(start).toContain("**Exit Kiln** is in the header of every page.");
    for (const choice of ["**Exit after the current step**", "**Exit now**", "**Keep Kiln open**"]) expect(start).toContain(choice);
  });

  it("no longer mentions Review and continue or the spending card", () => {
    expect(readme).not.toContain("Review and continue");
    expect(readme).not.toMatch(/spending card|Spending for this execution|Recheck spending|spending review/i);
    // Nor a run opening in a Kiln or tab of its own.
    expect(readme).not.toContain("in a Kiln of its own");
  });
});

describe("the guides to the home line as built (Kiln Home Next Step AC-GUIDE-01)", () => {
  const flat = (text: string) => text.replace(/\s+/g, " ");
  const cli = readFileSync(new URL("../docs/kiln-command-line-and-bot-control.md", import.meta.url), "utf8");
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  const between = (text: string, from: string, to: RegExp) => {
    const start = text.indexOf(from);
    expect(start, from).toBeGreaterThanOrEqual(0);
    const rest = text.slice(start + from.length);
    const end = rest.search(to);
    return flat(end < 0 ? rest : rest.slice(0, end));
  };
  const guides = {
    readme: flat(section("Quick start")),
    cli: between(cli, "\n## The home screen from a terminal\n", /\n## /),
    // The entry shipped in 1.6.0, so it is read from that release's section, where it stays once later releases are prepared.
    changelog: between(changelog, "\n## [1.6.0] - ", /\n## \[/),
  };
  const STAGES = ["Source material", "PRD", "Technical design", "Review & plan", "Build", "Audits", "Merge"];

  // What More opens and the Finished line's words were replaced in part by Kiln Home Find Your Work AC-GUIDE-01, checked below.
  it("the README leads each line with its next step, names the seven stages in order and links the pull request on a Finished line", () => {
    const text = guides.readme;
    expect(text).toContain("Each unfinished line leads with its next step: the skill the next session runs and the step in plain words");
    expect(text).toContain("a track runs from **Source material** to **Merge**, with **PRD**, **Technical design**, **Review & plan**, **Build** and **Audits** between");
    expect(text).toContain("When a link is available, it points to the pull request, merge or commit that brought it there");
  });

  it("the command-line guide gives each line's next_step, its track by the seven stages in order, and a Finished line's pull request with its url", () => {
    const text = guides.cli;
    expect(text).toContain("`next_step` (its lead, the skill where it has one, the step in plain words");
    expect(text).toContain(`\`track\` (the seven stages in order: ${STAGES.slice(0, -1).join(", ")} and Merge`);
    expect(text).toContain("and its `landing`: the pull request, merge or commit that brought it to the shared branch, with its `url`");
  });

  it("the changelog's 1.6.0 entry gives the next step, the seven stages in order, what More opens and the Finished line's pull request link", () => {
    const text = guides.changelog;
    expect(text).toContain("Each unfinished line leads with its next step");
    expect(text).toContain("a track runs from Source material to Merge, with PRD, Technical design, Review & plan, Build and Audits between");
    expect(text).toContain("with More to read the rest and see the line's branch, documents folder and last change");
    expect(text).toContain("links the pull request that brought it there");
  });

  it("none still describes the line as it was: five steps, the old stage names, or a sentence", () => {
    for (const [name, text] of Object.entries(guides)) {
      expect(text, name).not.toMatch(/five[- ]step|\bsentence\b/i);
      expect(text, name).not.toMatch(/\bSource, PRD, Design, Plan\b/);
    }
  });
});

describe("the guides to a source-material folder Kiln can't start from (Kiln Home Unrecognized Source Folders AC-GUIDE-01)", () => {
  const flat = (text: string) => text.replace(/\s+/g, " ");
  const cli = flat(readFileSync(new URL("../docs/kiln-command-line-and-bot-control.md", import.meta.url), "utf8"));
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  // The entry shipped in 1.6.0, so it is read from that release's section, where it stays once later releases are prepared.
  const released = flat(changelog.slice(changelog.indexOf("\n## [1.6.0] - "), changelog.indexOf("\n## [", changelog.indexOf("\n## [1.6.0] - ") + 1)));

  it("the README lists such a folder under Not ready yet with See what to fix, leaves only feedback off, and no longer says other folders are not listed", () => {
    const text = flat(section("Starting from source material"));
    expect(text).toContain("A folder under `source-material/` holding neither a brief nor an intake record by those names, and not feedback, is listed under **Not ready yet** with **See what to fix**");
    expect(text).toContain("Feedback folders, such as `source-material/acme-feedback-2026-11-03/`, `source-material/discovery-findings-2026-12-04/` or a folder a document under `docs/` names, are not listed.");
    expect(flat(readme)).not.toMatch(/Other folders under `source-material\/`[^.]*are not listed/);
  });

  it("the command-line guide gives the line under not_ready with track null, and the changelog's 1.6.0 entry describes the line and its panel", () => {
    expect(cli).toContain("is listed under `not_ready` with its `summary`");
    expect(cli).toContain("and `track` set to `null`");
    expect(released).toContain("under Not ready yet instead of skipping it");
    expect(released).toContain("**See what to fix** opens a panel under it with the folder's files");
    expect(released).toContain("Feedback folders stay off the home screen, and **Bring in something new** now says so.");
  });
});

describe("the guides to Why is this here? (Kiln Home Why Is This Here AC-GUIDE-01)", () => {
  const flat = (text: string) => text.replace(/\s+/g, " ");
  // The entry shipped in 1.6.0, so it is read from that release's section, where it stays once later releases are prepared.
  const changelog = flat(readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8").split("\n## [1.6.0] - ")[1]!.split(/\n## \[/)[0]!);
  const guides = { readme: flat(section("Quick start")), changelog };

  // Catches a guide that leaves out which groups have the button, what the panel says, or what the prompt asks of an agent.
  it("each says which groups have the button, what the panel says, and what the prompt asks an agent to do", () => {
    for (const [name, text] of Object.entries(guides)) {
      expect(text, name).toContain("**Why is this here?**");
      expect(text, name).toMatch(/under Idle, Ready to start and Not ready yet/);
      expect(text, name).toMatch(/says why (?:the line is|Kiln put it) in that group, lists the facts Kiln read for it/);
      expect(text, name).toMatch(/the documents, the git history and every branch/);
      expect(text, name).toMatch(/where the work really stands/);
      expect(text, name).toMatch(/changing nothing until you agree/);
    }
  });
});

describe("the guides to Antigravity CLI (Kiln Antigravity CLI AC-GUIDE-01)", () => {
  const FOLDERS = "`.agents/skills` in the repository, `~/.agents/skills` and `~/.gemini/config/skills`";

  it("say in the README which version it needs, how to sign in and which folders it reads skills from", () => {
    const requirements = section("Requirements");
    expect(requirements).toContain(`Antigravity CLI ${ANTIGRAVITY_MINIMUM} or later, signed in (\`agy login\`)`);
    expect(readme).toContain(`Antigravity CLI reads skills from ${FOLDERS}.`);
    expect(readme).toContain("Kiln checks Antigravity's own `/skills` list before Start");
    expect(readme).toContain("| Claude, Codex, Cursor or Antigravity sign-in fails | `claude auth login`, `codex login`, `agent login` or `agy login`, then press Refresh in the Accounts card |");
  });

  it("say in both guides which controls it supports", () => {
    expect(readme).toContain("or on Antigravity CLI has a message field on its card and on its session's page");
    expect(readme).toContain("Antigravity takes one at a time, holding the next until the one before reads Received.");
    expect(readme).toContain("On Antigravity CLI, a command the agent left running in the background is stopped at the release, and the paused card names it. You can cancel before release. Once paused, press **Resume** or open the same conversation in your terminal.");
    expect(guide).toContain("For a running Claude Code, Cursor CLI or Antigravity CLI phase or audit, `kiln message <PRD-path>` sends exact text");
    expect(guide).toContain("Its paused card gives one command, `cd <worktree> && agy --conversation <id> --model <model with effort>`");
    expect(guide).toContain("Kiln won't resume the conversation while it sees it open in a terminal");
  });

  it("say in both guides how its two pairs of limits work", () => {
    const [gemini5h, geminiWeekly, other5h, otherWeekly] = ANTIGRAVITY_LIMITS.map(limit => limit.label);
    expect(readme).toContain(`Antigravity CLI has two pairs of limits. Its Gemini models share **${gemini5h}** and **${geminiWeekly}**; its Claude and GPT models share **${other5h}** and **${otherWeekly}**.`);
    expect(readme).toContain("Using up one pair leaves the other untouched, and only the pair of the model an activity runs on decides whether it starts on its fallback or waits");
    expect(guide).toContain(`Antigravity CLI's four are named for their window and the models they cover: \`${gemini5h}\`, \`${geminiWeekly}\`, \`${other5h}\` and \`${otherWeekly}\`, and only the pair of the chosen model counts`);
    expect(guide).toContain("with `group` naming the pair of limits it draws on (`gemini`, or `claude_gpt` for Claude and GPT models)");
  });

  it("say in the README when Google charges outside the plan", () => {
    expect(readme).toContain("A personal Google account, free or on a Google AI plan, is used without asking: its limits come with the plan.");
    expect(readme).toContain("With AI credits on, which is your own setting in Antigravity, a session that uses up a limit goes on spending the plan's prepaid credits");
    expect(readme).toContain("A Gemini API key or a Google Cloud project has no plan behind it, and Google bills every request. Kiln shows the warning and asks");
  });

  it("name Antigravity CLI in every list of the agents Kiln supports, in both guides", () => {
    // A sentence or table row that names Claude Code beside Cursor, or the agent IDs, is a list of Kiln's agents.
    for (const [name, text] of [["README", readme], ["command line guide", guide]] as const) {
      const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z`*(|])|\n/);
      const lists = sentences.filter(one => /Claude Code/.test(one) && /Cursor/.test(one) || /claude_code\|codex\|cursor/.test(one));
      expect(lists.length, name).toBeGreaterThan(1);
      for (const one of lists) expect(one, `${name}: ${one.slice(0, 120)}`).toMatch(/Antigravity|antigravity/);
    }
  });
});

describe("the guides to finding work and where Kiln is running (Kiln Home Find Your Work AC-GUIDE-01)", () => {
  const flat = (text: string) => text.replace(/\s+/g, " ");
  const readmeText = flat(section("Quick start"));
  const cli = flat(readFileSync(new URL("../docs/kiln-command-line-and-bot-control.md", import.meta.url), "utf8"));
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  // The entry shipped in 1.7.1, so it is read from that release's section, where it stays once later releases are prepared.
  const released = changelog.slice(changelog.indexOf("\n## [1.7.1] - "), changelog.indexOf("\n## [", changelog.indexOf("\n## [1.7.1] - ") + 1));

  it("the README describes search, Recently changed, the facts on each line, More for a long summary only, the one-row Finished line, the progress line, the tab's title, the Ctrl+C question and where the page says it runs from", () => {
    for (const words of ["A search field under the heading narrows the whole list as you type, Finished and Set aside included",
      "**Recently changed**, directly under Needs you", "every line outside Finished shows its **Branch**, the folder its **Documents** are in, and when it **Last changed**",
      "**More** shows only where it is cut", "Finished is one row a line", "one progress line at the top of the page says how far it has got",
      "names the tab of the terminal it runs in, as in `Kiln · acme · 2 working`", "**Ctrl+C in the home screen's terminal** asks first",
      "Pressing Ctrl+C again within 10 seconds stops the home screen", "if it would interrupt the same runs",
      "its page's header says which folder it runs from and when it started"]) expect(readmeText).toContain(words);
    expect(readmeText).toContain("includes its main button when the line offers one");
    expect(readmeText).toContain("With a repository chosen, search covers only that repository's lines");
    expect(readmeText).toMatch(/\*\*Finished\*\* \| .*a plan cancelled in full before any phase was built/);
    expect(readmeText).toContain("the shared branch where the build or full cancellation landed, with the date when Kiln can find it");
    expect(readmeText).toContain("includes runs that are working or whose state Kiln can't read");
    const update = flat(section("Update"));
    expect(update).toContain("if any run it started is working or has a state Kiln can't read");
    expect(update).toContain("Press Ctrl+C again within 10 seconds while it would interrupt the same runs");
  });

  it("the command-line guide describes the home screens kiln status lists and the null track", () => {
    expect(cli).toContain("`kiln status` with no PRD named, from any folder, also lists every home screen you have running, under `home_screens`");
    expect(cli).toContain("`interrupts`, each run a Ctrl+C in its terminal would interrupt");
    expect(cli).toContain("`interrupts: []` when none of the runs it started is working or has an unreadable state");
    expect(cli).toContain("and its interrupt list if that version provides one");
    expect(cli).toContain("gives an unreadable reply");
    expect(cli).toContain("`pid` and `since` are in the full answer printed after the lead and in `--json`");
    expect(cli).toContain("A home screen is asked even where Kiln can't check whether its process is running");
    expect(cli).toContain("`null` for source material under `ready` or `not_ready`");
  });

  it("the changelog's 1.7.1 section has entries for these, with a highlight", () => {
    const highlights = released.slice(released.indexOf("### Highlights"), released.indexOf("\n### ", released.indexOf("### Highlights") + 1));
    expect(highlights).toContain("type to search the whole list");
    expect(flat(highlights)).toContain("with their next step and the line's main button");
    expect(flat(highlights)).toContain("Ctrl+C in the home screen's terminal on macOS and Linux asks before interrupting work or a run whose state Kiln can't read.");
    expect(flat(highlights)).toContain("A second press within 10 seconds confirms the same set of runs");
    for (const words of ["A search field on the home screen", "**Recently changed**", "One progress line", "names its terminal tab", "`kiln status` with no PRD named lists every home screen", "asks first", "A Finished line is one row", "`track` as `null`"]) expect(released).toContain(words);
    expect(flat(released)).toContain("matches repository names in a folder of repositories when none is selected");
    expect(flat(released)).toContain("its main button when the line offers one");
    expect(flat(released)).toContain("its build or full cancellation landed");
    expect(flat(released)).toContain("reports unreadable replies alongside the other screens");
    expect(flat(released)).toContain("A second within 10 seconds stops them if it would interrupt the same runs");
    // The facts on each line, More only where the summary is cut, and the header saying where the home runs from.
    expect(flat(released)).toContain("Every unfinished line on the home screen shows its branch, documents folder and last change without **More**");
    expect(flat(released)).toContain("**More** shows only where the summary is cut");
    expect(flat(released)).toContain("its page's header says which folder it runs from and since when");
  });

  // Read in full, in any wording: More followed in the same clause by the branch, folder or last change (the guides' own "without
  // **More**" puts those before it, and the command-line guide's "(how it was built, which the page no longer shows" says it is gone).
  it("none still says More shows a line's branch, folder and last change, or that a Finished line on the page says how it was built", () => {
    for (const [name, text] of Object.entries({ readme: flat(readme), cli, released: flat(released) })) {
      expect(text, name).not.toMatch(/\bMore\b(?:\*\*)?[^.()]*?\b(?:branch|folder|last chang)/);
      expect(text, name).not.toMatch(/\b(?:says|shows|tells|with) how (?:it|the line|the work) was built/i);
      expect(text, name).not.toMatch(/\bFinished line[^.]*?\b(?:built in \d|built in phases|built in one|phases built)/i);
    }
  });
});

// Kiln Follow Your Run UI AC-GUIDE-01.
describe("the guides on the new pages", () => {
  const settings = section("Quick start");
  it("the README names the start page's tabs, the run's page and what the person's defaults hold and don't", () => {
    expect(settings).toContain("opens the **start page**. Its **Plan**, **Models** and **Settings** tabs");
    expect(settings).toContain("from **Requirements** through **Phases** and **Audits** to **Merge**");
    expect(settings).toContain("**Save as my defaults** makes this PRD's settings the ones new PRDs start with. **Go back to my defaults** returns the rows that can still change.");
    for (const row of SAVABLE_ROWS) expect(settings, row).toContain(`**${SETTING_ROW_NAMES[row]}**`);
    expect(settings).toContain("**Final pull request** starts at **Wait for me**, **Extra steps in each phase** with all three on, and **Allow early merges** off.");
  });

  it("both name the buttons and fields the pages have", () => {
    expect(readme).toContain("with the reason behind the tier's own button");
    expect(readme).toContain("The setting has one field for each provider the table names");
    expect(readme).toContain("every limit of the account with how much of it is used");
    expect(readme).toContain("Each of the three keeps that choice until you press **Use the model from the Models tab** there or pick a first choice for the same row on the Models tab.");
    expect(guide).toContain("Some saves with `--prd` need the PRD's running Kiln");
    expect(guide).toContain("presses **Start the requirements**, **Continue the requirements** or **Start the build**");
  });

  it("the README keeps the list of what Kiln may do with a person's code", () => {
    const may = subsection("What Kiln may do with your code");
    for (const one of ["- **Commit and push to feature branches**", "- **Merge the final pull request** when you press **Merge with Claude**", "- **Merge it by itself**, only with **Final pull request** set to **Merge automatically**", "- **Merge during the build**, only with **Allow early merges** on", "- **Push the PRD's documents to its base branch**, only when you press **Continue**"]) expect(may, one).toContain(one);
    expect(may).toContain("Required checks and reviews still apply to every merge. Other branches, separate release workflows and destructive actions stay unauthorized.");
  });

  it("the README and the command line guide name the new commands and what kiln status adds", () => {
    const terminal = subsection("Driving Kiln from the terminal or a bot");
    for (const text of [terminal, guide.replace(/\s+/g, " ")]) for (const command of ["--save-as-defaults", "--back-to-defaults", "kiln model-defaults save-as-defaults --prd"]) expect(text, command).toContain(command);
    expect(guide).toContain("`kiln resume <PRD-path> --all`"); expect(terminal).toMatch(/`kiln resume[^`]* --all`/);
    expect(terminal).toContain("what GitHub last said of each pull request");
    for (const field of ["`terminal_command`", "`reopens`", "`starts_new`", "`signs_in`", "`terminal_command_reason`", "`after_delivery.pullRequests[].github`"]) expect(guide, field).toContain(field);
  });

  it("say where an account's email stands, what a ChatGPT plan is called, where \"up to 2 at once\" is, and when the limits are refused", () => {
    expect(readme).toContain("The account's email stands at the top of its entry in the Accounts card, and a confirmed subscription says **Claude subscription.**");
    expect(readme).toContain("Kiln shows the reported account email and plan, and **ChatGPT plan.**");
    expect(readme).not.toMatch(/ChatGPT account\*\*|email directly below/);
    const flat = guide.replace(/\s+/g, " ");
    expect(flat).toContain("with \"up to 2 at once\", which the page shows on the button over the phases' cards");
    expect(flat).toContain("Once the pull request's session has started, a change is refused; the limits can change again when the finished run offers new phases");
    expect(flat).toContain("Once the pull request's session has started they are refused, until the finished run offers new phases.");
  });
});
