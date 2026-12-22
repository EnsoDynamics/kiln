const LABEL = "(?:brief|business intent|requirements intake)";
const LEADING_LABEL = new RegExp(`^${LABEL}(?::|\\s+[—–-]\\s)\\s*`, "i");
const TRAILING_LABEL = new RegExp(`(?::|\\s[—–-])\\s*${LABEL}$`, "i");

const firstHeading = (markdown: string) => markdown.match(/^#\s+(.+?)\s*$/m)?.[1];

/**
 * The name source material gives its work, without the label saying which document it is: "Brief",
 * "Business Intent" or "Requirements Intake", before or after the name, set off by a colon or dash.
 *
 *   withoutDocumentLabel("Order changes: Business Intent")  // "Order changes"
 */
export function withoutDocumentLabel(heading: string): string {
  return heading.replace(LEADING_LABEL, "").replace(TRAILING_LABEL, "").trim();
}

/** The name in a brief's or intake record's first heading; undefined when it gives none. */
export function sourceTitle(markdown: string): string | undefined {
  return withoutDocumentLabel(firstHeading(markdown) ?? "") || undefined;
}

/** The title in a PRD's first heading, `# PRD: {Title}`; undefined when it gives none. */
export function prdTitle(markdown: string): string | undefined {
  return firstHeading(markdown)?.replace(/^PRD:\s*/i, "").trim() || undefined;
}
