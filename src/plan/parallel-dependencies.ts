import { firstLink, linkedFileName } from "./markdown-sections.js";
import { isAncestorOf, idTextFromFileName, parentId, PHASE_ID_SOURCE } from "./phase-ids.js";
import { structureOf, type PhasePlan } from "./phase-plan.js";

export type PhaseWaits = string[] | "every_earlier";

const idList = new RegExp(String.raw`^(?:Phases?\s+)?(${PHASE_ID_SOURCE})(?:(?:\s*,\s*(?:and\s+)?|\s+and\s+)(?:Phases?\s+)?${PHASE_ID_SOURCE})*`, "i");
const namedId = new RegExp(String.raw`\b${PHASE_ID_SOURCE}\b`, "gi");
const description = /^(?:\s+[—–-]\s+|:\s+)\S.*$/;

/** Strictly read the whole list for parallel scheduling. The Start checks keep their lenient reader. */
function readWaits(text: string | undefined): PhaseWaits {
  if (!text?.trim()) return "every_earlier";
  let invalidLink = false;
  const flattened = text.replace(/\*\*|__/g, "").replace(/\[[^\]]*\]\([^)]*\)/g, (markdown) => {
    const link = firstLink(markdown);
    let id: string | undefined;
    try { if (link) id = idTextFromFileName(linkedFileName(link.href)); }
    catch (error) { if (!(error instanceof URIError)) throw error; }
    if (id === undefined) invalidLink = true;
    return id ?? "";
  }).trim();
  if (invalidLink) return "every_earlier";
  if (/^None\.?$/i.test(flattened)) return [];
  if (/^None\b/i.test(flattened)) return "every_earlier";

  let depth = 0;
  let outside = "";
  for (const character of flattened) {
    if (character === "(") depth++;
    else if (character === ")") {
      if (--depth < 0) return "every_earlier";
    } else if (depth === 0) outside += character;
  }
  if (depth !== 0) return "every_earlier";

  const items = outside
    .split(/;|\r?\n[ \t]*\r?\n|(?:^|\r?\n)[ \t]*[-*+]\s+/)
    .map(item => item.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (!items.length || /;\s*;/.test(outside)) return "every_earlier";
  const ids = new Set<string>();
  for (const item of items) {
    const list = idList.exec(item)?.[0];
    if (!list) return "every_earlier";
    const rest = item.slice(list.length).trimEnd();
    if (rest !== "" && rest !== "." && !(description.test(rest) && !rest.match(namedId))) return "every_earlier";
    for (const id of list.match(namedId) ?? []) ids.add(id.toLowerCase());
  }
  return [...ids];
}

/** Resolve references to earlier split rows into eligible leaves, inheriting each split ancestor's waits. */
export function parallelDependencies(plan: PhasePlan): Map<string, PhaseWaits> {
  const structure = structureOf(plan);
  const positions = new Map(structure.map((phase, index) => [phase.id, index]));
  const leaves = structure.filter(phase => phase.splitInto === undefined && !phase.cancelled);
  const waits = new Map<string, PhaseWaits>();
  const expanded = new Map<string, string[]>();
  for (const [index, phase] of structure.entries()) {
    const read = readWaits(phase.dependenciesText);
    const own = read === "every_earlier" || read.some(id => (positions.get(id) ?? Infinity) >= index || isAncestorOf(id, phase.id))
      ? "every_earlier" : read;
    const dependencies = own === "every_earlier"
      ? leaves.filter(leaf => positions.get(leaf.id)! < index).map(leaf => leaf.id)
      : own.flatMap(id => leaves.filter(leaf => leaf.id === id || isAncestorOf(id, leaf.id)).map(leaf => leaf.id));
    const inherited = expanded.get(parentId(phase.id) ?? "") ?? [];
    const all = [...new Set([...inherited, ...dependencies])];
    expanded.set(phase.id, all);
    waits.set(phase.id, own === "every_earlier" ? own : all);
  }
  return waits;
}
