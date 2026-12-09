import { describe, expect, it } from "vitest";
import { PHASES } from "../test-support/fixture-documents.js";
import { cancelledLeavesOf, dependencyIds, leavesOf, namedRepositories, phaseDocumentCount, planStartProblems, readPhasePlan, structureOf, type PhaseFile } from "./phase-plan.js";
import { nextLeaf } from "../engine/plan-reading.js";

const files = (texts: Record<string, string>): PhaseFile[] => Object.entries(texts).map(([fileName, markdown]) => ({ fileName, markdown }));
const leaf = (id: string, criteria = "AC-X-01", dependencies = "None.") =>
  `# Phase ${id}: Title ${id}\n\n## Acceptance criteria covered\n${criteria}\n\n## Phase dependencies\n${dependencies}\n`;

describe("readPhasePlan", () => {
  it("orders top-level phases numerically and puts a split record's children in its slot, in table order", () => {
    const plan = readPhasePlan(
      files({
        "phase-10-last.md": leaf("10"),
        "phase-2-split.md": "# Phase 2: Split\n\n## Split into\n\n| Phase | Covers |\n|---|---|\n| [2b](phase-2b-second.md) | x |\n| [2a](phase-2a-first.md) | y |\n",
        "phase-2a-first.md": leaf("2a"),
        "phase-2b-second.md": leaf("2b"),
        "phase-1-first.md": leaf("1"),
      }),
    );
    expect(plan.problems).toEqual([]);
    expect(plan.phases.map((phase) => phase.id)).toEqual(["1", "2", "2b", "2a", "10"]);
    expect(leavesOf(plan).map((phase) => phase.id)).toEqual(["1", "2b", "2a", "10"]);
    expect(plan.phases.find((phase) => phase.id === "2")?.splitInto).toEqual(["2b", "2a"]);
  });

  it("reads the fixture plan: titles word for word, split suffix dropped, Closed lines before the first section only", () => {
    const plan = readPhasePlan(files(PHASES));
    expect(plan.problems).toEqual([]);
    expect(plan.phases.map((phase) => [phase.id, phase.title, phase.closed])).toEqual([
      ["1", "Return intake", false],
      ["2", "Refunds", false],
      ["2a", "Card refunds", true],
      ["2b", "Store credit", false],
      ["3", "Returns dashboard", false],
    ]);
    // A closing run of # is dropped only after a space (CommonMark); one that ends the last word stays (AC-LOOK-03).
    const hashes = readPhasePlan(files({ "phase-1-c.md": "# Phase 1: Port to C#\n", "phase-2-d.md": "# Phase 2: Docs ##\n" }));
    expect(hashes.phases.map((phase) => phase.title)).toEqual(["Port to C#", "Docs"]);
    const notClosed = readPhasePlan(files({ "phase-1-x.md": "# Phase 1: X\n\n## Notes\n**Closed:** 2026-10-10\n" }));
    expect(notClosed.phases[0]?.closed).toBe(false);
  });

  it("takes a Split into row's id from the file its link points at, not the link text, else from the cell's first word", () => {
    const plan = readPhasePlan(
      files({
        "phase-4-split.md": "# Phase 4: S\n\n## Split into\n\n| Phase | Covers |\n|---|---|\n| [4z](phase-4a-a.md) | x |\n| 4b **Second** | y |\n",
        "phase-4a-a.md": leaf("4a"),
        "phase-4b-b.md": leaf("4b"),
      }),
    );
    expect(plan.problems).toEqual([]);
    expect(plan.phases.map((phase) => phase.id)).toEqual(["4", "4a", "4b"]);
  });

  it("reads a Split into table without its separator row as listing nothing", () => {
    const plan = readPhasePlan(files({ "phase-3-split.md": "# Phase 3: S\n\n## Split into\n\n| Phase 3a | x |\n", "phase-3a-a.md": leaf("3a") }));
    expect(plan.problems).toEqual(["phase-3a-a.md is phase 3a, but phase-3-split.md doesn't list it under ## Split into."]);
  });

  it("names every structural problem with its files", () => {
    const plan = readPhasePlan(
      files({
        "phase-notes.md": "# Notes\n",
        "phase-1-one.md": leaf("1"),
        "phase-1-other.md": leaf("1"),
        "phase-2-refunds.md": "# Phase 2: Refunds\n\n## Split into\n\n| Phase |\n|---|\n| [2a](phase-2a-a.md) |\n| [2c](phase-2c-c.md) |\n| 3a |\n",
        "phase-2a-a.md": leaf("2a"),
        "phase-2d-unlisted.md": leaf("2d"),
        "phase-5a-orphan.md": leaf("5a"),
        "readme.md": "not a phase file",
      }),
    );
    expect(plan.problems).toEqual([
      "phase-1-one.md and phase-1-other.md both have phase id 1.",
      `phase-notes.md has a phase id Kiln can't read: "notes".`,
      "phase-2-refunds.md lists 2c, which has no file.",
      "phase-2-refunds.md lists 3a, which isn't one of its child phases.",
      "phase-2d-unlisted.md is phase 2d, but phase-2-refunds.md doesn't list it under ## Split into.",
      "phase-5a-orphan.md is phase 5a, but there is no phase 5 document to list it.",
    ]);
  });
});

describe("planStartProblems", () => {
  it("passes the fixture plan", () => {
    expect(planStartProblems(readPhasePlan(files(PHASES)), "docs/prds/customer-returns")).toEqual([]);
  });

  it("requires every leaf to cite a criterion, and dependencies to name an earlier phase with a document", () => {
    const plan = readPhasePlan(
      files({
        "phase-1-one.md": leaf("1", "Nothing cited here."),
        "phase-2-refunds.md": leaf("2", "AC-X-02", "3 (later); 5 — missing"),
        "phase-3-three.md": leaf("3", "AC-X-03", "1, 2"),
      }),
    );
    expect(planStartProblems(plan, "docs/prds/gift-cards")).toEqual([
      "docs/prds/gift-cards/phase-1-one.md cites no acceptance criteria.",
      "phase-2-refunds.md depends on phase 3, which comes later in the plan.",
      "phase-2-refunds.md depends on phase 5, which has no phase document.",
    ]);
  });

  it("counts only labels under ## Acceptance criteria covered, not ones named elsewhere in the document", () => {
    const plan = readPhasePlan(
      files({
        "phase-1-one.md": "# Phase 1: One\n\n## Summary\nBuilds AC-X-01 and AC-X-02.\n\n## Phase dependencies\nNone.\n",
        "phase-2-two.md": "# Phase 2: Two\n\n## Summary\nAC-X-03.\n\n## Acceptance criteria covered\n\n## Phase dependencies\nNone.\n",
      }),
    );
    expect(planStartProblems(plan, "docs/prds/x")).toEqual([
      "docs/prds/x/phase-1-one.md cites no acceptance criteria.",
      "docs/prds/x/phase-2-two.md cites no acceptance criteria.",
    ]);
  });

  it("lets a child depend on an earlier sibling of its parent but not a later one, and ignores itself, ancestors and descendants", () => {
    const plan = readPhasePlan(
      files({
        "phase-1-one.md": leaf("1"),
        "phase-2-split.md": "# Phase 2: S\n\n## Split into\n\n| Phase |\n|---|\n| [2a](phase-2a-a.md) |\n| [2b](phase-2b-b.md) |\n\n## Phase dependencies\n2a; 2b\n",
        "phase-2a-a.md": leaf("2a", "AC-X-01", "1; 2; 2a; 3"),
        "phase-2b-b.md": leaf("2b", "AC-X-01", "2a"),
        "phase-3-three.md": leaf("3"),
      }),
    );
    expect(planStartProblems(plan, "docs/prds/x")).toEqual(["phase-2a-a.md depends on phase 3, which comes later in the plan."]);
  });

  it("checks split records' dependencies too", () => {
    const plan = readPhasePlan(
      files({
        "phase-1-split.md": "# Phase 1: S\n\n## Split into\n\n| Phase |\n|---|\n| [1a](phase-1a-a.md) |\n\n## Phase dependencies\n2\n",
        "phase-1a-a.md": leaf("1a"),
        "phase-2-two.md": leaf("2"),
      }),
    );
    expect(planStartProblems(plan, "docs/prds/x")).toEqual(["phase-1-split.md depends on phase 2, which comes later in the plan."]);
  });
});

describe("dependencyIds", () => {
  it.each([
    ["None.", []],
    ["None — this phase stands alone, though it mentions 3.", []],
    ["1 (the notification records); 2a (the retry queue)", ["1", "2a"]],
    ["Phase 1.", ["1"]],
    ["Phases 2a and 2b", ["2a", "2b"]],
    ["2a — card refunds come first", ["2a"]],
    ["- 1\n- 2b\n\n3", ["1", "2b", "3"]],
    ["[Phase 2b](phase-2b-store-credit.md), [the design](technical-design.md)", ["2b"]],
    ["Needs the schema from 2026-10-01 and AC-RET-01, after commit a41c9e2.", []],
    ["Phase 2 must land first because it adds the table.", []],
    ["1 (records (nested) here), 2", ["1", "2"]],
    ["Phase 3 (the dashboard).", ["3"]],
    ["The refund rules land in phase 2, which ships in\nPhase 3.", []],
    ["1 — the records, wrapped\nonto a second line\n\n2", ["1", "2"]],
  ])("reads %j as %j", (text, expected) => {
    expect(dependencyIds(text)).toEqual(expected);
  });

  it("reads no dependencies when the section is absent", () => {
    expect(dependencyIds(undefined)).toEqual([]);
  });
});

describe("the Repositories line (multi-repo AC-REPO-01)", () => {
  const doc = (id: string, line: string, extra = "") => ({ fileName: `phase-${id}-x.md`, markdown: `# Phase ${id}: X\n\n${line}\n\n${extra}## Acceptance criteria covered\nAC-RET-01\n` });
  it("reads the names before the first heading, split at commas, and unions them in first-mention plan order without the PRD's repository", () => {
    const plan = readPhasePlan([
      doc("1", "**Repositories:** returns-api , product"),
      doc("2", "**Repositories:** storefront, returns-api", "## Split into\n| Phase |\n|---|\n| [2a](phase-2a-x.md) |\n\n"),
      doc("2a", ""),
      { fileName: "phase-3-x.md", markdown: "# Phase 3: X\n\n## Acceptance criteria covered\nAC-RET-01\n\n**Repositories:** billing\n" },
    ]);
    expect(plan.problems).toEqual([]);
    expect(plan.phases.map((phase) => [phase.id, phase.repositories])).toEqual([
      ["1", ["returns-api", "product"]],
      ["2", ["storefront", "returns-api"]],
      // A split record's names aren't passed down to its children.
      ["2a", []],
      // A line after the first heading isn't the Repositories line.
      ["3", []],
    ]);
    expect(namedRepositories(plan.phases, "product")).toEqual(["returns-api", "storefront"]);
  });

  it("makes a line with no names, an empty name, a path on one computer or a full remote address a plan problem naming the file (find repositories anywhere AC-NAME-01)", () => {
    const problems = (line: string) => readPhasePlan([doc("1", line)]).problems;
    expect(problems("**Repositories:**")).toEqual(["phase-1-x.md has a Repositories line that names no repository."]);
    expect(problems("**Repositories:** a,,b")).toEqual(["phase-1-x.md has an empty name on its Repositories line."]);
    expect(problems("**Repositories:** acme//storefront")).toEqual(["phase-1-x.md has an empty name on its Repositories line."]);
    const onOneComputer = (name: string) => `phase-1-x.md names ${name}, a path on one computer. Name the repository by the path in its remote address, <owner>/<repository>.`;
    for (const name of ["/Volumes/work/storefront", "~/code/storefront", "../storefront", "..", "C:\\code\\storefront", "C:/code/storefront", "D:storefront", "acme\\storefront"]) expect(problems(`**Repositories:** ${name}`)).toEqual([onOneComputer(name)]);
    expect(problems("**Repositories:** git@github.com:acme-labs/storefront.git")).toEqual(["phase-1-x.md names git@github.com:acme-labs/storefront.git, a full remote address. Name the repository by the path in it, acme-labs/storefront."]);
    expect(problems("**Repositories:** https://github.com/acme-labs/storefront")).toEqual(["phase-1-x.md names https://github.com/acme-labs/storefront, a full remote address. Name the repository by the path in it, acme-labs/storefront."]);
    expect(problems("**Repositories:** git.example.com:acme-labs/storefront")).toEqual(["phase-1-x.md names git.example.com:acme-labs/storefront. Kiln delivers only to GitHub, so it can’t deliver a repository on git.example.com."]);
  });

  it("reads an address path, on any host or with github.com in front, and a folder name, each kept as written (AC-NAME-01)", () => {
    const plan = readPhasePlan([doc("1", "**Repositories:** acme-labs/storefront, GitHub.com:acme/returns-api, platform/payments/billing, notifications")]);
    expect(plan.problems).toEqual([]);
    expect(plan.phases[0]!.repositories).toEqual(["acme-labs/storefront", "GitHub.com:acme/returns-api", "platform/payments/billing", "notifications"]);
  });
});

describe("the Attended and Early merge lines (build preflight AC-ATTEND-01, AC-ATTEND-05)", () => {
  const doc = (id: string, preamble: string, after = "") => ({ fileName: `phase-${id}-x.md`, markdown: `# Phase ${id}: X\n\n${preamble}\n\n## Acceptance criteria covered\nAC-RET-01\n${after}` });
  it("reads each line's trimmed text from before the first heading, closed or not, and an empty line still marks the phase", () => {
    const plan = readPhasePlan([
      doc("1", "**Closed:** 2026-11-01\n**Attended:**   Create the label template in the carrier's console.  "),
      doc("2", "**Early merge:** develop, for AC-RET-04"),
      doc("3", "**Attended:**"),
      doc("4", "```\n**Attended:** inside a code fence\n```", "\n**Attended:** after the first heading\n**Early merge:** main\n"),
    ]);
    expect(plan.problems).toEqual([]);
    expect(plan.phases.map((phase) => [phase.id, phase.closed, phase.attended, phase.earlyMerge])).toEqual([
      ["1", true, "Create the label template in the carrier's console.", undefined],
      ["2", false, undefined, "develop, for AC-RET-04"],
      ["3", false, "", undefined],
      ["4", false, undefined, undefined],
    ]);
  });

  it("never makes a plan fail to read", () => {
    expect(readPhasePlan([doc("1", "**Attended:**\n**Early merge:**")]).problems).toEqual([]);
    expect(planStartProblems(readPhasePlan([doc("1", "**Attended:**\n**Early merge:**")]), "docs/prds/x")).toEqual(planStartProblems(readPhasePlan([doc("1", "")]), "docs/prds/x"));
  });
});

describe("cancelled phases (Kiln Home Next Step AC-READ-01)", () => {
  const cancelledLeaf = (id: string) => `# Phase ${id}: Title ${id}\n**Cancelled:** 2026-12-01 — no longer needed\n\n## Acceptance criteria covered\nAC-X-01\n`;
  const split = (id: string, children: string[]) => `# Phase ${id}: Split\n\n## Split into\n\n| Phase | Covers |\n|---|---|\n${children.map((child) => `| [${child}](phase-${child}-x.md) | x |\n`).join("")}`;

  it("leaves a phase with a Cancelled line before its first section out of the plan, and counts it apart", () => {
    const plan = readPhasePlan(files({ "phase-1-a.md": leaf("1"), "phase-2-b.md": cancelledLeaf("2"), "phase-3-c.md": leaf("3") }));
    expect(plan.problems).toEqual([]);
    expect(leavesOf(plan).map((phase) => phase.id)).toEqual(["1", "3"]);
    expect(cancelledLeavesOf(plan).map((phase) => phase.id)).toEqual(["2"]);
    expect(structureOf(plan).map((phase) => [phase.id, !!phase.cancelled])).toEqual([["1", false], ["2", true], ["3", false]]);
    expect(nextLeaf({ ...plan, phases: plan.phases.map((phase) => (phase.id === "1" ? { ...phase, closed: true } : phase)) })?.id).toBe("3");
  });

  it("reads a Cancelled line only before the first section and outside a code fence", () => {
    const below = readPhasePlan(files({ "phase-1-a.md": "# Phase 1: A\n\n## Notes\n**Cancelled:** later\n" }));
    const fenced = readPhasePlan(files({ "phase-1-a.md": "# Phase 1: A\n\n```\n**Cancelled:** example\n```\n" }));
    expect(leavesOf(below).map((phase) => phase.id)).toEqual(["1"]);
    expect(leavesOf(fenced).map((phase) => phase.id)).toEqual(["1"]);
  });

  it("takes a cancelled split's children out with it, and a split whose every child is cancelled", () => {
    const plan = readPhasePlan(files({
      "phase-1-x.md": leaf("1"),
      "phase-2-x.md": split("2", ["2a", "2b"]).replace("# Phase 2: Split\n", "# Phase 2: Split\n**Cancelled:** 2026-12-01\n"),
      "phase-2a-x.md": leaf("2a"), "phase-2b-x.md": leaf("2b"),
      "phase-3-x.md": split("3", ["3a", "3b"]), "phase-3a-x.md": cancelledLeaf("3a"), "phase-3b-x.md": cancelledLeaf("3b"),
      "phase-4-x.md": split("4", ["4a", "4b"]), "phase-4a-x.md": cancelledLeaf("4a"), "phase-4b-x.md": leaf("4b"),
    }));
    expect(plan.problems).toEqual([]);
    expect(plan.phases.map((phase) => phase.id)).toEqual(["1", "4", "4b"]);
    expect(cancelledLeavesOf(plan).map((phase) => phase.id)).toEqual(["2a", "2b", "3a", "3b", "4a"]);
    // A split record keeps its whole table, so its structure compares unchanged across a cancellation.
    expect(plan.phases.find((phase) => phase.id === "4")?.splitInto).toEqual(["4a", "4b"]);
  });

  it("keeps a plan whose every phase is cancelled phased, with no leaf left to build", () => {
    const plan = readPhasePlan(files({ "phase-1-a.md": cancelledLeaf("1"), "phase-2-b.md": cancelledLeaf("2") }));
    expect(plan.problems).toEqual([]);
    expect(leavesOf(plan)).toEqual([]);
    expect(cancelledLeavesOf(plan)).toHaveLength(2);
    expect(nextLeaf(plan)).toBeUndefined();
  });

  it("lets a phase depend on a cancelled one, needs no criteria of a cancelled leaf, and still names an unknown dependency", () => {
    const plan = readPhasePlan(files({
      "phase-1-a.md": "# Phase 1: A\n**Cancelled:** 2026-12-01\n",
      "phase-2-b.md": leaf("2", "AC-X-01", "1 (the records)"),
      "phase-3-c.md": leaf("3", "AC-X-01", "7 (missing)"),
    }));
    expect(planStartProblems(plan, "docs/prds/x")).toEqual(["phase-3-c.md depends on phase 7, which has no phase document."]);
  });

  it("leaves cancelled documents, a cancelled split's children included, out of the count of the plan's phase documents", () => {
    const names = ["x-prd.md", "phase-1-x.md", "phase-2-x.md", "phase-2a-x.md", "phase-2b-x.md", "phase-3-x.md"];
    const plan = readPhasePlan(files({
      "phase-1-x.md": leaf("1"),
      "phase-2-x.md": split("2", ["2a", "2b"]).replace("# Phase 2: Split\n", "# Phase 2: Split\n**Cancelled:** 2026-12-01\n"),
      "phase-2a-x.md": leaf("2a"), "phase-2b-x.md": leaf("2b"), "phase-3-x.md": cancelledLeaf("3"),
    }));
    expect(phaseDocumentCount(names, plan)).toBe(1);
    expect(phaseDocumentCount(names, undefined)).toBe(5);
    expect(phaseDocumentCount(["phase-1-a.md", "phase-2-b.md"], readPhasePlan(files({ "phase-1-a.md": cancelledLeaf("1"), "phase-2-b.md": cancelledLeaf("2") })))).toBe(0);
  });
});
