// The phase plan: every phase document in plan order, with the structural checks that make a
// plan read and the start checks run on it (technical design, "The Plan Reader";
// PRD AC-START-02). Wording of each problem: assumptions UI-010 item 10.

import { readPhaseDocument, type ModelTier, type PhaseDocument } from "./phase-document.js";
import { firstLink, linkedFileName } from "./markdown-sections.js";
import { idTextFromFileName, isAncestorOf, isPhaseFileName, isPhaseId, parentId } from "./phase-ids.js";

export interface PlannedPhase {
  id: string;
  fileName: string;
  title: string;
  closed: boolean;
  /** The repositories its `**Repositories:**` line names (multi-repo AC-REPO-01). */
  repositories: string[];
  /** The `**Attended:**` line's text, when the document has one (build preflight AC-ATTEND-01). Display only. */
  attended?: string;
  /** The `**Early merge:**` line's text, when the document has one (AC-ATTEND-05). Display only. */
  earlyMerge?: string;
  mergePrerequisites?: string[];
  /** The `**Model tier:**` line's tier and reason (Kiln Phase Model Tiers AC-TIER-01). Display and model choice only. */
  modelTier?: ModelTier;
  /** Child ids in `## Split into` order, for a split record; undefined for a leaf. */
  splitInto: string[] | undefined;
  citedCriteria: string[];
  dependenciesText: string | undefined;
  /**
   * Only in {@link PhasePlan.structure}: the phase is out of the plan, by its own `**Cancelled:**`
   * line, a cancelled ancestor's, or because every child of its split is out (AC-READ-01).
   */
  cancelled?: true;
}

export interface PhasePlan {
  /**
   * The eligible phases in plan order: a split record, then its children in its slot. A cancelled
   * phase (AC-READ-01) is left out, so every consumer of executable work sees only eligible leaves.
   * A split record keeps its whole `splitInto` list, cancelled children included.
   */
  phases: PlannedPhase[];
  /**
   * Every readable phase in plan order, cancelled ones marked: for counting cancellations and
   * checking structure. Absent from a plan saved before Kiln read cancellations; see {@link structureOf}.
   */
  structure?: PlannedPhase[];
  /** Problems that stop the plan from reading (unparseable or duplicate ids, unlisted or missing children). */
  problems: string[];
}

export interface PhaseFile {
  fileName: string;
  markdown: string;
}

/**
 * Reads the plan from the PRD directory's `phase-*.md` files.
 *
 *   const plan = readPhasePlan([{ fileName: "phase-1-intake.md", markdown }]);
 *   plan.phases.filter((phase) => !phase.splitInto)  // the leaves, in plan order
 */
export function readPhasePlan(files: PhaseFile[]): PhasePlan {
  const problems: string[] = [];
  const documents = files
    .filter((file) => isPhaseFileName(file.fileName))
    .sort((a, b) => (a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0))
    .map((file) => readPhaseDocument(file.fileName, file.markdown));

  const byId = new Map<string, PhaseDocument>();
  for (const document of documents) {
    if (!isPhaseId(document.idText)) {
      problems.push(`${document.fileName} has a phase id Kiln can't read: "${document.idText}".`);
      continue;
    }
    const existing = byId.get(document.idText);
    if (existing) {
      problems.push(`${existing.fileName} and ${document.fileName} both have phase id ${document.idText}.`);
      continue;
    }
    byId.set(document.idText, document);
    if (document.repositoriesProblem !== undefined) problems.push(document.repositoriesProblem);
  }

  for (const document of byId.values()) {
    for (const row of document.splitInto ?? []) {
      if (parentId(row.id) !== document.idText) {
        problems.push(`${document.fileName} lists ${row.id}, which isn't one of its child phases.`);
      } else if (!byId.has(row.id)) {
        problems.push(`${document.fileName} lists ${row.id}, which has no file.`);
      }
    }
    const parent = parentId(document.idText);
    if (parent === undefined) continue;
    const parentDocument = byId.get(parent);
    if (!parentDocument) {
      problems.push(`${document.fileName} is phase ${document.idText}, but there is no phase ${parent} document to list it.`);
    } else if (!parentDocument.splitInto?.some((row) => row.id === document.idText)) {
      problems.push(`${document.fileName} is phase ${document.idText}, but ${parentDocument.fileName} doesn't list it under ## Split into.`);
    }
  }

  const structure: PlannedPhase[] = [];
  // Returns whether the phase stays in the plan: not cancelled itself or by an ancestor, and, for a split record, some child stays.
  const visit = (document: PhaseDocument, ancestorCancelled: boolean): boolean => {
    const phase = toPlannedPhase(document);
    structure.push(phase);
    let out = ancestorCancelled || document.cancelled;
    let children = 0;
    let anyChildStays = false;
    for (const row of document.splitInto ?? []) {
      const child = byId.get(row.id);
      if (child && parentId(row.id) === document.idText && !structure.some((one) => one.id === row.id)) {
        children++;
        anyChildStays = visit(child, out) || anyChildStays;
      }
    }
    if (children > 0 && !anyChildStays) out = true;
    if (out) phase.cancelled = true;
    return !out;
  };
  const topLevel = [...byId.values()]
    .filter((document) => parentId(document.idText) === undefined)
    .sort((a, b) => Number.parseInt(a.idText, 10) - Number.parseInt(b.idText, 10));
  for (const document of topLevel) visit(document, false);

  const phases = structure.filter((phase) => !phase.cancelled);
  return { phases, structure, problems };
}

/**
 * What keeps one phase's own line from reading: the phase and each phase it was split from need
 * one document each, with a Repositories line that reads, and each must be listed by the one
 * above it. Nothing else in the plan is judged, so this holds where the plan as a whole doesn't
 * read. Worded as {@link readPhasePlan} words the same problems.
 *
 *   lineageProblems(files, "2a")  // ["phase-2a-queue.md is phase 2a, but phase-2-retries.md doesn't list it under ## Split into."]
 */
export function lineageProblems(files: PhaseFile[], id: string): string[] {
  const problems: string[] = [];
  let child: PhaseDocument | undefined;
  for (let current: string | undefined = id; current !== undefined; current = parentId(current)) {
    const found = files.filter((file) => idTextFromFileName(file.fileName) === current).sort((a, b) => (a.fileName < b.fileName ? -1 : 1));
    if (found.length > 1) problems.push(`${found[0]!.fileName} and ${found[1]!.fileName} both have phase id ${current}.`);
    if (found.length === 0 && child) problems.push(`${child.fileName} is phase ${child.idText}, but there is no phase ${current} document to list it.`);
    if (found.length !== 1) break;
    const document = readPhaseDocument(found[0]!.fileName, found[0]!.markdown);
    if (document.repositoriesProblem !== undefined) problems.push(document.repositoriesProblem);
    if (child && !document.splitInto?.some((row) => row.id === child!.idText)) {
      problems.push(`${child.fileName} is phase ${child.idText}, but ${document.fileName} doesn't list it under ## Split into.`);
    }
    child = document;
  }
  return problems;
}

/**
 * Every readable phase in plan order, cancelled ones marked; for a plan saved before Kiln read
 * cancellations, its phases.
 *
 *   structureOf(plan).filter((phase) => phase.cancelled)  // the phases out of the plan
 */
export function structureOf(plan: PhasePlan): PlannedPhase[] {
  return plan.structure ?? plan.phases;
}

/**
 * The cancelled leaves, in plan order: counted apart from the built ones, never built and never
 * left to build (AC-READ-01).
 *
 *   cancelledLeavesOf(plan).length  // 1, as in "11 phases built, 1 cancelled"
 */
export function cancelledLeavesOf(plan: PhasePlan): PlannedPhase[] {
  return structureOf(plan).filter((phase) => phase.cancelled && phase.splitInto === undefined);
}

/**
 * The phase documents still in the plan: every phase file named, less the ones the plan read as
 * cancelled, which a count of the plan's documents leaves out (AC-READ-01).
 *
 *   phaseDocumentCount(["phase-1-a.md", "phase-2-b.md"], plan)  // 1 when phase 2 is cancelled
 */
export function phaseDocumentCount(fileNames: string[], plan: PhasePlan | undefined): number {
  const phaseFiles = fileNames.filter(isPhaseFileName);
  const cancelled = plan ? new Set(structureOf(plan).filter((phase) => phase.cancelled).map((phase) => phase.fileName)) : new Set<string>();
  return phaseFiles.filter((fileName) => !cancelled.has(fileName)).length;
}

function toPlannedPhase(document: PhaseDocument): PlannedPhase {
  return {
    id: document.idText,
    fileName: document.fileName,
    title: document.title,
    closed: document.closed,
    repositories: document.repositories,
    ...(document.attended === undefined ? {} : { attended: document.attended }),
    ...(document.earlyMerge === undefined ? {} : { earlyMerge: document.earlyMerge }),
    ...(document.mergePrerequisites ? { mergePrerequisites: document.mergePrerequisites } : {}),
    ...(document.modelTier === undefined ? {} : { modelTier: document.modelTier }),
    splitInto: document.splitInto?.map((row) => row.id),
    citedCriteria: document.citedCriteria,
    dependenciesText: document.dependenciesText,
  };
}

/**
 * The named repositories: every phase document's names other than the PRD's repository's own,
 * compared exactly, in first-mention plan order (multi-repo AC-REPO-01). A split record's names
 * count like any other's.
 *
 *   namedRepositories(plan, "product")  // ["returns-api", "storefront"]
 */
export function namedRepositories(phases: { repositories: string[] }[], prdRepositoryName: string): string[] {
  const names: string[] = [];
  for (const phase of phases) {
    for (const name of phase.repositories) if (name !== prdRepositoryName && !names.includes(name)) names.push(name);
  }
  return names;
}

/** The eligible leaves (phases with no `## Split into` table and not cancelled), in plan order. */
export function leavesOf(plan: PhasePlan): PlannedPhase[] {
  return plan.phases.filter((phase) => phase.splitInto === undefined);
}

/**
 * The start checks that look at the plan's content: every eligible leaf cites at least one
 * acceptance criterion, and every dependency names an earlier phase that has a document. A
 * cancelled phase still counts as having a document; it contributes no work. Only run on a plan
 * with no structural problems, since plan order is undefined otherwise.
 */
export function planStartProblems(plan: PhasePlan, prdDirectoryFromRoot: string): string[] {
  const problems: string[] = [];
  for (const leaf of leavesOf(plan)) {
    if (leaf.citedCriteria.length === 0) problems.push(`${prdDirectoryFromRoot}/${leaf.fileName} cites no acceptance criteria.`);
  }
  const position = new Map(structureOf(plan).map((phase, index) => [phase.id, index]));
  for (const phase of plan.phases) {
    for (const dependency of dependencyIds(phase.dependenciesText)) {
      if (dependency === phase.id || isAncestorOf(dependency, phase.id) || isAncestorOf(phase.id, dependency)) continue;
      const dependencyPosition = position.get(dependency);
      if (dependencyPosition === undefined) {
        problems.push(`${phase.fileName} depends on phase ${dependency}, which has no phase document.`);
      } else if (dependencyPosition > position.get(phase.id)!) {
        problems.push(`${phase.fileName} depends on phase ${dependency}, which comes later in the plan.`);
      }
    }
  }
  return problems;
}

/**
 * The phase ids a `## Phase dependencies` section names, in the form phase-split writes:
 * `1 (the notification records); 2a (the retry queue)`. Prose isn't read: an item counts only
 * when it is nothing but an id, optionally after `Phase`/`Phases`, optionally followed by a
 * period or by ` — ` and a description.
 *
 *   dependencyIds("None.")                                   // []
 *   dependencyIds("1 (the records); Phases 2a and 2b")       // ["1", "2a", "2b"]
 *   dependencyIds("Needs the schema from 2026-10-01.")       // []
 */
export function dependencyIds(text: string | undefined): string[] {
  if (text === undefined) return [];
  if (/^None\b/i.test(text.trim())) return [];

  // Links first, so dropping parenthesized text doesn't take their targets with it.
  let flattened = text.replace(/\[([^\]]*)\]\(([^)]*)\)/g, (whole: string, linkText: string) => {
    const link = firstLink(whole);
    const fileName = link ? linkedFileName(link.href) : "";
    return isPhaseFileName(fileName) ? (idTextFromFileName(fileName) ?? linkText) : linkText;
  });
  let previous;
  do {
    previous = flattened;
    flattened = flattened.replace(/\([^()]*\)/g, "");
  } while (flattened !== previous);
  flattened = flattened.replace(/[ \t]+([.;,])/g, "$1");

  // Items break at blank lines and list bullets; a hard-wrapped line continues the one before.
  const chunks: string[] = [];
  let current: string | undefined;
  for (const line of flattened.split(/\r?\n/)) {
    if (line.trim() === "") {
      current = undefined;
    } else if (/^\s*[-*+]\s+/.test(line) || current === undefined) {
      current = line.replace(/^\s*[-*+]\s+/, "");
      chunks.push(current);
    } else {
      current = `${current} ${line.trim()}`;
      chunks[chunks.length - 1] = current;
    }
  }

  const ids: string[] = [];
  for (const chunk of chunks) {
    for (const rawItem of chunk.split(/;|,|\sand\s/)) {
      const item = rawItem.trim().replace(/^Phases?\s+/i, "");
      const match = /^(\d+(?:[a-z]+\d+)*[a-z]*)(?:\.|\s+—\s+.*)?$/.exec(item);
      if (match && !ids.includes(match[1]!)) ids.push(match[1]!);
    }
  }
  return ids;
}
