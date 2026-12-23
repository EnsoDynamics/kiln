// The links Kiln didn't follow, before a start and during the run (Kiln Linked Documents AC-LINK-04),
// in the Settings tab's Branch section (Kiln Follow Your Run UI AC-KEEP-01).
import { describe, expect, it } from "vitest";
import { documentsFoundSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { settingRow } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const body = (snapshot: ReturnType<typeof documentsFoundSnapshot>) => renderPage({ snapshot, config: { token: "t", base: "/customer-returns" }, connected: true }).body;
const words = (snapshot: ReturnType<typeof documentsFoundSnapshot>) => text(renderPage({ snapshot, config: { token: "t", base: "/customer-returns" }, connected: true }).body);

describe("Documents found and links Kiln won't follow", () => {
  it("lists each link in the Branch section, with the document that links to it, and keeps it out of the checks", () => {
    const page = body(documentsFoundSnapshot({ documents: { unfollowedLinks: [{ target: "billing-service/docs/event-history.md", from: "docs/prds/customer-returns/technical-design.md", reason: "not in this repository" }] } }));
    expect(text(settingRow(page, "branch"))).toContain("Linked documents 1 not followed. Kiln starts anyway and tells the agent. billing-service/docs/event-history.md linked from docs/prds/customer-returns/technical-design.md · not in this repository");
    expect(text(page).split("Linked documents")).toHaveLength(2);
  });

  it("leaves Start as it is", () => {
    const link = { target: "billing-service/docs/event-history.md", from: "docs/prds/customer-returns/technical-design.md", reason: "not in this repository" };
    const withLink = body(documentsFoundSnapshot({ documents: { unfollowedLinks: [link] } }));
    const start = (markup: string) => /<button[^>]*class="start [^>]*>Start<\/button>/.exec(markup)?.[0];
    expect(start(withLink)).toBeDefined();
    expect(start(withLink)).toBe(start(body(documentsFoundSnapshot())));
  });

  it("lists every link it is given, each once", () => {
    const link = { target: "billing-service/docs/event-history.md", from: "docs/prds/customer-returns/technical-design.md", reason: "not in this repository" };
    const snapshot = documentsFoundSnapshot({ documents: { unfollowedLinks: [link, { ...link, target: "docs/prds/customer-returns/notes.md", reason: "not a file" }] } });
    const shown = words(snapshot);
    expect(shown).toContain("2 not followed.");
    expect(shown.split("billing-service/docs/event-history.md").length).toBe(2);
    expect(shown).toContain("docs/prds/customer-returns/notes.md linked from docs/prds/customer-returns/technical-design.md · not a file");
  });

  it("shows no item when every link was followed", () => {
    expect(words(documentsFoundSnapshot())).not.toContain("Linked documents");
  });
});
