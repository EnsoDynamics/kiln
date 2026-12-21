// The branch, marks, kind and last change each Home line gives (Kiln Home Find Your Work AC-FACTS-01, AC-RECENT-01): each fact is
// of the copy that makes the line what it is, whichever branch, worktree or copy of origin's holds it. Real repositories and records.

import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newPrdRecord } from "../state/new-record.js";
import type { PrdRecord } from "../state/records.js";
import { commitFiles, createBareOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type HomeItem } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const day = (n: number) => `2026-10-${String(n).padStart(2, "0")}T12:00:00Z`;
const dated = (n: number) => new Date(day(n)).toISOString();
/** Commits files under a directory as of a day in October. */
function commitOn(repo: string, n: number, directory: string, files: Record<string, string>) {
  sandbox!.env.GIT_COMMITTER_DATE = day(n);
  commitFiles(sandbox!, repo, directory, files);
  delete sandbox!.env.GIT_COMMITTER_DATE;
}
/** Writes a file without committing it, last saved on a day in October. */
function saveOn(n: number, path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  utimesSync(path, new Date(day(n)), new Date(day(n)));
}
const run = (...args: string[]) => git(sandbox!, join(sandbox!.root, "shop"), ...args);
/** A repository whose origin has its starting branch: `develop`, the shared branch, or `trunk`, which Kiln can't tell is. */
function repository(branch: "develop" | "trunk" = "develop"): string {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  if (branch !== "develop") run("branch", "-m", branch);
  run("push", "-qu", "origin", branch);
  return repo;
}
async function linesOf(repo: string, works: SavedWork[] = []): Promise<(path: string) => HomeItem> {
  const scan = await scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works, probe: async () => ({ state: "not_running" }) });
  return path => { const found = scan.items.find(item => item.path === path); expect(found, `${path} in ${JSON.stringify(scan.items.map(item => item.path))}`).toBeDefined(); return found!; };
}
/** When a line's documents last changed, as an instant: a commit's date keeps its own offset. */
const changed = (item: HomeItem) => item.lastChanged && new Date(item.lastChanged).toISOString();

const list = (...names: string[]) => `# Growth Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n${names.map((name, i) => `| ${i + 1} | [${name}](c.md#${name.toLowerCase()}) | None | planned |\n`).join("")}`;
const contracts = (...names: string[]) => names.map(name => `## ${name}\n\n**PRD directory, when written:** \`docs/prds/${name.toLowerCase()}\`\n`).join("\n");
const growth = (...names: string[]) => ({ "growth-initiative-prds.md": list(...names), "c.md": contracts(...names) });

function started(repo: string, path: string, branch: string, base: string, source?: true): SavedWork {
  const folder = path.split("/").at(-1)!;
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: folder, settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: folder, prdDirectoryFromRoot: path }, undefined) });
  one.startedAt = day(20);
  one.settings.featureBranch = branch;
  one.settings.baseBranch = base;
  if (source) { delete one.prdDirectory; one.origin = { kind: "brief", path, title: folder, files: [], commit: "a".repeat(40), committedAt: day(1) } as NonNullable<PrdRecord["origin"]>; }
  const directory = join(sandbox!.root, "state", folder);
  mkdirSync(directory, { recursive: true });
  return { root: join(sandbox!.root, "state"), directory, record: one, canonical: path, observedAt: day(20) };
}

it("dates a planned PRD listed only on an unmerged branch from the newer of the branch's local and origin copies", async () => {
  const repo = repository();
  run("switch", "-qc", "plans");
  commitOn(repo, 2, "docs/initiatives/growth", growth("Signups"));
  commitOn(repo, 9, "docs/initiatives/growth", { "growth-initiative-prds.md": `${list("Signups")}\nNewer on origin.\n` });
  run("push", "-q", "origin", "plans");
  run("reset", "-q", "--hard", "HEAD~1");
  run("switch", "-q", "develop");
  const line = (await linesOf(repo))("docs/initiatives/growth/signups");
  expect(line.branch).toEqual({ name: "develop", marks: ["not_committed"] });
  expect(changed(line)).toBe(dated(9));
});

it("dates source material and an initiative Git ignores by their files, and never by an ignored file beside committed material", async () => {
  const repo = repository();
  commitOn(repo, 1, ".", { ".gitignore": "source-material/private/\nsource-material/calls/\ndocs/initiatives/growth/\n.DS_Store\n" });
  commitOn(repo, 2, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  saveOn(12, join(repo, "source-material/boxes/.DS_Store"), "finder");
  commitOn(repo, 3, "source-material/bins/received", { "notes.txt": "Notes\n" });
  saveOn(12, join(repo, "source-material/bins/received/.DS_Store"), "finder");
  saveOn(8, join(repo, "source-material/calls/received/call.txt"), "Call\n");
  saveOn(5, join(repo, "source-material/private/private-brief.md"), "# Brief: Private\n");
  saveOn(7, join(repo, "source-material/private/mockup.html"), "<p>\n");
  for (const [name, content] of Object.entries(growth("Signups"))) saveOn(6, join(repo, "docs/initiatives/growth", name), content);
  run("push", "-q", "origin", "develop");
  const line = await linesOf(repo);
  expect(changed(line("source-material/private"))).toBe(dated(7));
  // Its rows can't be read until what the list links is committed, so the initiative is the line.
  expect(changed(line("docs/initiatives/growth"))).toBe(dated(6));
  expect(line("source-material/boxes").group).toBe("ready");
  expect(changed(line("source-material/boxes"))).toBe(dated(2));
  expect(changed(line("source-material/calls"))).toBe(dated(8));
  expect(changed(line("source-material/bins"))).toBe(dated(3));
});

it("names the branch that holds the brief or record where Kiln can't tell the shared branch, and marks a later edit Not committed", async () => {
  const repo = repository("trunk");
  // The first branch holds the folder without the file that makes it a brief or an intake record.
  run("switch", "-qc", "a-notes");
  commitOn(repo, 2, "source-material/boxes", { "notes.md": "Notes\n" });
  commitOn(repo, 2, "source-material/crates/received", { "call.txt": "Call\n" });
  run("switch", "-qc", "b-written", "trunk");
  commitOn(repo, 4, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitOn(repo, 5, "source-material/crates", { "crates-requirements-intake.md": "# Requirements intake: Crates\n" });
  run("switch", "-q", "trunk");
  commitOn(repo, 3, "source-material/tags", { "tags-brief.md": "# Brief: Tags\n" });
  let line = await linesOf(repo);
  expect(line("source-material/boxes")).toMatchObject({ kind: "brief", branch: { name: "b-written", marks: [] } });
  expect(changed(line("source-material/boxes"))).toBe(dated(4));
  expect(line("source-material/crates")).toMatchObject({ kind: "intake", branch: { name: "b-written", marks: [] } });
  expect(changed(line("source-material/crates"))).toBe(dated(5));
  expect(line("source-material/tags").branch).toEqual({ name: "trunk", marks: [] });
  // Another branch that sorts first holds the same brief; the edit is on the branch checked out.
  run("branch", "a-copy");
  saveOn(8, join(repo, "source-material/tags/tags-brief.md"), "# Brief: Tags\n\nEdited.\n");
  line = await linesOf(repo);
  expect(line("source-material/tags").branch).toEqual({ name: "trunk", marks: ["not_committed"] });
  expect(changed(line("source-material/tags"))).toBe(dated(8));
});

it("marks material on origin's shared branch Not committed too when the checkout has changed it, and not when the checkout is only behind", async () => {
  const repo = repository();
  commitOn(repo, 1, "source-material/tags", { "notes.md": "Notes\n" });
  commitOn(repo, 1, "source-material/photos", { "a.md": "A\n" });
  run("rm", "-rq", "source-material/photos");
  run("commit", "-qm", "take photos out");
  commitOn(repo, 2, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitOn(repo, 2, "source-material/tags", { "tags-brief.md": "# Brief: Tags\n" });
  commitOn(repo, 2, "source-material/photos", { "a.md": "A\n" });
  commitOn(repo, 2, "docs/initiatives/growth", growth("Signups"));
  commitOn(repo, 2, "docs/initiatives/broken", { "broken-initiative-prds.md": list("Lost").replace("Growth", "Broken") });
  run("push", "-q", "origin", "develop");
  run("reset", "-q", "--hard", "HEAD~5");
  const paths = ["source-material/boxes", "source-material/tags", "source-material/photos", "docs/initiatives/growth/signups", "docs/initiatives/broken"];
  let line = await linesOf(repo);
  // Tags' folder is in the checkout as the local branch has it, without the brief: behind, not changed.
  for (const path of paths) expect(line(path).branch, path).toEqual({ name: "develop", marks: ["origin_only"] });
  for (const file of ["source-material/boxes/draft.md", "source-material/tags/draft.md", "source-material/photos/draft.md", "docs/initiatives/growth/draft.md", "docs/initiatives/broken/draft.md"]) saveOn(9, join(repo, file), "Draft\n");
  line = await linesOf(repo);
  for (const path of paths) {
    expect(line(path).branch, path).toEqual({ name: "develop", marks: ["not_committed", "origin_only"] });
    expect(changed(line(path)), path).toBe(dated(9));
  }
  // Checked out on a branch at origin's copy, everything there is committed on origin's shared branch.
  for (const path of ["source-material/boxes", "source-material/tags", "source-material/photos", "docs/initiatives"]) run("clean", "-fdq", path);
  run("switch", "-q", "-c", "work", "origin/develop");
  expect((await linesOf(repo))("source-material/boxes").branch).toEqual({ name: "develop", marks: ["origin_only"] });
  // On a branch cut before the local shared branch changed the folder, the checkout is still only behind.
  run("switch", "-q", "develop");
  run("branch", "older");
  commitOn(repo, 3, "source-material/tags", { "more.md": "More\n" });
  run("switch", "-q", "older");
  expect((await linesOf(repo))("source-material/tags").branch).toEqual({ name: "develop", marks: ["origin_only"] });
});

it("dates source material by the copy its line is read from, not by another branch or worktree with other files in the folder", async () => {
  const repo = repository();
  commitOn(repo, 2, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitOn(repo, 2, "source-material/photos", { "a.md": "A\n" });
  run("push", "-q", "origin", "develop");
  run("switch", "-qc", "b");
  commitOn(repo, 4, "source-material/bins/received", { "call.txt": "Call\n" });
  run("switch", "-qc", "a-notes", "develop");
  for (const folder of ["boxes", "photos", "bins"]) commitOn(repo, 9, `source-material/${folder}`, { "notes.md": "Notes\n" });
  run("switch", "-q", "develop");
  const facts = async () => { const line = await linesOf(repo); return ["boxes", "photos", "bins"].map(folder => changed(line(`source-material/${folder}`))); };
  expect(await facts()).toEqual([dated(2), dated(2), dated(4)]);
  run("worktree", "add", "-q", join(sandbox!.root, "notes"), "a-notes");
  expect(await facts()).toEqual([dated(2), dated(2), dated(4)]);
});

it("marks On origin only the brief, record or received/ that only an origin branch holds, whatever else of the folder is on this machine", async () => {
  const repo = repository();
  run("switch", "-qc", "topic");
  for (const folder of ["boxes", "bins"]) commitOn(repo, 2, `source-material/${folder}`, { "notes.md": "Notes\n" });
  commitOn(repo, 4, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitOn(repo, 4, "source-material/crates", { "crates-requirements-intake.md": "# Requirements intake: Crates\n" });
  commitOn(repo, 4, "source-material/bins/received", { "call.txt": "Call\n" });
  run("push", "-q", "origin", "topic");
  run("reset", "-q", "--hard", "HEAD~3");
  run("switch", "-q", "develop");
  // Crates' and Bins' folders are on disk without the record and received/; the local topic has Boxes' and Bins' folders without what makes them lines.
  for (const folder of ["crates", "bins"]) saveOn(1, join(repo, `source-material/${folder}/notes.md`), "Notes\n");
  const line = await linesOf(repo);
  for (const [path, kind] of [["source-material/boxes", "brief"], ["source-material/crates", "intake"], ["source-material/bins", "unfinished_intake"]] as const) {
    expect(line(path), path).toMatchObject({ kind, branch: { name: "develop", marks: ["not_committed", "origin_only"] } });
    expect(changed(line(path)), path).toBe(dated(4));
  }
  expect(line("source-material/crates").nextStep?.title).toBe("An intake record not yet committed on develop, only on topic. Commit it there and it moves up.");
  // With Boxes' brief on disk as well, it is on this machine.
  saveOn(6, join(repo, "source-material/boxes/boxes-brief.md"), "# Brief: Boxes\n");
  expect((await linesOf(repo))("source-material/boxes").branch).toEqual({ name: "develop", marks: ["not_committed"] });
});

it("dates a run from source material by its base once its branch is gone, and marks it Not merged when its branch changed only the source", async () => {
  const repo = repository("trunk");
  commitOn(repo, 2, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" });
  commitOn(repo, 3, "source-material/tags", { "tags-brief.md": "# Brief: Tags\n" });
  run("switch", "-qc", "feature/tags");
  commitOn(repo, 6, "source-material/tags", { "answers.md": "Answers\n" });
  run("switch", "-q", "trunk");
  const line = await linesOf(repo, [started(repo, "source-material/boxes", "feature/boxes", "trunk", true), started(repo, "source-material/tags", "feature/tags", "trunk", true)]);
  expect(changed(line("source-material/boxes"))).toBe(dated(2));
  expect(line("source-material/boxes").branch?.marks).toEqual([]);
  expect(line("source-material/tags").branch).toEqual({ name: "feature/tags", marks: ["not_merged"] });
  expect(changed(line("source-material/tags"))).toBe(dated(6));
});

it("marks Not merged a run whose prd/ branch isn't named for its PRD's folder, and leaves other lines without that branch", async () => {
  const repo = repository();
  commitOn(repo, 2, "docs/prds/lending", { "lending-prd.md": "# PRD: Lending\n" });
  run("push", "-q", "origin", "develop");
  run("switch", "-qc", "prd/loans");
  commitOn(repo, 4, "docs/prds/lending", { "lending-technical-design.md": "# TD\n" });
  run("switch", "-q", "develop");
  const line = (await linesOf(repo, [started(repo, "docs/prds/lending", "prd/loans", "develop")]))("docs/prds/lending");
  expect(line.branch).toEqual({ name: "prd/loans", marks: ["not_merged"] });
  expect(changed(line)).toBe(dated(4));
  // No run started it: the branch is named for another PRD and holds nothing for this one.
  expect((await linesOf(repo))("docs/prds/lending").branch).toEqual({ name: "develop", marks: [] });
});

it("reads origin's copy of the shared branch for an unfinished run whose branch and worktree are gone", async () => {
  const repo = repository();
  commitOn(repo, 5, "docs/prds/lending", { "lending-prd.md": "# PRD: Lending\n" });
  run("push", "-q", "origin", "develop");
  run("reset", "-q", "--hard", "HEAD~1");
  rmSync(join(repo, "docs"), { recursive: true, force: true });
  const line = (await linesOf(repo, [started(repo, "docs/prds/lending", "feature/lending", "develop")]))("docs/prds/lending");
  expect(line).toMatchObject({ group: "idle", branch: { name: "develop", marks: ["origin_only"] } });
  expect(changed(line)).toBe(dated(5));
});
