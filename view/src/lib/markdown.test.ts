import { describe, expect, it } from "vitest";
import { documentHtml } from "./markdown.js";

describe("documentHtml (Kiln Follow Your Run UI AC-PLAN-05)", () => {
  it("draws tables, and HTML as text", () => {
    const html = documentHtml("| A |\n|--:|\n| b |\n\n<script>x</script>");
    expect(html).toContain("<td>b</td>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
  it("draws an image as its words", () => expect(documentHtml("![The <card>](mockups/card.png)")).toBe("<p>The &lt;card&gt;</p>\n"));
  it("keeps the words of a link to another document, and opens an outside one in its own tab", () =>
    expect(documentHtml("[the **PRD**](returns-prd.md), [a site](https://example.com) and [up](#top)")).toBe('<p>the <strong>PRD</strong>, <a href="https://example.com" target="_blank" rel="noreferrer">a site</a> and up</p>\n'));
});
