/** Coherent saved-document observations and immutable accepted scope for active runs. */
import { readRepositoryName } from "../plan/repository-names.js";
import MarkdownIt, { type Token } from "markdown-it";
import { createHash } from "node:crypto";
import { existsSync, statSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { isAbsolute, posix, relative, resolve, sep, join } from "node:path";
import { requirementManifest } from "../audit/snapshots.js";
import type { RequirementManifest } from "../audit/contracts.js";
import { writeDurableMetadata } from "../control/durable-file.js";
import { markdownLines } from "../plan/markdown-sections.js";
import { isAncestorOf, isPhaseFileName } from "../plan/phase-ids.js";
import { readPhaseDocument } from "../plan/phase-document.js";
import { dependencyIds, leavesOf, lineageProblems, readPhasePlan, planStartProblems, structureOf, type PhaseFile, type PhasePlan } from "../plan/phase-plan.js";
import type { RecordedPlanPhase } from "../state/records.js";

export const PLAN_LIMIT = 8 * 1024 * 1024;
/** A retained baseline carries the active document set plus the shared-checkout and delivery-base sets it was chosen from, each bounded by PLAN_LIMIT. */
export const BASELINE_LIMIT = 3 * PLAN_LIMIT;
export const PHASE_LIMIT = 10_000;
/** Version 5 reads `**Cancelled:**` lines: a cancelled phase is out of the eligible plan (Kiln Home Next Step AC-READ-01). */
export const PLAN_NORMALIZER_VERSION = 5;
export class PlanBaselineWriteFailure extends Error {}
/** A capacity refusal happens before publication; it is not a durability fault. */
export class PlanCapacityError extends Error {
  readonly code = "plan_too_large";
  constructor(readonly limit: number, readonly resource: string) {
    super(`plan_too_large: maximum ${limit} ${resource}. Use a compatible Kiln with sufficient capacity, then check again.`);
  }
}
const markdown = new MarkdownIt();
const digest = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export interface PlanSource {
  path: string;
  digest: string;
  documents: Record<string, string>;
  plan: PhasePlan;
  scopes: Record<string, string>;
  requirements: string;
  manifest: RequirementManifest;
}
export interface PlanBaseline {
  formatVersion: 1;
  normalizerVersion: 1 | 2 | 3 | 4 | 5;
  id: string;
  prdDirectory: string;
  active: PlanSource;
  sources: PlanSource[];
  /** References, not synthetic passing provider receipts. */
  /** `waiverId`: completed or skipped on a waiver, carried as completed while its scope is unchanged (waivers "Continuation executions"); a repository whose work was waived has `waived` and its waived head as `revision`. */
  completions: Record<string, { kind: "kiln" | "external"; waiverId?: string; scopeRepositories?: string[]; revision?: string; doneAt?: string; repositories?: Record<string, { identity: string; revision: string; waived?: true; integration?: { sourceRevision: string; baseRevision: string } }> }>;
}
export interface HandbackNotice { source: string; addedPhaseIds: string[]; remainingCount: number; acceptedAt: string }
export interface PlanReconciliationState {
  baselineId?: string;
  handback?: HandbackNotice;
  check?: { status: "accepted" | "failed"; attemptedAt: string; problem?: string };
}

/** Structural normalization keeps code and link destinations, ignores presentation only. */
export function normalizedScope(content: string, phaseLinks: Map<string, string> = new Map(), documentPath = ""): string {
  // Ignore only the phase parser's historical closure metadata, not arbitrary Closed prose.
  let preamble = true;
  const lines = markdownLines(content.replace(/\r\n?/g, "\n")).filter(line => {
    if (!line.inCodeFence && /^##\s/.test(line.text)) preamble = false;
    return !(preamble && !line.inCodeFence && /^\*\*Closed:\*\*/.test(line.text));
  }).map(line => line.inCodeFence ? line.text : line.text.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)[xX ](\])/, "$1 $2")).join("\n");
  const tokens = markdown.parse(lines, {});
  const flatten = (items: typeof tokens): unknown[] => items.flatMap(token => {
    if (["em_open", "em_close", "strong_open", "strong_close"].includes(token.type)) return [];
    if (["softbreak", "hardbreak"].includes(token.type)) return [{ type: "text", content: " " }];
    if (token.type === "inline") return flatten(token.children ?? []);
    const attrs = token.attrs?.map(([key, value]) => [key, key === "href" ? phaseLinkIdentity(String(value), documentPath, phaseLinks) : value]);
    const text = token.type === "text" ? token.content.replace(/\s+/g, " ") : token.content;
    return [{ type: token.type, tag: token.tag, ...(attrs?.length ? { attrs } : {}), ...(text ? { content: text } : {}), ...(token.type === "fence" ? { info: token.info } : {}) }];
  });
  // Emphasis and wrapping can split adjacent text tokens. Coalesce them before hashing.
  const merged: Record<string, unknown>[] = [];
  for (const item of flatten(tokens) as Record<string, unknown>[]) {
    const previous = merged.at(-1);
    if (item.type === "text" && previous?.type === "text") previous.content = `${previous.content ?? ""}${item.content ?? ""}`;
    else merged.push(item);
  }
  return digest(merged);
}

/** Resolve only repository-local targets; query/fragment bytes remain part of scope. */
function phaseLinkIdentity(href: string, documentPath: string, phaseLinks: Map<string, string>): string {
  const path = href.split(/[?#]/)[0]!;
  if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path)) return href;
  const decoded = decodeURIComponent(path);
  if (posix.isAbsolute(decoded) || decoded.includes("\\") || decoded.includes("\0")) return href;
  const target = posix.normalize(posix.join(posix.dirname(documentPath), decoded));
  if (target === ".." || target.startsWith("../")) return href;
  const id = phaseLinks.get(target);
  return id ? `phase:${id}${href.slice(path.length)}` : href;
}

/** Compare the execution semantics as well as the normalized document words. */
export function phaseScopeDigest(content: string, fileName: string, phaseLinks: Map<string, string>, documentPath = fileName): string {
  const phase = readPhaseDocument(fileName, content);
  return digest({ scope: normalizedScope(content, phaseLinks, documentPath), repositories: phase.repositories, dependencies: dependencyIds(phase.dependenciesText), splitInto: phase.splitInto?.map(child => child.id) });
}

/** Why Kiln did not follow a local Markdown link (Kiln Linked Documents AC-LINK-01). */
export type UnfollowedReason = "not a usable path" | "outside the repository" | "not in this repository" | "a symbolic link" | "not a file"
  /** A pointer's line names the repository its document is in, and the PRD's own has no such file (AC-LINK-02). */
  | `in the ${string} repository`;
/** A local Markdown link Kiln did not follow: the document holding it, the link as written, the path it names and why. */
export interface UnfollowedLink { from: string; href: string; target: string; reason: UnfollowedReason }
/** One link or replacement pointer a document names: its repository path, or why it names none. `repository` is the one a pointer's line names. */
export type DocumentLink = { href: string; required: boolean; repository?: string } & ({ target: string } | { target?: undefined; reason: UnfollowedReason });
const POINTER = /(?:Superseded(?: in part)? by|Replaces(?: in part)?):/;

/** A repository path from a decoded link path, or why it isn't one. `base` is the linking document's directory; pointers name repository paths. */
function linkTarget(decoded: string, base: string): { target: string } | { reason: UnfollowedReason } {
  if (decoded.includes("\\") || decoded.includes("\0")) return { reason: "not a usable path" };
  if (posix.isAbsolute(decoded)) return { reason: "outside the repository" };
  const target = posix.normalize(posix.join(base, decoded));
  return target === ".." || target.startsWith("../") ? { reason: "outside the repository" } : { target };
}

/**
 * The repository a pointer's line names for its document, from the line's text on each side of the path.
 * Only a name directly beside the path counts, or a possessive with a few words between, such as
 * "repository's design, ": one elsewhere may belong to the note or to another path.
 *
 *   namedRepository("Replaces: AC-OLD-01 in the `ledger` repository's ", "")   // "ledger"
 *   namedRepository("Replaces in part: `ledger` repository, ", ", §Retries")    // "ledger"
 *   namedRepository("Replaces: AC-OLD-01 in ", " in the `acme/ledger` repository") // "acme/ledger"
 *   namedRepository("Replaces: AC-OLD-01 (the `ledger` repository only) in ", "")  // undefined
 */
function namedRepository(before: string, after: string): string | undefined {
  return (/`([^`\s]+)`\s+repo(?:sitory)?(?:['’]s\s+(?:(?!\band\b)[^`;(),])*(?:,\s+)?|[,:]?\s+)$/i.exec(before) ?? /^,?\s+(?:in|of|from)\s+(?:the\s+)?`([^`\s]+)`\s+repo(?:sitory)?\b/i.exec(after))?.[1];
}

/** The text of a link's own line before and after it, with code spans in backticks as written. */
function lineAround(tokens: Token[], open: number): [before: string, after: string] {
  const text = (part: Token[]) => part.map(one => one.type === "code_inline" ? `\`${one.content}\`` : /break$/.test(one.type) ? "\n" : one.content).join("");
  const close = tokens.findIndex((one, at) => at > open && one.type === "link_close");
  return [text(tokens.slice(0, open)).split("\n").at(-1)!, text(tokens.slice(close + 1)).split("\n", 1)[0]!];
}

/** A pointer is required unless its line names a repository for it (AC-LINK-02). */
function pointerLink(before: string, after: string): { required: boolean; repository?: string } {
  const repository = namedRepository(before, after);
  return repository === undefined ? { required: true } : { required: false, repository };
}

/**
 * Every local Markdown link and replacement pointer in one of the PRD's own documents, in order.
 * A link titled `kiln:reference` is not listed unless it is a pointer. A pointer's target is
 * required unless its line names a repository for it; every other target is optional (AC-LINK-02).
 *
 *   documentLinks("docs/prds/x/technical-design.md", "[a](../../a.md)")
 *   // [{ href: "../../a.md", required: false, target: "docs/a.md" }]
 */
export function documentLinks(file: string, content: string): DocumentLink[] {
  const links: DocumentLink[] = [];
  for (const block of markdown.parse(content, {})) for (const [index, token] of (block.children ?? []).entries()) {
    if (token.type !== "link_open") continue;
    const pointer = POINTER.test(block.content);
    if (token.attrGet("title") === "kiln:reference" && !pointer) continue;
    const href = token.attrGet("href")?.toString() ?? "";
    const path = href.split(/[?#]/)[0]!;
    if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path)) continue;
    const kind = pointer ? pointerLink(...lineAround(block.children!, index)) : { required: false };
    let decoded: string;
    try { decoded = decodeURIComponent(path); } catch { links.push({ href, ...kind, reason: "not a usable path" }); continue; }
    if (!decoded.endsWith(".md")) continue;
    links.push({ href, ...kind, ...linkTarget(decoded, posix.dirname(file)) });
  }
  for (const match of content.matchAll(/(?:Superseded(?: in part)? by|Replaces(?: in part)?):[^\n]*?`([^`]+\.md)`/g)) {
    const path = match[1]!;
    const before = match[0].slice(0, -(path.length + 2));
    const after = content.slice(match.index + match[0].length).split("\n", 1)[0]!;
    // A path that is a Markdown link's text is that link, read above by where it leads.
    if (/\[[^\]]*$/.test(before) && /^[^[\]]*\][([]/.test(after)) continue;
    const kind = pointerLink(before, after);
    links.push({ href: path, ...kind, ...linkTarget(path, "") });
  }
  return links;
}

/** What the PRD's own documents link to: the documents to read next, and the links already known not to lead anywhere. */
export interface SeedLinks {
  /** Each document the seeds name that is not a seed, in the order they first name it. */
  targets: string[];
  /** The targets a replacement pointer requires, each with the first document that points at it (AC-LINK-02). */
  required: Map<string, string>;
  unfollowed: UnfollowedLink[];
  /** Records every seed link naming `target` as not followed. */
  unfollow(target: string, reason: UnfollowedReason): void;
}

/**
 * The documents the PRD's own documents (`seeds`, path to content) link to or name in a pointer.
 * Kiln reads those and goes no further: a document reached by a link is never parsed, so what
 * Kiln reads grows with the PRD, not with the repository its links reach (AC-LINK-06). A pointer
 * that can't be read as a repository path stops Kiln, unless its line names a repository (AC-LINK-02).
 *
 *   seedLinks({ "docs/prds/x/technical-design.md": "[a](../../a.md)" }).targets
 *   // ["docs/a.md"], whatever docs/a.md links to
 */
export function seedLinks(seeds: Record<string, string>): SeedLinks {
  const citations = new Map<string, { from: string; href: string; elsewhere?: UnfollowedReason }[]>();
  const required = new Map<string, string>();
  const unfollowed: UnfollowedLink[] = [];
  const record = (link: UnfollowedLink) => {
    if (!unfollowed.some(one => one.from === link.from && one.href === link.href && one.reason === link.reason)) unfollowed.push(link);
  };
  for (const [from, content] of Object.entries(seeds)) for (const link of documentLinks(from, content)) {
    const elsewhere = link.repository === undefined ? undefined : `in the ${link.repository} repository` as const;
    if (link.target === undefined) {
      if (link.required) throw requiredLinkError(link, from);
      record({ from, href: link.href, target: link.href, reason: elsewhere ?? link.reason });
      continue;
    }
    if (link.required && !required.has(link.target)) required.set(link.target, from);
    if (Object.hasOwn(seeds, link.target)) continue;
    const citation = { from, href: link.href, ...(elsewhere ? { elsewhere } : {}) };
    const known = citations.get(link.target);
    if (known) known.push(citation);
    else citations.set(link.target, [citation]);
  }
  return {
    targets: [...citations.keys()], required, unfollowed,
    unfollow: (target, reason) => { for (const { from, href, elsewhere } of citations.get(target) ?? []) record({ from, href, target, reason: elsewhere ?? reason }); },
  };
}

/** A required target Kiln cannot follow stops it with the problem; an optional one is recorded (AC-LINK-02). */
export function requiredLinkError(link: DocumentLink & { reason: UnfollowedReason }, from: string): Error {
  return new Error(link.reason === "not a usable path" || link.reason === "outside the repository" ? `Document path escapes repository: ${link.href} (in ${from})` : `Linked document is missing: ${link.target ?? link.href} (in ${from})`);
}

/** The file at a repository path, or why Kiln won't read it. Errors other than absence, such as permissions, propagate. */
function targetFile(root: string, path: string): { file: string } | { reason: UnfollowedReason } {
  // Reject every symlink, including a directory link that happens to lead back inside.
  let cursor = root;
  try {
    for (const part of path.split("/")) { cursor = join(cursor, part); if (lstatSync(cursor).isSymbolicLink()) return { reason: "a symbolic link" }; }
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return { reason: "not in this repository" };
    throw error;
  }
  const target = resolve(root, path);
  if (!realpathSync(target).startsWith(root + sep) || !lstatSync(target).isFile()) return { reason: "not a file" };
  return { file: target };
}

/** What a stop on a pointer's target adds to the path: the document to look in. No line number, because a waiver matches by the problem's text. */
export function pointedAtBy(from: string): string { return ` (named on a "Replaces:" or "Superseded by:" line in ${from})`; }
/** How to write a pointer whose document is in another repository, for a stop on one Kiln can't find. */
export function namingAnotherRepository(path: string): string { return ` If it is in another repository, name that repository on the line: in the \`<repository>\` repository's \`${path}\`.`; }

/** A required document's file; its absence or an unsafe path stops Kiln, as before Kiln Linked Documents. `from` is the document whose pointer names it. */
function safeFile(root: string, path: string, from?: string): string {
  const by = from === undefined ? "" : pointedAtBy(from);
  if (isAbsolute(path) || path.includes("\\") || path.includes("\0") || path.split("/").some(p => p === ".." || !p)) throw new Error(`Document path escapes repository: ${path}`);
  const found = targetFile(root, path);
  if ("file" in found) return found.file;
  if (found.reason === "a symbolic link") throw new Error(`Document symlink is not allowed: ${path}${by}`);
  if (found.reason === "not in this repository") throw new Error(`Linked document is missing: ${path}${by}${by && `.${namingAnotherRepository(path)}`}`);
  throw new Error(`Document is not a repository file: ${path}${by}`);
}

export interface LinkedDocuments { documents: Record<string, string>; unfollowed: UnfollowedLink[] }

/**
 * Reads the PRD's own documents in a checkout, then each local Markdown file they link to, and
 * no further (AC-LINK-06). A link Kiln cannot follow is recorded, never thrown (AC-LINK-01); the
 * PRD's own documents and the replacement pointers in them stay required (AC-LINK-02).
 *
 *   readLinkedDocuments("/home/person/shop", "docs/prds/customer-returns").unfollowed
 *   // [{ from: "docs/prds/customer-returns/technical-design.md", href: "../../../x/a.md", target: "x/a.md", reason: "not in this repository" }]
 */
export function readLinkedDocuments(path: string, prdDirectory: string): LinkedDocuments {
  const root = realpathSync(path);
  if (relative(root, resolve(root, prdDirectory)).startsWith("..")) throw new Error("PRD directory escapes repository.");
  const names = readdirSync(resolve(root, prdDirectory)).sort();
  const phases = names.filter(isPhaseFileName);
  if (!phases.length) throw new Error(`No phase documents in ${path}/${prdDirectory}`);
  if (phases.length > PHASE_LIMIT) throw new PlanCapacityError(PHASE_LIMIT, "phase records");
  const prds = names.filter(n => n.endsWith("-prd.md"));
  if (prds.length !== 1) throw new Error(`Expected one governing PRD in ${path}/${prdDirectory}`);
  const documents: Record<string, string> = {}; let size = 0;
  const seeds = new Set([...phases, ...prds, ...names.filter(n => /technical-design|assumptions|phase-plan/.test(n) && n.endsWith(".md"))].map(n => `${prdDirectory}/${n}`));
  if (![...seeds].some(n => n.includes("technical-design"))) throw new Error(`Missing technical design in ${path}/${prdDirectory}`);
  const read = (name: string, target: string) => {
    size += lstatSync(target).size;
    if (size > PLAN_LIMIT) throw new PlanCapacityError(PLAN_LIMIT, "document bytes");
    return documents[name] = readFileSync(target, "utf8");
  };
  for (const fileName of phases) read(`${prdDirectory}/${fileName}`, safeFile(root, `${prdDirectory}/${fileName}`));
  const structure = readPhasePlan(phases.map(fileName => ({ fileName, markdown: documents[`${prdDirectory}/${fileName}`]! })));
  if (structure.problems.length) throw new Error(structure.problems.join(" "));
  for (const name of seeds) if (documents[name] === undefined) read(name, safeFile(root, name));
  // Every seed is parsed before a target is judged, so each required pointer is known by then.
  const links = seedLinks(documents);
  for (const name of links.targets) {
    if (links.required.has(name)) { read(name, safeFile(root, name, links.required.get(name))); continue; }
    const found = targetFile(root, name);
    if ("file" in found) read(name, found.file);
    else links.unfollow(name, found.reason);
  }
  return { documents, unfollowed: links.unfollowed };
}

/** Read membership and bytes twice. No plan ever combines files from separate observations. */
export function observeActivePlan(path: string, prdDirectory: string): { source: PlanSource; unfollowed: UnfollowedLink[] } {
  const first = readLinkedDocuments(path, prdDirectory); const second = readLinkedDocuments(path, prdDirectory);
  if (digest(first) !== digest(second)) throw new Error(`source_changed: documents changed while reading ${path}; retry the handback.`);
  return { source: planSourceFromDocuments(realpathSync(path), prdDirectory, first.documents), unfollowed: first.unfollowed };
}

/** The active plan alone, for callers that need no unfollowed links. */
export function observePlan(path: string, prdDirectory: string): PlanSource {
  return observeActivePlan(path, prdDirectory).source;
}

/** Shared parser for a coherent saved checkout or one immutable Git tree. */
export function planSourceFromDocuments(path: string, prdDirectory: string, documents: Record<string, string>): PlanSource {
  const phases = Object.keys(documents).filter(file => posix.dirname(file) === prdDirectory && isPhaseFileName(posix.basename(file))).map(file => posix.basename(file));
  if (phases.length > PHASE_LIMIT) throw new PlanCapacityError(PHASE_LIMIT, "phase records");
  const plan = readPhasePlan(phases.map(fileName => ({ fileName, markdown: documents[`${prdDirectory}/${fileName}`]! })));
  const problems = [...plan.problems, ...(plan.problems.length ? [] : planStartProblems(plan, prdDirectory))];
  if (problems.length) throw new Error(problems.join(" "));
  const { links, scopes } = phaseScopes(plan, prdDirectory, documents);
  // File names may change without changing phase identity; requirements are compared separately.
  const requirements = digest(Object.entries(documents).filter(([file]) => !links.has(file)).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([file, bytes]) => [file, normalizedScope(bytes, links, file)]));
  const prdPath = Object.keys(documents).find(file => file.startsWith(`${prdDirectory}/`) && file.endsWith("-prd.md"))!;
  const manifest = requirementManifest(path, prdPath, digest(documents[prdPath]), documents[prdPath]!);
  return { path, digest: digest(documents), documents: documents, plan, scopes, requirements, manifest };
}

/** Each phase's scope digest, and the phase documents' identities its links are compared by. */
function phaseScopes(plan: PhasePlan, prdDirectory: string, documents: Record<string, string>): { links: Map<string, string>; scopes: Record<string, string> } {
  // Cancelled phases keep their identity for links and scope, so a cancellation never looks like a missing document.
  const structure = structureOf(plan);
  const links = new Map(structure.map(phase => [`${prdDirectory}/${phase.fileName}`, phase.id]));
  const scopes = Object.fromEntries(structure.map(phase => {
    const file = `${prdDirectory}/${phase.fileName}`;
    return [phase.id, phaseScopeDigest(documents[file]!, phase.fileName, links, file)];
  }));
  return { links, scopes };
}

/** What a completed phase's scope is compared by: the plan's phases and each one's scope digest. */
export type CompletedScopeSource = Pick<PlanSource, "plan" | "scopes">;

/**
 * One completed phase's scope from the phase documents at the revision it completed at, whether
 * or not they read as a plan there: its own merge back, or a problem a waiver covered, may have
 * left another phase's document, a sibling part or the PRD's other documents broken at that
 * revision, and none of those holds this phase's scope. Only its own line must read
 * ({@link lineageProblems}); the caller still holds the phase to being Closed there and to
 * {@link completedPhaseScopeUnchanged} (Kiln Parallel Phases, "A phase done at a commit where the
 * plan doesn't read").
 *
 *   const original = completedScopeSource("docs/prds/customer-returns", await readPhaseFiles(git, path, directory, revision), "1");
 *   completedPhaseScopeUnchanged(original, active, "1")  // true while phase 1's document, repositories and the splits above it are as it completed them
 */
export function completedScopeSource(prdDirectory: string, files: PhaseFile[], id: string): CompletedScopeSource {
  if (files.length > PHASE_LIMIT) throw new PlanCapacityError(PHASE_LIMIT, "phase records");
  const problems = lineageProblems(files, id);
  if (problems.length) throw new Error(problems.join(" "));
  const plan = readPhasePlan(files);
  return { plan, scopes: phaseScopes(plan, prdDirectory, Object.fromEntries(files.map(file => [`${prdDirectory}/${file.fileName}`, file.markdown]))).scopes };
}

/** Parent additions cover remaining children; removals cannot erase a completed child's scope. */
export function phaseRepositories(source: Pick<PlanSource, "plan">, id: string): string[] {
  return [...new Set(source.plan.phases.filter(phase => phase.id === id || isAncestorOf(phase.id, id)).flatMap(phase => phase.repositories))].sort();
}
/**
 * A name in a completed phase's scope as it is compared: an address path lower-cased, without a
 * host, so every spelling of it matches; a folder name as written (find repositories anywhere, "Names").
 *
 *   scopeKey("github.com:Acme-Labs/Ledger")  // "acme-labs/ledger"
 */
export function scopeKey(name: string): string {
  const read = readRepositoryName(name);
  return read.kind === "path" ? read.addressPath.toLowerCase() : name;
}
export function completedPhaseScopeUnchanged(previous: CompletedScopeSource, current: PlanSource, id: string, scopeRepositories = phaseRepositories(previous, id)): boolean {
  return !completedScopeDifference(previous, current, id, scopeRepositories);
}

function completedScopeDifference(previous: CompletedScopeSource, current: PlanSource, id: string, scopeRepositories = phaseRepositories(previous, id)): string | undefined {
  // Ancestor prose is not leaf scope. Its ordered split identities are: in particular,
  // a parent's historical session must still judge the same first descendant.
  for (const parent of previous.plan.phases.filter(phase => isAncestorOf(phase.id, id) && phase.splitInto)) {
    const before = parent.splitInto!;
    const currentParent = current.plan.phases.find(phase => phase.id === parent.id);
    const after = currentParent?.splitInto;
    if (!after || after[0] !== before[0] || !before.every((child, index) => after.includes(child) && (index === 0 || after.indexOf(child) > after.indexOf(before[index - 1]!)))) {
      return `has a changed split in parent Phase ${parent.id} (${currentParent?.fileName ?? parent.fileName}).`;
    }
  }
  const currentRepositories = new Set(phaseRepositories(current, id).map(scopeKey));
  const missing = scopeRepositories.filter(name => !currentRepositories.has(scopeKey(name)));
  if (missing.length) return `no longer includes the accepted repository scope: ${missing.join(", ")}.`;
  if (previous.scopes[id] !== current.scopes[id]) return "differs from its accepted phase document.";
  return undefined;
}

/** Structural changes are visible even in older runs that only saved the phase list. */
export function completedLeafProblem(id: string, file: string, current: PhasePlan["phases"][number] | undefined, waived = false): string | undefined {
  const label = `Phase ${id} (${current?.fileName ?? file})`;
  if (!current) return `${label} is missing from the current plan.`;
  if (current.splitInto) return `${label} was split after completion.`;
  if (!current.closed && !waived) return `${label} was reopened.`;
  return undefined;
}

export function completedScopeProblems(previous: PlanSource, current: PlanSource, completions: PlanBaseline["completions"] = {}): string[] {
  return leavesOf(previous.plan).filter(p => p.closed).flatMap(old => {
    // A phase cancelled since it completed is out of the plan; the record of its work stays (AC-READ-01).
    if (structureOf(current.plan).some(p => p.id === old.id && p.cancelled)) return [];
    const found = current.plan.phases.find(p => p.id === old.id);
    const structural = completedLeafProblem(old.id, old.fileName, found);
    if (structural) return [structural];
    const receipt = completions[old.id];
    const difference = completedScopeDifference(previous, current, old.id, receipt?.scopeRepositories);
    if (!difference) return [];
    const revision = receipt?.revision ? ` Compare with completion revision ${receipt.revision}.` : "";
    return [`Phase ${old.id} (${found!.fileName}) ${difference}${revision}`];
  });
}

export function retainBaseline(directory: string, baseline: Omit<PlanBaseline, "id">): PlanBaseline {
  if (baseline.normalizerVersion === PLAN_NORMALIZER_VERSION && Object.values(baseline.completions).some(receipt => !Array.isArray(receipt.scopeRepositories))) throw new Error("baseline_unavailable: Restore the immutable completed repository scope before retaining this plan.");
  const value: PlanBaseline = { ...baseline, id: digest(baseline) };
  if (Buffer.byteLength(JSON.stringify(value, null, 2)) + 1 > BASELINE_LIMIT) throw new PlanCapacityError(BASELINE_LIMIT, "retained baseline bytes");
  const path = join(directory, "plans", `${value.id}.json`);
  if (!existsSync(path)) {
    try { writeDurableMetadata(path, value); }
    catch (error) { throw new PlanBaselineWriteFailure(`Plan evidence publication needs restart: ${(error as Error).message}`, { cause: error }); }
  }
  return value;
}
export function readBaseline(directory: string, id: string): PlanBaseline {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error("Invalid retained plan identity.");
  const path = join(directory, "plans", `${id}.json`);
  if (statSync(path).size > BASELINE_LIMIT) throw new PlanCapacityError(BASELINE_LIMIT, "retained baseline bytes");
  const value = JSON.parse(readFileSync(path, "utf8")) as PlanBaseline;
  const { id: stored, ...body } = value;
  if (value.formatVersion !== 1 || ![1, 2, 3, 4, PLAN_NORMALIZER_VERSION].includes(value.normalizerVersion) || digest(body) !== stored || stored !== id) throw new Error("Retained plan is damaged or requires a newer Kiln.");
  return value;
}

/** Recompute from immutable original bytes and publish a new comparison identity. */
export async function comparisonBaseline(directory: string, id: string, history?: { repositoryName: string; read(revision: string): Promise<PlanSource> }): Promise<PlanBaseline> {
  const original = readBaseline(directory, id);
  if (original.normalizerVersion === PLAN_NORMALIZER_VERSION) return original;
  const { id: _id, ...body } = original; void _id;
  const reparse = (source: PlanSource) => planSourceFromDocuments(source.path, original.prdDirectory, source.documents);
  const active = reparse(original.active);
  const revisions = new Map<string, Promise<PlanSource>>();
  const completions = { ...body.completions };
  for (const [phaseId, receipt] of Object.entries(completions)) {
    // A completed phase cancelled since keeps its receipt as it was; it is no longer scheduled or compared.
    if (structureOf(active.plan).some(phase => phase.id === phaseId && phase.cancelled)) continue;
    const splitCompletion = active.plan.phases.some(phase => isAncestorOf(phase.id, phaseId) && phase.splitInto);
    if (receipt.scopeRepositories && !splitCompletion) continue;
    const revision = history && (receipt.repositories?.[history.repositoryName]?.revision ?? receipt.revision);
    if (!history || !revision) throw new Error(`baseline_unavailable: Phase ${phaseId} needs its original completion revision to recover historical repository/split scope. Restore that receipt/revision, then check again.`);
    if (!revisions.has(revision)) revisions.set(revision, history.read(revision));
    const source = await revisions.get(revision)!;
    if (!source.plan.phases.some(phase => phase.id === phaseId && phase.closed && !phase.splitInto) || !completedPhaseScopeUnchanged(source, active, phaseId, receipt.scopeRepositories ?? phaseRepositories(source, phaseId))) throw new Error(`baseline_unavailable: Phase ${phaseId} does not match its immutable completion scope at ${revision}. Reconcile the historical receipt and plan, then check again.`);
    completions[phaseId] = { ...receipt, scopeRepositories: receipt.scopeRepositories ?? phaseRepositories(source, phaseId) };
  }
  return retainBaseline(directory, { ...body, completions, normalizerVersion: PLAN_NORMALIZER_VERSION, active, sources: original.sources.map(reparse) });
}

/** Used only for presentation/comparison, never to infer historical completion evidence. */
export function addedLeaves(previous: RecordedPlanPhase[] | undefined, current: PhasePlan): string[] {
  return previous ? leavesOf(current).filter(p => !p.closed && !previous.some(old => old.id === p.id)).map(p => p.id) : [];
}
