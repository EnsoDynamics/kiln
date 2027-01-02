// Documents found rendered to HTML from the mockup's sample data (docs/design/mockups/
// kiln-screen-documents-found.html): its copy, structure and the classes that carry its colors.

import { describe, expect, it } from "vitest";
import { documentsFoundRepositoriesSnapshot, documentsFoundSnapshot, findRepositoriesSnapshot, needsYouMessageSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { planRow, settingRow, startButton, startCardOf, tabOf } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const config = { token: "t", base: "/customer-returns" };
/** The rendered markup, without Svelte's hydration comments. */
const html = (snapshot = documentsFoundSnapshot(), connected = true) => renderPage({ snapshot, config, connected }).body.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("Documents found", () => {
  it("labels the repository and the PRD folder above the feature name, the page's one h1 (AC-LOOK-02, AC-LOOK-05)", () => {
    const page = html();
    expect(text(page)).toContain("Repository acme-shop PRD folder docs/prds/customer-returns/ Branch feature/customer-returns Customer returns Not started Starting from Finished documents, 5 phases planned Overall progress for this PRD Not started yet");
    expect(page.match(/<h1/g)).toHaveLength(1);
  });

  it("sums up on the start card what Kiln checked and counted, with the phases on the plan (Kiln Follow Your Run UI AC-START-06)", () => {
    const page = html();
    expect(text(page)).toContain("1 Return intake Summary Next 2 Refund routing Summary Split into 2a, 2b Split 2a Card refunds Summary Planned 2b Store credit Summary Planned 3 Returns dashboard Summary Planned 4 Restock check-in Summary Planned");
    expect(text(startCardOf(page))).toBe("Ready to build? Look over the models and settings first. Models Change models Your defaults for each kind of work Settings Change settings One phase at a time Max 4 delivery and 4 test audit loops Waits for you at the final pull request Documents Every check passed. 14 criteria, 5 phases, 2 open assumptions Show the documents These documents have been through requirements refinement Start the build Confirm the refinement to start.");
    // The link for the open tab keeps its room and isn't shown, so nothing else on the card moves (AC-START-04).
    expect(page).toMatch(/<a class="link[^"]* here" aria-hidden="true" tabindex="-1" data-opens="models"/);
  });

  it("keeps each phase's number in its circle and its title word for word, marking a closed one in green (AC-LOOK-03, UI-010 item 12)", () => {
    const base = documentsFoundSnapshot();
    const plan = { ...base.documents!.plan!, closedCount: 1, phases: base.documents!.plan!.phases.map((phase) => (phase.id === "1" ? { ...phase, closed: true } : phase)) };
    const page = html(documentsFoundSnapshot({ documents: { plan } }));
    expect(text(planRow(page, "1"))).toBe("1 Return intake Summary Done before Kiln");
    expect(planRow(page, "1")).toMatch(/<span class="circle mono done[^"]*">1<\/span>/);
    expect(text(planRow(page, "2"))).toMatch(/^2 Refund routing /);
    expect(text(startCardOf(page))).toContain("1 of 5 phases is already built. The build starts with phase 2a.");
  });

  it("shows the branch settings and the account (AC-START-06; Kiln Follow Your Run UI AC-SETTINGS-01)", () => {
    const page = html();
    const branch = settingRow(page, "branch");
    expect(branch).toMatch(/<input id="[^"]*-worktree"[^>]*value="~\/devel\/acme-shop-kiln\/customer-returns"/);
    expect(branch).toMatch(/<input id="[^"]*-branch"[^>]*value="feature\/customer-returns"/);
    expect(branch).toMatch(/<option value="develop"[^>]*>develop<\/option><option value="main"[^>]*>main<\/option>/);
    // What the row does when the run starts, whatever is chosen (Kiln Follow Your Run UI AC-SETTINGS-01).
    const says = (snapshot: ReturnType<typeof documentsFoundSnapshot>) => text(settingRow(html(snapshot), "branch"));
    const parallel = { phasesRun: { choice: "in_parallel" as const, atMost: 2 as const } };
    expect(says(documentsFoundSnapshot())).toContain("One worktree and one branch for the whole PRD. Every phase works here in turn.");
    expect(says(documentsFoundSnapshot({ settings: parallel }))).toContain("The PRD has its own worktree and feature branch.");
    const several = documentsFoundRepositoriesSnapshot();
    Object.assign(several.settings, parallel);
    expect(says(several)).toContain("Holds a worktree of each repository, all on the feature branch.");
    expect(says(several)).not.toContain("Every phase works here in turn");
    expect(says(documentsFoundRepositoriesSnapshot())).toContain("Holds a worktree of each repository, all on the feature branch. Every phase works here in turn.");
    const words = text(page);
    // The account is the Accounts card's entry, not a line under the models (Kiln Accounts and Usage AC-ACCT-01).
    expect(words).toMatch(/Accounts · % used Read [^]*? Refresh Claude Code First choice alex@acme-shop\.dev · Max plan · Claude subscription\. Details 5-hour 13% Weekly 22% Weekly · Fable 0%/);
    expect(words).not.toMatch(/Used: 5-hour|Refresh agent information/);
    expect(text(tabOf(page, "models"))).toContain("Listed models do not guarantee account access.");
  });

  it("doesn't list what starting lets Kiln do, whatever is chosen, nor does the page of a stop (Kiln Follow Your Run UI AC-START-05)", () => {
    const deployments = { developmentDeployments: { enabled: true, targets: [] } };
    for (const snapshot of [documentsFoundSnapshot(), documentsFoundSnapshot({ settings: { ...deployments, autoMerge: { on: true } } }), documentsFoundRepositoriesSnapshot(), needsYouMessageSnapshot()]) expect(text(html(snapshot))).not.toMatch(/lets Kiln|Never deploy|Merge the delivery’s|Sessions can add a repository|Commit and push to/);
  });

  it("asks the person to confirm the refinement, and the button waits for it (AC-START-05)", () => {
    const card = startCardOf(html());
    expect(card).toMatch(/<label class="refined[^"]*"><input type="checkbox"(?![^>]*(?:checked|disabled))[^>]*>.*These documents have been through requirements refinement/);
    expect(startButton(card)).toMatch(/ disabled[^>]*>Start the build$/);
  });

  it("shows each field message under its field in amber, and what git said on the start card", () => {
    const snapshot = documentsFoundSnapshot({
      settings: {
        fieldErrors: { worktreePath: "That folder already exists and isn’t empty. Choose a new one.", baseBranch: "develop isn’t on origin." },
        models: { ...documentsFoundSnapshot().settings.models, problem: "Opus 5.5 can’t run unattended on this account; it needs auto mode." },
        keepAwakeError: "Can’t keep this computer awake: systemd-inhibit isn’t available.",
      },
      documents: { startError: "Couldn’t set up the worktree: fatal: could not create directory" },
    });
    snapshot.agents[0]!.modelListError = "Couldn’t load Claude Code’s models: timed out";
    const page = html(snapshot);
    for (const message of [
      "That folder already exists and isn’t empty. Choose a new one.",
      "develop isn’t on origin.",
      "Opus 5.5 can’t run unattended on this account; it needs auto mode.",
      "Couldn’t load Claude Code’s models: timed out",
    ]) {
      expect(page).toMatch(new RegExp(`<(?:span|p) class="message[^"]*"(?: role="alert")?>${message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</(?:span|p)>`));
    }
    expect(settingRow(page, "keep_awake")).toMatch(/<p class="problem[^"]*" role="alert">Can’t keep this computer awake: systemd-inhibit isn’t available\.<\/p>/);
  });

  it("says why a setup failed on the start card (run restart AC-FROM-06)", () => {
    const page = html(documentsFoundSnapshot({ documents: { startError: "Couldn’t set up the worktree: fatal: could not create directory" } }));
    expect(text(/<div class="box[^"]*" role="alert" data-refused[^>]*>[\s\S]*?<\/div>/.exec(startCardOf(page))![0])).toBe("Kiln didn’t start Couldn’t set up the worktree: fatal: could not create directory");
    expect(page).not.toContain("data-paused");
  });

  it("names a failed start check on the start card with Check again, and the button can't be pressed (Kiln Follow Your Run UI AC-START-07)", () => {
    const failed = "The checkout ~/acme-shop has uncommitted changes in 1 file: notes.txt";
    const page = html(documentsFoundSnapshot({ documents: { checksFailed: true, checks: [{ name: "Every phase cites its criteria", passed: true }, { name: failed, passed: false, text: failed }] } }));
    expect(text(startCardOf(page))).toContain(`Kiln can’t start from these yet ${failed}. Check again 14 criteria, 5 phases`);
    expect(text(page)).not.toContain("Every check passed");
    expect(startButton(page)).toMatch(/ disabled[^>]*>Start the build$/);
  });

  it("draws no box while nothing needs fixing", () => {
    expect(startCardOf(html())).not.toContain('class="box');
    expect(text(html())).toContain("Confirm the refinement to start.");
  });

  it("says in the Accounts card why a needed agent can't be used, in place of its account and usage", () => {
    const snapshot = documentsFoundSnapshot();
    snapshot.accounts.entries = [{ id: "claude_code:", agentId: "claude_code", agent: "Claude Code", tag: "first_choice", shown: "in_use", usage: "none", limits: [], problem: "Not signed in to Claude Code. Run `claude auth login`." }];
    const page = html(snapshot);
    expect(text(page)).toContain("Claude Code First choice Not signed in to Claude Code. Run claude auth login .");
    // The command is drawn as code, not with its backticks (UI-010 item 7).
    expect(page).toMatch(/Run <span class="code-inline">claude auth login<\/span>\./);
  });

});

describe("Documents found across repositories (multi-repo AC-REPO-03, AC-SPACE-01, AC-PRS-04)", () => {
  it("names each phase's repositories", () => {
    const words = text(html(documentsFoundRepositoriesSnapshot()));
    expect(words).toContain("2 Refund routing Summary Split into 2a, 2b In returns-api Split 2a Card refunds Summary In returns-api Planned 2b Store credit Summary In returns-api, storefront Planned 3 Returns dashboard Summary In storefront Planned");
  });

  it("asks for the workspace folder, one feature branch, and a base for each repository, the PRD's marked", () => {
    const page = html(documentsFoundRepositoriesSnapshot());
    expect(page).toMatch(/<input id="[^"]*-folder"[^>]*value="~\/devel\/acme\/\.worktrees\/customer-returns\/"/);
    expect(page).not.toMatch(/id="[^"]*-worktree"/);
    expect(page).toMatch(/<select id="[^"]*-base-product"[^>]*>[\s\S]*?<option value="main"[^>]*>main<\/option><\/select>/);
    expect(page).toMatch(/<select id="[^"]*-base-returns-api"[^>]*>[\s\S]*?<option value="develop"[^>]*>develop<\/option><option value="main"[^>]*>main<\/option><\/select>/);
    const words = text(page);
    expect(words).toContain("Feature branch Used in every repository. Branch from, and merge into, in each repository product Holds the PRD main acme/product · ~/devel/acme/product returns-api Phases 1, 2a, 2b and 4 develop main acme/returns-api · ~/devel/acme/returns-api storefront Phases 2b and 3 develop main acme/storefront · ~/devel/acme/storefront");
    expect(words).toContain(`Sessions follow each repository’s CLAUDE.md, but not its .claude/settings.json or hooks.`);
  });

  it("shows each repository's base message under its row, and the workspace folder's under its field", () => {
    const snapshot = documentsFoundRepositoriesSnapshot();
    snapshot.settings.fieldErrors = { workspaceFolder: "That folder is inside a checkout of returns-api. Choose one outside it." };
    snapshot.repositories[2] = { ...snapshot.repositories[2]!, fieldErrors: { baseBranch: "Couldn’t reach origin: timed out" } };
    const page = html(snapshot);
    expect(page).toMatch(/<input id="[^"]*-folder"[^>]*\/?>\s*<span class="message[^"]*" role="alert">That folder is inside a checkout of returns-api\. Choose one outside it\.<\/span>/);
    expect(page).toMatch(/<li data-repository="storefront"(?:(?!<\/li>)[\s\S])*<span class="message[^"]*" role="alert">Couldn’t reach origin: timed out<\/span>/);
  });

  it("shows what a partly failed Start set up as fixed, and leaves a repository not yet set up editable", () => {
    const snapshot = documentsFoundRepositoriesSnapshot();
    snapshot.settings.fixed = { workspaceFolder: true, featureBranch: true, worktreePath: true };
    snapshot.repositories = snapshot.repositories.map((row) => (row.name === "storefront" ? row : { ...row, fixed: true }));
    const page = html(snapshot);
    // Each is the text it was fixed at, in its field's place.
    for (const id of ["folder", "branch", "base-product", "base-returns-api"]) expect(page).toMatch(new RegExp(`<span class="value mono[^"]*" id="[^"]*-${id}"`));
    expect(page).toMatch(/<select id="[^"]*-base-storefront"(?![^>]* disabled)/);
  });

  it("asks a one-repository PRD for a worktree, without the CLAUDE.md line (multi-repo AC-SPACE-03)", () => {
    const words = text(html());
    expect(words).toContain("Branch from, and merge into develop main One worktree and one branch for the whole PRD. Every phase works here in turn.");
    expect(words).not.toContain("CLAUDE.md");
    expect(words).not.toContain("Workspace folder");
  });
});

describe("Documents found finding repositories anywhere (docs/changes/kiln-find-repositories-anywhere/mockups/kiln-find-repositories-anywhere.html, states 1 to 4)", () => {
  const words = (state: 1 | 2 | 3 | 4) => text(html(findRepositoriesSnapshot(state)));

  it("state 1: each row shows its address path and the folder its checkout is in, and every check passed (AC-SEE-01)", () => {
    const page = words(1);
    expect(page).toContain("Every check passed.");
    expect(page).toContain("product Holds the PRD main acme/product · ~/code/acme/product returns-api Phases 1, 2a, 2b and 4 develop main acme/returns-api · ~/code/acme/returns-api storefront Phases 2b and 3 develop main acme-labs/storefront · ~/code/acme-labs/storefront");
    expect(page).not.toContain("You told Kiln where this is");
    expect(page).toContain("Confirm the refinement to start.");
  });

  it("state 2: the row asks where the repository is, with the field and its button, and the start card says why it waits (AC-ASK-01, AC-ASK-03)", () => {
    const page = html(findRepositoriesSnapshot(2));
    const shown = text(page);
    expect(shown).toContain("storefront Phases 2b and 3 — acme-labs/storefront Kiln couldn’t find a checkout of acme-labs/storefront . It searched outward from ~/code/acme/ , never above your home folder. Where is it on this computer? Use this folder Kiln remembers this on this computer only. Nothing is written to any repository.");
    // The start card names it, with the way to the row that asks (Kiln Follow Your Run UI AC-START-07).
    expect(text(startCardOf(page))).toContain("To settle first Tell Kiln where acme-labs/storefront is. Change settings");
    expect(shown).not.toContain("Every check passed");
    expect(startButton(page)).toMatch(/ disabled/);
    expect(page).toMatch(/<select id="[^"]*-base-storefront"[^>]*disabled/);
  });

  it("state 2's field message and a checkout Kiln can't deliver to, listed and not pickable (AC-ASK-03, AC-FIND-03)", () => {
    const snapshot = findRepositoriesSnapshot(2);
    snapshot.repositories[2] = { ...snapshot.repositories[2]!, question: { ...snapshot.repositories[2]!.question!, fieldError: "That folder isn’t a Git checkout.", checkouts: [{ folder: "~/code/mirrors/storefront", remote: "git@git.example.com:acme-labs/storefront.git", pickable: false }], found: 1 } };
    const page = html(snapshot);
    expect(text(page)).toContain("Kiln couldn’t find a checkout of acme-labs/storefront that it can deliver to. It searched outward from ~/code/acme/ , never above your home folder. ~/code/mirrors/storefront git@git.example.com:acme-labs/storefront.git Not on GitHub. Kiln delivers only to GitHub. Where is it on this computer?");
    expect(page).toMatch(/<span class="message[^"]*">That folder isn’t a Git checkout\.<\/span>/);
    expect(page).toMatch(/<div class="option unpickable[^"]*">/);
  });

  it("two rows asking at once: each asks its own question, one searched only as far as a folder, and the start waits on both (AC-ASK-01)", () => {
    const snapshot = findRepositoriesSnapshot(2);
    const ledger = { ...snapshot.repositories[2]!, name: "ledger", label: "ledger", addressPath: "acme-labs/ledger", question: { kind: "where" as const, repository: "acme-labs/ledger", label: "ledger", searchedFrom: "~/code/acme", searchedTo: "~/code", checkouts: [], found: 0 } };
    snapshot.repositories.push(ledger);
    snapshot.settings = { ...snapshot.settings, startBlockedBy: "Tell Kiln where 2 repositories are to start." };
    snapshot.documents = { ...snapshot.documents!, checks: snapshot.documents!.checks.map((check) => (check.locate ? { ...check, name: "2 repositories to locate" } : check)) };
    const page = html(snapshot);
    const shown = text(page);
    expect(shown).toContain("storefront Phases 2b and 3 — acme-labs/storefront Kiln couldn’t find a checkout of acme-labs/storefront . It searched outward from ~/code/acme/ , never above your home folder. Where is it on this computer?");
    expect(shown).toContain("ledger — acme-labs/ledger Kiln couldn’t find a checkout of acme-labs/ledger . It searched outward from ~/code/acme/ , as far as ~/code/ . Where is it on this computer?");
    expect(text(startCardOf(page))).toContain("To settle first Tell Kiln where acme-labs/storefront is. Change settings Tell Kiln where acme-labs/ledger is. Change settings");
    expect(page.match(/>Use this folder</g)).toHaveLength(2);
  });

  it("state 3: the row asks which checkout to use, lists both with their remote addresses, and picks neither (AC-ASK-02)", () => {
    const page = html(findRepositoriesSnapshot(3));
    const shown = text(page);
    expect(shown).toContain("Kiln found two checkouts of acme-labs/storefront . Which should it use? ~/code/acme-labs/storefront git@github.com:acme-labs/storefront.git ~/code/archive/storefront git@github.com:acme-labs/storefront.git Another folder Kiln remembers this on this computer only. Nothing is written to any repository. Use this checkout");
    expect(text(startCardOf(page))).toContain("To settle first Choose which checkout of acme-labs/storefront Kiln uses. Change settings");
    expect(page.match(/type="radio" name="checkout-acme-labs\/storefront"/g)).toHaveLength(3);
    expect(page).not.toMatch(/type="radio" name="checkout-[^"]*"[^>]*checked/);
    expect(page).toMatch(/<button type="button" class="use[^"]*" disabled[^>]*>Use this checkout<\/button>/);
  });

  it("state 3 with a checkout Kiln can't deliver to: listed with its remote address, said why, and given no radio (AC-FIND-03)", () => {
    const snapshot = findRepositoriesSnapshot(3);
    const question = snapshot.repositories[2]!.question!;
    snapshot.repositories[2] = { ...snapshot.repositories[2]!, question: { ...question, found: 3, checkouts: [...question.checkouts, { folder: "~/code/mirrors/storefront", remote: "git@git.example.com:acme-labs/storefront.git", pickable: false }] } };
    const page = html(snapshot);
    expect(text(page)).toContain("~/code/archive/storefront git@github.com:acme-labs/storefront.git ~/code/mirrors/storefront git@git.example.com:acme-labs/storefront.git Not on GitHub. Kiln delivers only to GitHub. Another folder");
    // The two on GitHub and Another folder; none for the mirror.
    expect(page.match(/type="radio" name="checkout-acme-labs\/storefront"/g)).toHaveLength(3);
    expect(page).not.toMatch(/type="radio"[^>]*value="~\/code\/mirrors\/storefront"/);
    expect(page.match(/<div class="option unpickable[^"]*">/g)).toHaveLength(1);
  });

  it("state 4: the row shows the folder the person gave, says so, and offers Change (AC-ASK-05)", () => {
    const page = html(findRepositoriesSnapshot(4));
    const shown = text(page);
    expect(shown).toContain("storefront Phases 2b and 3 develop main acme-labs/storefront · /Volumes/work/storefront · You told Kiln where this is Change");
    expect(shown).toContain("Every check passed.");
    expect(settingRow(page, "branch")).toMatch(/<button type="button" class="link[^"]*"(?![^>]*disabled)[^>]*>Change<\/button>/);
  });

  it("state 4 on a page a reset built with a failing check: Change waits until a reload finds it passing (AC-ASK-01)", () => {
    const snapshot = findRepositoriesSnapshot(4);
    snapshot.documents = { ...snapshot.documents!, checksFailed: true };
    expect(settingRow(html(snapshot), "branch")).toMatch(/<button type="button" class="link[^"]*" disabled[^>]*>Change<\/button>/);
  });
});

describe("two repositories with one short name (find repositories anywhere AC-FOLDER-02)", () => {
  it("shows each by its label, never Kiln's whole-path name for it, on the rows and the plan", () => {
    const snapshot = findRepositoriesSnapshot(1);
    snapshot.repositories = snapshot.repositories.map((row) => (row.name === "storefront" ? { ...row, name: "acme-labs+storefront", label: "acme-labs/storefront" } : row));
    snapshot.documents = { ...snapshot.documents!, plan: { ...snapshot.documents!.plan!, phases: snapshot.documents!.plan!.phases.map((phase) => ({ ...phase, repositories: phase.repositories.map((name) => (name === "storefront" ? "acme-labs/storefront" : name)) })) } };
    const page = html(snapshot);
    const shown = text(page);
    expect(shown).toContain("acme-labs/storefront Phases 2b and 3 develop main acme-labs/storefront · ~/code/acme-labs/storefront");
    expect(shown).toContain("3 Returns dashboard Summary In acme-labs/storefront");
    expect(shown).not.toContain("acme-labs+storefront");
    // The base is still chosen under Kiln's name for it.
    expect(page).toMatch(/<select id="[^"]*-base-acme-labs\+storefront"/);
  });
});
