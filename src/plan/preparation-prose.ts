import MarkdownIt from "markdown-it";
import { PHASE_ID_SOURCE as id } from "./phase-ids.js";

export interface SourceSpan { file: string; line: number; endLine: number; text: string }
export interface ProseSpan extends SourceSpan { section: string; links: string[] }
const markdown = new MarkdownIt();

/** Shares MarkdownIt's token structure with the scope normalizer; quotes/fences cannot grant work. */
export function proseSpans(file: string, content: string): ProseSpan[] {
  const tokens = markdown.parse(content, {}); let section = ""; let quoted = 0;
  const result: ProseSpan[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.type === "blockquote_open") quoted++;
    if (token.type === "blockquote_close") quoted--;
    if (quoted || token.type !== "inline") continue;
    const text = (token.children ?? []).map(child => child.type === "code_inline" ? `\`${child.content}\`` : ["softbreak", "hardbreak"].includes(child.type) ? " " : child.type === "text" ? child.content : "").join("").replace(/\s+/g, " ").trim();
    if (tokens[i - 1]?.type === "heading_open") { if (["h1", "h2"].includes(tokens[i - 1]!.tag)) section = text; continue; }
    const line = (token.map?.[0] ?? 0) + 1;
    result.push({ file, line, endLine: token.map?.[1] ?? line, text, section, links: (token.children ?? []).flatMap(child => child.type === "link_open" && child.attrGet("href") ? [String(child.attrGet("href"))] : []) });
  }
  return result;
}

/** The prose that introduces a merge preparation, before any operands or authority are checked. */
export function preparationOpening(text: string): { prerequisites: string[]; statement: string } | undefined {
  const opening = new RegExp(`^First step: merge (Phase ${id}(?: and Phase ${id})*)(?: and the whole-PRD test audit)?[.:]?(?:\\s+|$)`, "i").exec(text);
  if (!opening) return undefined;
  return {
    prerequisites: [...opening[1]!.matchAll(new RegExp(`Phase (${id})`, "gi"))].map(match => match[1]!),
    statement: text.slice(opening[0].length),
  };
}

export function preparationNotes(spans: ProseSpan[]): ProseSpan[] {
  return spans.filter(span => span.section === "Phase-specific notes");
}
