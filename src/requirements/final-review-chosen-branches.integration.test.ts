// What the base branches chosen at the final review decide later (Kiln Start the Build Repositories
// AC-SETUP-02, AC-MERGE-02, AC-MERGE-03): the sessions that start a stopped phase over and audit
// the build, the merge of a repository the plan came to name after the person agreed, and a
// permission to merge ended for the last repository it covered. A real engine, disposable Git, the
// `gh` stand-in and a browser.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, expect, it } from "vitest";
import { waitFor, type ScenarioSession } from "../test-support/engine-harness.js";
import { atFinalReview, BRANCH, checked, endFinalReview, h, phaseDoc, phaseFile, repository, requirements, row, serve, server, signals, snapshot, worktree } from "../test-support/final-review.js";
import { git } from "../test-support/git-repositories.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { instruct } from "../test-support/launch-failures.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";

let chrome: Awaited<ReturnType<typeof launchChrome>> | undefined;
afterAll(async () => { await chrome?.close(); });
afterEach(endFinalReview);

const MARK_MERGED = fileURLToPath(new URL("../../test/stand-ins/gh-mark-merged.mjs", import.meta.url));
const landing = (name: string) => [{ write: { repository: name, path: "src/count.ts", content: "count\n" } }, { commit: "feat: count", repository: name }, { push: true, repository: name }];

it("tells the sessions of Start again and of Carry on, and the audits, each repository's base branch as chosen (AC-SETUP-02)", async () => {
  await atFinalReview([requirements("acme-shop, api, web"),
    // The first exits before it begins a conversation; the next stops with one that can't be reopened.
    { noInit: true, actions: [] }, { noTranscript: true, actions: [{ result: "Blocked before any code." }] }, { actions: [{ skill: "enso-method:implement-from-requirements" }, ...landing("api"), { close: true }, { commit: "docs: close phase 1", repository: "acme-shop" }, { push: true, repository: "acme-shop" }, { result: "Phase 1 landed." }, { exit: 0 }] }], { auditCycles: true }, () => {
    repository("api"); repository("web");
    // The audit that follows the last phase stops without a report.
    writeFileSync(h.scenarioPath, JSON.stringify({ ...JSON.parse(readFileSync(h.scenarioPath, "utf8")) as object, auditSessions: [{ actions: [{ result: "Stopped." }, { exit: 0 }] }] }));
  });
  const post = await serve();
  await checked();
  expect(await post("settings", { bases: { api: "main" } })).toMatchObject({ status: 200 });
  await checked();
  expect(await post("build/start")).toMatchObject({ status: 200 });
  await h.engine.settled();
  const calls = h.claudeCalls().length;
  const toldBases = ({ prompt, args } = h.claudeCalls().at(-1)!) => {
    expect(args).not.toContain("--resume");
    return ["acme-shop", "api", "web"].map(name => new RegExp(`^- \`${name}\` .*, base \`([^\`]+)\``, "m").exec(prompt)?.[1]);
  };
  expect(await instruct(h.engine, "start-again")).toMatchObject({ state: "completed", effects: { session: "started" } });
  await h.engine.settled();
  expect([h.claudeCalls().length, toldBases()]).toEqual([calls + 1, ["develop", "main", "develop"]]);
  expect(await instruct(h.engine, "carry-on")).toMatchObject({ state: "completed", effects: { session: "started" } });
  await h.engine.settled();
  // The carried-on session landed the phase, so the delivery audit followed it.
  const audit = h.engine.record.completionAudits!.activities[0]!;
  expect([h.claudeCalls().length, audit.kind]).toEqual([calls + 3, "delivery_audit"]);
  expect(toldBases(h.claudeCalls().at(-2)!)).toEqual(["develop", "main", "develop"]);
  // Both audits are told them, in the words of the prompt the audits share.
  for (const prompt of [h.claudeCalls().at(-1)!.prompt, h.engine.auditPrompt({ ...audit, kind: "test_audit" })])
    for (const [name, base] of [["acme-shop", "develop"], ["api", "main"], ["web", "develop"]]) expect(prompt).toContain(`- ${name}: ${worktree(name!)}, base ${base}\n`);
}, 60_000);

it("tells the merge the base branches chosen, and merges a repository the plan came to name after the person agreed without asking again (AC-SETUP-02, AC-MERGE-02)", async () => {
  const opened = signals()("opened");
  const names = ["acme-shop", "api", "later"];
  const base = (name: string) => name === "api" ? "main" : "develop";
  const merging = names.map((name, at) => `git -C ${name} push -q origin HEAD:${base(name)} && node "${MARK_MERGED}" "acme/${name}#${at + 1}" "$(git -C ${name} rev-parse HEAD)"`).join(" && ");
  const sessions: ScenarioSession[] = [
    requirements("acme-shop, api", "acme-shop"),
    { actions: [{ skill: "enso-method:implement-from-requirements" }, ...landing("api"), { write: { repository: "acme-shop", path: phaseFile(2), content: phaseDoc(2, "acme-shop, later") } }, { close: true }, { commit: "docs: close phase 1", repository: "acme-shop" }, { push: true, repository: "acme-shop" }, { result: "Phase 1 landed." }, { exit: 0 }] },
    { actions: [{ skill: "enso-method:implement-from-requirements" }, ...landing("later"), { close: true }, { commit: "docs: close phase 2", repository: "acme-shop" }, { push: true, repository: "acme-shop" }, { result: "Phase 2 landed." }, { exit: 0 }] },
    { actions: [...names.map((name, at) => ({ openPullRequest: { number: at + 1, repository: name } })), { touch: opened.working }, { waitForFile: opened.go }, { result: "Opened three." }, { exit: 0 }] },
    { actions: [{ bash: merging }, { result: "Merged all three." }, { exit: 0 }] },
  ];
  const made: Record<string, ReturnType<typeof repository>> = {};
  await atFinalReview(sessions, {}, () => { for (const name of ["api", "later"]) made[name] = repository(name); });
  const post = await serve();
  await checked();
  expect(await post("settings", { bases: { api: "main" } })).toMatchObject({ status: 200 });
  await checked();
  // Agreed to for the two the plan names now.
  const agreed = h.engine.mergeBranches().map(one => one.target!);
  expect(agreed.map(one => [one.repository, one.baseBranch])).toEqual([["github.com/acme/acme-shop", "develop"], ["github.com/acme/api", "main"]]);
  expect(await post("settings", { autoMerge: true, autoMergeTargets: agreed })).toMatchObject({ status: 200 });
  expect(await post("build/start")).toMatchObject({ status: 200 });
  await waitFor(() => existsSync(opened.working), 60_000);
  const head = (name: string) => git(h.sandbox, worktree(name), "rev-parse", "HEAD").trim();
  // The `gh` stand-in compares branches in the folder behind each repository's address.
  for (const name of names) git(h.sandbox, worktree(name), "config", `url.${join(h.sandbox.root, "github", "acme", `${name}.git`)}.insteadOf`, git(h.sandbox, worktree(name), "config", "remote.origin.url").trim());
  h.setPullRequestViews(Object.fromEntries(names.map((name, at) => [`acme/${name}#${at + 1}`, recordedPullRequest("open", { number: at + 1, base: base(name), url: `https://github.com/acme/${name}/pull/${at + 1}`, head: head(name) })])));
  writeFileSync(opened.go, "");
  await waitFor(() => h.engine.record.afterDelivery?.merge?.closedAt !== undefined, 60_000);
  await h.engine.settled();
  // The build's end started one merge by itself, over all three, and the later one's work is on its base branch.
  expect(h.engine.record.afterDelivery).toMatchObject({ autoMerge: { outcome: "started" }, merge: { via: "auto" } });
  expect(h.engine.record.afterDelivery!.merge!.pullRequests.map(one => [one.repository, one.number])).toEqual(names.map((name, at) => [name, at + 1]));
  expect(h.engine.record.afterDelivery!.pullRequests.map(one => [one.repository, one.state])).toEqual(names.map(name => [name, "merged"]));
  names.forEach((name, at) => expect(h.claudeCalls().at(-1)!.prompt).toContain(`\`${name}\` #${at + 1} (\`acme/${name}\`): \`${BRANCH}\` into \`${base(name)}\``));
  expect(made.later!.onOrigin("develop")).toBe(head("later"));
  expect(snapshot().settingsRows.rows.find(one => one.key === "pull_request")!.endedBy).toBeUndefined();
}, 120_000);

it("turns Allow early merges off when the last repository it covered gets another base branch, says why, and asks again for that branch (AC-MERGE-03)", async () => {
  await atFinalReview([requirements("acme-shop, api")], {}, () => { repository("api"); });
  const post = await serve();
  await checked();
  const covered = () => h.engine.mergeBranches().map(one => [one.label, one.target!.baseBranch, one.covered]);
  // Allowed in api alone.
  expect(await post("settings", { earlyMerges: true, earlyMergeTargets: h.engine.mergeBranches().filter(one => one.label === "api").map(one => one.target!) })).toMatchObject({ status: 200 });
  expect(covered()).toEqual([["acme-shop", "develop", false], ["api", "develop", true]]);
  chrome ??= await launchChrome();
  const page = await chrome.open(server!.address);
  await page.waitFor(`document.querySelector("#tab-settings")`);
  await page.click("#tab-settings");
  const EARLY = "[data-setting=early_merges]", DIALOG = "[data-settings-tab] [role=alertdialog]";
  const isOn = `document.querySelector("${EARLY} [role=switch]").getAttribute("aria-checked") === "true"`;
  await page.waitFor(isOn);
  await page.evaluate(`(() => { const field = document.querySelector('[data-repository="api"] select'); field.value = "main"; field.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await waitFor(() => h.engine.record.settings.bases.api === "main");
  await checked();
  await page.waitFor(`!(${isOn})`);
  const note = `document.querySelector("${EARLY}").nextElementSibling.textContent.trim()`;
  await page.waitFor(`${note}.includes("api")`);
  expect(await page.evaluate(note)).toBe("api now merges into main, so early merges are off. Turn them on again if Kiln may merge there during the build.");
  expect(await page.evaluate(`document.querySelector("[data-early-uncovered]")`)).toBeNull();
  expect([covered().map(([, , one]) => one), h.engine.record.settings.developmentDeployments!.enabled]).toEqual([[false, false], false]);
  // On again only once the person agrees to a question that names the branch chosen since.
  await page.click(`${EARLY} [role=switch]`);
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  expect(await page.evaluate(`document.querySelector("${DIALOG}").innerText`)).toContain("Allow Kiln to merge into develop in acme-shop and main in api during the build?");
  expect(covered().map(([, , one]) => one)).toEqual([false, false]);
  await page.evaluate(`[...document.querySelectorAll("${DIALOG} button")].find(one => one.innerText.trim() === "Yes, allow early merges").click()`);
  await waitFor(() => covered().every(([, , one]) => one));
  expect([covered(), row("api").baseBranch]).toEqual([[["acme-shop", "develop", true], ["api", "main", true]], "main"]);
  await page.waitFor(`${isOn} && !document.querySelector("[data-settings-tab]").innerText.includes("so early merges are off")`);
  expect(page.problems).toEqual([]);
  await page.close();
}, 60_000);
