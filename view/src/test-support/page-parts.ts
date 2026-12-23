// What the screen tests read out of a rendered page: its words, the header's state line, a row of the
// plan and the order of the rows.

/** The words of some markup, as a person reads them. */
export const text = (markup: string): string => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** The header's state and what stands beside it: "Running phase 2b Next stop for you The final pull request, after the audits". */
export const headerOf = (page: string): string => text(/<div class="state[^"]*" data-run-state[\s\S]*?<\/div>/.exec(page)?.[0] ?? "");

/** One row of the plan, by its key: a phase's id, or "delivery_audit", "merge" and so on. */
export const planRow = (page: string, key: string): string => new RegExp(`<li [^>]*data-plan-row="${key}"[\\s\\S]*?</li>`).exec(page)?.[0] ?? "";

/** The keys of the plan's rows, in order. */
export const planKeys = (page: string): string[] => [...page.matchAll(/data-plan-row="([^"]+)"/g)].map(match => match[1]!);

/** The run page's cards: what is in progress, stopped or delivered, without the tabs beneath them. */
export const cardsOf = (page: string): string => page.slice(page.indexOf('id="run-cards"'), page.indexOf('role="tablist"'));

/** What one tab holds, open or not: "plan", "models", "settings" or "review". */
export const tabOf = (page: string, tab: string): string => new RegExp(`<div[^>]*id="panel-${tab}"[\\s\\S]*?(?=<div[^>]*role="tabpanel"|</main>)`).exec(page)?.[0] ?? "";
