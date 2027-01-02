// The session's final message drawn as CommonMark (paragraphs, emphasis, code, lists, links), as
// the Needs you mockup draws it, with raw HTML escaped and shown as text: the words are the
// session's own, unchanged, and only their Markdown is drawn (PRD AC-STOP-02, AC-STOP-04;
// technical design, "How a session ended").

import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt("commonmark", { html: false, linkify: false });

/**
 *   finalMessageHtml("**Done.** See `x`")  // "<p><strong>Done.</strong> See <code>x</code></p>\n"
 *   finalMessageHtml("<b>hi</b>")          // "<p>&lt;b&gt;hi&lt;/b&gt;</p>\n"
 */
export function finalMessageHtml(text: string): string {
  return markdown.render(text);
}

const documents = new MarkdownIt("commonmark", { html: false, linkify: false }).enable("table");
// A document's links to its neighbours lead nowhere on Kiln's own address, so only their words are drawn. The page's
// security policy refuses outside images and inline styles, so an image is drawn as its words and a cell unaligned.
documents.renderer.rules.image = (tokens, index) => documents.utils.escapeHtml(tokens[index]!.content);
documents.core.ruler.push("what_the_page_can_show", (state) => {
  for (const block of state.tokens) {
    if (block.type === "th_open" || block.type === "td_open") block.attrs = null;
    const outside: boolean[] = [];
    block.children = block.children?.filter((token) => {
      if (token.type === "link_open") {
        outside.push(/^https?:\/\//i.test(String(token.attrGet("href") ?? "")));
        token.attrSet("target", "_blank");
        token.attrSet("rel", "noreferrer");
        return outside.at(-1)!;
      }
      return token.type === "link_close" ? outside.pop()! : true;
    }) ?? null;
  }
});

/**
 * A document of the PRD, or a part of one, with its tables (Kiln Follow Your Run UI AC-PLAN-05).
 *
 *   documentHtml("See [the PRD](returns-prd.md)")  // "<p>See the PRD</p>\n"
 */
export function documentHtml(text: string): string {
  return documents.render(text);
}
