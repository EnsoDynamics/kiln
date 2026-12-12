// What the home screen reads from a PRD file itself (Kiln Home Status and Navigation AC-TRACK-05,
// AC-DONE-02): whether a PRD built whole in one session is closed, and the paragraph that says what
// the work is.

import { headingText, markdownLines } from "../plan/markdown-sections.js";

/**
 * Whether the PRD carries a `**Closed:**` line before its first `##` heading, read as a phase
 * document's is: the line the Enso Method writes when one session builds the whole PRD (AC-DONE-02).
 *
 *   prdClosed("# PRD: Returns\n\n**Closed:** 2026-11-02\n\n## Summary\n…")  // true
 *   prdClosed("# PRD: Returns\n\n## Summary\n\n**Closed:** 2026-11-02")      // false
 */
export function prdClosed(markdown: string): boolean {
  const lines = markdownLines(markdown);
  const first = lines.findIndex(line => !line.inCodeFence && /^##\s/.test(line.text));
  return (first === -1 ? lines : lines.slice(0, first)).some(line => !line.inCodeFence && line.text.startsWith("**Closed:**"));
}

/**
 * The commit a PRD's `**Closed:**` line links, as a commit address's SHA: a closure written after the
 * build, as when a missing line is restored, names the commit its build landed with, so the date the
 * line was written is not taken for the delivery's (Kiln Home Next Step AC-READ-03, technical design
 * "Finding the build's landing commit"). Undefined when the line links no commit.
 *
 *   prdClosedReference("# PRD: Returns\n\n**Closed:** 2026-12-06 · [landed in 361d5412](https://github.com/o/r/commit/361d5412)\n")  // "361d5412"
 */
export function prdClosedReference(markdown: string): string | undefined {
  const lines = markdownLines(markdown);
  const first = lines.findIndex(line => !line.inCodeFence && /^##\s/.test(line.text));
  const closed = (first === -1 ? lines : lines.slice(0, first)).find(line => !line.inCodeFence && line.text.startsWith("**Closed:**"));
  return closed ? /\]\([^)\s]*\/commit\/([0-9a-f]{7,40})\)/i.exec(closed.text)?.[1] : undefined;
}

/**
 * The first paragraph under the PRD's `## Summary` heading as plain text, or undefined with no
 * Summary or nothing under it before the next heading (AC-TRACK-05). A link keeps its text;
 * emphasis and code marks are dropped; the paragraph's lines are joined with spaces.
 *
 *   summaryOf("# PRD: Returns\n\n## Summary\n\nCustomers **start** a [return](r.md)\nby email.\n\nMore.")  // "Customers start a return by email."
 */
export function summaryOf(markdown: string): string | undefined {
  const lines = markdownLines(markdown);
  const start = lines.findIndex(line => headingText(line, 2)?.toLowerCase() === "summary");
  if (start === -1) return undefined;
  const paragraph: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.inCodeFence && /^#{1,6}\s/.test(line.text)) break;
    if (line.inCodeFence || !line.text.trim()) { if (paragraph.length) break; continue; }
    paragraph.push(line.text.trim());
  }
  const text = plain(paragraph.join(" "));
  return text || undefined;
}

/** Markdown inline marks reduced to plain text: links and images keep their text, and emphasis and code marks go. */
function plain(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?![\w*])/g, "$1$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
