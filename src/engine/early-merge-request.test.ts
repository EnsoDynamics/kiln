// Which early merges a stopped piece of work asks the person to allow (Kiln Follow Your Run UI
// AC-KEEP-01): only what it asks for, by the three ways work asks.
import { describe, expect, it } from "vitest";
import type { PrdRecord } from "../state/records.js";
import { earlyMergeRequest } from "./early-merge-request.js";

const AT = "2026-12-23T14:00:00.000Z", BEFORE = "2026-12-23T13:00:00.000Z", AFTER = "2026-12-23T15:00:00.000Z";
const entry = (name: string, kind: "prd" | "named", baseBranch = "develop") => ({ name, kind, shortName: name, github: `acme/${name}`, baseBranch, setupCompletedAt: BEFORE });
const record = (more: object = {}) => ({ repositories: [entry("shop", "prd"), entry("web", "named"), entry("api", "named", "main")], plan: [], ...more }) as unknown as PrdRecord;
const phase = { owner: { kind: "phase" as const, phaseId: "3" }, phaseId: "3", at: AT };
const grant = (repository: string, confirmedAt: string, baseBranch = "develop") => ({ target: { repository: `github.com/acme/${repository}`, baseBranch }, confirmedAt });

describe("what a stop asks to merge early", () => {
  it("is nothing for a stop that doesn't ask, whatever words it uses of its own work", () => {
    expect(earlyMergeRequest(record(), phase)).toEqual([]);
    for (const said of ["The tests of web fail on develop.", "I merged origin/develop into the feature branch of web.", "Which permission should the web development page ask for?"]) expect(earlyMergeRequest(record(), { ...phase, said }), said).toEqual([]);
  });

  it("is what its phase document's Early merge line names", () => {
    const plan = (repositories: string[], earlyMerge?: string) => record({ plan: [{ id: "3", title: "Refunds", repositories, ...(earlyMerge ? { earlyMerge } : {}) }] });
    expect(earlyMergeRequest(plan(["web", "api"], "develop, so the job can be tried"), phase)).toEqual(["web"]);
    // With no repository named, the PRD's own.
    expect(earlyMergeRequest(plan([], "develop"), phase)).toEqual(["shop"]);
    expect(earlyMergeRequest(plan(["web"]), phase)).toEqual([]);
    // A branch no repository merges into is no request to merge into another one.
    expect(earlyMergeRequest(plan(["web"], "staging, to verify"), phase)).toEqual([]);
    expect(earlyMergeRequest(plan(["web"], "develop"), { ...phase, owner: { kind: "phase", phaseId: "4" }, phaseId: "4" })).toEqual([]);
  });

  it("is what its session says it needs a person to approve, by repository and branch", () => {
    expect(earlyMergeRequest(record(), { ...phase, said: "I need your approval to merge acme/web into develop." })).toEqual(["web"]);
    expect(earlyMergeRequest(record(), { ...phase, said: "Deploying api needs main merged first. Please authorize it." })).toEqual(["api"]);
    // With one repository, the branch is enough.
    expect(earlyMergeRequest(record({ repositories: [entry("shop", "prd")] }), { ...phase, said: "Permission is needed to merge into develop early." })).toEqual(["shop"]);
  });

  it("is a merge the work recorded that no permission covers, its own alone", () => {
    const checkpoint = (phaseId: string, repository: string, more: object = {}) => ({ id: `c-${repository}`, phaseId, target: { repository: `github.com/acme/${repository}`, baseBranch: "develop" }, ...more });
    const ledger = (...checkpoints: object[]) => record({ developmentDelivery: { checkpoints } });
    expect(earlyMergeRequest(ledger(checkpoint("3", "web"), checkpoint("4", "shop")), phase)).toEqual(["web"]);
    expect(earlyMergeRequest(ledger(checkpoint("3", "web", { merge: { resultSha: "a".repeat(40) } })), phase)).toEqual([]);
  });

  it("leaves out what was allowed before it stopped, and keeps what was allowed since, to show it is authorized", () => {
    const said = "Approval needed: merge web into develop, and merge shop into develop.";
    expect(earlyMergeRequest(record({ developmentAuthorization: { grants: [grant("web", BEFORE)] } }), { ...phase, said })).toEqual(["shop"]);
    expect(earlyMergeRequest(record({ developmentAuthorization: { grants: [grant("web", AFTER)] } }), { ...phase, said })).toEqual(["shop", "web"]);
  });
});
