import { describe, it, expect } from "vitest";
import { completedPhaseScopeUnchanged, completedScopeSource, normalizedScope, PLAN_LIMIT, PlanCapacityError, planSourceFromDocuments } from "./plan-reconciliation.js";

describe("a completed phase's scope, read from the phase documents at the commit it completed at", () => {
  const directory = "docs/prds/comet";
  const phase = (id: string, dependencies = "None", summary = "The work.") => `# Phase ${id}: Part ${id}\n\n**Closed:** 2026-10-01\n\n## Summary\n${summary}\n\n## Acceptance criteria covered\nAC-COMET-01\n\n## Phase dependencies\n${dependencies}\n`;
  const files = (phases: Record<string, string>) => Object.entries(phases).map(([fileName, markdown]) => ({ fileName, markdown }));
  const whole = (phases: Record<string, string>) => planSourceFromDocuments("/repo", directory, {
    [`${directory}/comet-prd.md`]: "# Comet\n\n## Acceptance Criteria\n- [ ] **AC-COMET-01 — A catalog.** People find a title.\n",
    ...Object.fromEntries(Object.entries(phases).map(([name, markdown]) => [`${directory}/${name}`, markdown])),
  });
  const split = (...parts: string[]) => `# Phase 3: Fines\n\n## Split into\n| Phase | Document |\n|---|---|\n${parts.map(id => `| ${id} | [Part ${id}](phase-${id}-part.md) |\n`).join("")}`;
  const mended = { "phase-1-catalog.md": phase("1"), "phase-2-loans.md": phase("2"), "phase-3-fines.md": split("3a", "3b"), "phase-3a-part.md": phase("3a"), "phase-3b-part.md": phase("3b") };

  it.each([
    ["another phase depends on one with no document", { ...mended, "phase-2-loans.md": phase("2", "9") }, "phase-2-loans.md depends on phase 9, which has no phase document."],
    ["another phase is a part with nothing to list it", { ...mended, "phase-4a-part.md": phase("4a") }, "phase-4a-part.md is phase 4a, but there is no phase 4 document to list it."],
    ["a sibling part isn't listed by the split", { ...mended, "phase-3c-part.md": phase("3c") }, "phase-3c-part.md is phase 3c, but phase-3-fines.md doesn't list it under ## Split into."],
    ["a sibling part's Repositories line doesn't read", { ...mended, "phase-3b-part.md": phase("3b").replace("**Closed:**", "**Repositories:**\n**Closed:**") }, "phase-3b-part.md has a Repositories line that names no repository."],
  ])("reads where the plan doesn't because %s, and still holds the phase to the document it completed", (_, broken, problem) => {
    expect(() => whole(broken)).toThrow(problem);
    for (const id of ["1", "3a"]) {
      const original = completedScopeSource(directory, files(broken), id);
      expect(original.plan.phases.find(one => one.id === id)).toMatchObject({ closed: true, splitInto: undefined });
      expect(completedPhaseScopeUnchanged(original, whole(mended), id)).toBe(true);
      const name = id === "1" ? "phase-1-catalog.md" : "phase-3a-part.md";
      expect(completedPhaseScopeUnchanged(original, whole({ ...mended, [name]: phase(id, "None", "More work.") }), id)).toBe(false);
    }
  });

  it("refuses a phase whose own line doesn't read: two documents with its id, a parent that is missing or doesn't list it, or a Repositories line that doesn't read", () => {
    const read = (phases: Record<string, string>, id: string) => () => completedScopeSource(directory, files(phases), id);
    expect(read({ ...mended, "phase-1-catalogue.md": phase("1") }, "1")).toThrow("phase-1-catalog.md and phase-1-catalogue.md both have phase id 1.");
    const orphaned = Object.fromEntries(Object.entries(mended).filter(([name]) => name !== "phase-3-fines.md"));
    expect(read(orphaned, "3a")).toThrow("phase-3a-part.md is phase 3a, but there is no phase 3 document to list it.");
    expect(read({ ...mended, "phase-3-fines.md": split("3b") }, "3a")).toThrow("phase-3a-part.md is phase 3a, but phase-3-fines.md doesn't list it under ## Split into.");
    expect(read({ ...mended, "phase-3-fines.md": split("3a", "3b").replace("# Phase 3: Fines\n", "# Phase 3: Fines\n\n**Repositories:**\n") }, "3a")).toThrow("phase-3-fines.md has a Repositories line that names no repository.");
    expect(read({ ...mended, "phase-3a-part.md": phase("3a").replace("**Closed:**", "**Repositories:**\n**Closed:**") }, "3a")).toThrow("phase-3a-part.md has a Repositories line that names no repository.");
    // A repository the part's parent named when it completed is part of its scope: the mended plan can't drop it.
    const named = (...names: string[]) => ({ ...mended, "phase-3-fines.md": split("3a", "3b").replace("# Phase 3: Fines\n", `# Phase 3: Fines\n\n**Repositories:** ${names.join(", ")}\n`) });
    const completed = completedScopeSource(directory, files(named("comet-web", "comet-ledger")), "3a");
    expect(completedPhaseScopeUnchanged(completed, whole(named("comet-web", "comet-ledger")), "3a")).toBe(true);
    expect(completedPhaseScopeUnchanged(completed, whole(named("comet-web")), "3a")).toBe(false);
    // A split the completed part's parent has since lost is a changed scope, as for any completed phase.
    expect(completedPhaseScopeUnchanged(completedScopeSource(directory, files(mended), "3a"), whole({ ...mended, "phase-3-fines.md": split("3b", "3a") }), "3a")).toBe(false);
  });
});

describe("versioned structural scope comparison", () => {
  it("ignores emphasis, wrapping, checkbox status and historical closure metadata", () => {
    const first = "# Phase 1: Comet catalog\n\n**Closed:** 2026-10-01\n\n## Summary\nA **clear** catalog\nfor everyone.\n\n- [x] Search titles\n";
    const equivalent = "# Phase 1: Comet catalog\n\n**Closed:** 2026-10-02\n\n## Summary\nA clear catalog for everyone.\n\n* [ ] Search titles\n";
    expect(normalizedScope(first)).toBe(normalizedScope(equivalent));
    expect(normalizedScope(first.replace("everyone", "librarians"))).not.toBe(normalizedScope(first));
    expect(normalizedScope(first.replace("Comet catalog", "Comet lending"))).not.toBe(normalizedScope(first));
  });
  it("retains code, section boundaries and non-phase link destinations", () => {
    for (const [a, b] of [["`a  b`", "`a b`"], ["## Summary\nWords", "### Summary\nWords"], ["[Guide](guide.md)", "[Guide](other.md)"], ["```js\na\n```", "```js\nb\n```"]]) expect(normalizedScope(a!)).not.toBe(normalizedScope(b!));
    expect(normalizedScope("[Phase](phase-1-old.md#summary)", new Map([["phase-1-old.md", "1"]]))).not.toBe(normalizedScope("[Phase](phase-1-old.md#dependencies)", new Map([["phase-1-old.md", "1"]])));
    expect(normalizedScope("Return [x] literally")).not.toBe(normalizedScope("Return [ ] literally"));
    expect(normalizedScope("[Phase](phase-1-old.md)", new Map([["phase-1-old.md", "1"]]))).toBe(normalizedScope("[Phase](phase-1-new.md)", new Map([["phase-1-new.md", "1"]])));
  });
  it.each(["phase-2-old.md", "./phase-2-old.md", "../comet/phase-2-old.md", "x/../phase-2-old.md", "%70hase-2-old.md", "phase%2D2-old.md"])("resolves %s relative to the containing phase before mapping its identity", href => {
    const document = "docs/comet/phase-1-catalog.md";
    const old = new Map([["docs/comet/phase-2-old.md", "2"]]);
    const renamed = new Map([["docs/comet/phase-2-new.md", "2"]]);
    const scope = (target: string, links = old) => normalizedScope(`[Dependency](${target}?mode=read#summary)`, links, document);
    expect(scope(href)).toBe(scope("phase-2-new.md", renamed));
    expect(scope(href)).not.toBe(scope("phase-2-new.md", new Map([["docs/comet/phase-2-new.md", "3"]])));
    expect(scope(href)).not.toBe(normalizedScope(`[Dependency](${href}?mode=write#summary)`, old, document));
    expect(scope(href)).not.toBe(normalizedScope(`[Dependency](${href}?mode=read#other)`, old, document));
  });
  it("does not alias remote, unsafe, unrelated or encoded fragment targets to local phases", () => {
    const links = new Map([["docs/comet/phase-2.md", "2"]]);
    const scope = (target: string) => normalizedScope(`[Guide](${target})`, links, "docs/comet/phase-1.md");
    for (const href of ["https://example.com/docs/comet/phase-2.md", "/docs/comet/phase-2.md", "../../../../docs/comet/phase-2.md", "../other/phase-2.md", "phase-2.md%23summary", "phase-2.md%3Fmode=read", "phase-2.md%00", "..%5Ccomet%5Cphase-2.md"]) expect(scope(href)).not.toBe(scope("phase-2.md"));
  });
});


it("reports actual immutable accounting/proposal writer and reader capacity before any publication", async () => {
  const { mkdtempSync, readdirSync, writeFileSync, mkdirSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const { retainCompletionAccounting, readCompletionAccounting } = await import("./completed-plan-accounting.js");
  const { retainContinuationProposal, readContinuationProposal } = await import("./continuation-readiness.js");
  const root = mkdtempSync(join(tmpdir(), "kiln-capacity-"));
  try {
    const text = "x".repeat(PLAN_LIMIT);
    const accounting = { formatVersion: 1 as const, baselineId: "base", candidateDigest: "candidate", leaves: [{ id: "1", title: "Comet", file: "phase-1.md", classification: "externally_unverified" as const, problems: [text], repositories: [] }], references: [] };
    expect(() => retainCompletionAccounting(root, accounting)).toThrow(PlanCapacityError);
    const proposal = { formatVersion: 1 as const, id: "a".repeat(64), completedExecutionId: "old", baselineId: "base", candidateDigest: "candidate", added: [], readiness: "blocked" as const, problems: [text], prerequisites: [], repositories: [], preparation: [], settingsDigest: "settings" };
    expect(() => retainContinuationProposal(root, proposal)).toThrow(PlanCapacityError);
    expect(readdirSync(root)).toEqual([]);
    for (const folder of ["completion-accounting", "continuation-proposals"]) { mkdirSync(join(root, folder)); writeFileSync(join(root, folder, `${proposal.id}.json`), text + "x"); }
    expect(() => readCompletionAccounting(root, proposal.id)).toThrow(PlanCapacityError);
    expect(() => readContinuationProposal(root, proposal.id)).toThrow(PlanCapacityError);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
