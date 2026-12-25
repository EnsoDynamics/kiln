// What the screen tests read out of a rendered page: its words, the header's state line, a row of the
// plan and the order of the rows.

/** The words of some markup, as a person reads them. */
export const text = (markup: string): string => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** The header's state and what stands beside it: "Running phase 2b Next stop for you The final pull request, after the audits". */
export const headerOf = (page: string): string => text(/<div class="state[^"]*" data-run-state[\s\S]*?<\/div>/.exec(page)?.[0] ?? "");

/** One row of the plan, by its key: a phase's id, or "delivery_audit", "merge" and so on. */
export const planRow = (page: string, key: string): string => new RegExp(`<li [^>]*data-plan-row="${key}"[\\s\\S]*?</li>`).exec(page)?.[0] ?? "";

/** What one row of the plan runs on: "Opus 5.5 · medium Claude Code Changed by you Change", or nothing where it says none. */
export const runsOn = (page: string, key: string): string => text(/<div class="runs-on[^"]*"[\s\S]*?<\/div>/.exec(planRow(page, key))?.[0] ?? "");

/** What a row of the plan says about its model beneath its title, one line each, by what the line is about. */
export const modelNotes = (page: string, key: string): Record<string, string> => Object.fromEntries([...planRow(page, key).matchAll(/data-model-note="([^"]+)"[^>]*>([^<]*)</g)].map(match => [match[1]!, text(match[2]!)]));

/** One row of the Settings tab, by its key: "early_merges", "branch" and so on. */
export const settingRow = (page: string, key: string): string => new RegExp(`<(div|section) [^>]*data-setting="${key}"[\\s\\S]*?(?=<(?:div|section) [^>]*data-setting="|<section class="part|</fieldset>)`).exec(tabOf(page, "settings"))?.[0] ?? "";

/** The keys of the plan's rows, in order. */
export const planKeys = (page: string): string[] => [...page.matchAll(/data-plan-row="([^"]+)"/g)].map(match => match[1]!);

/** The run page's cards: what is in progress, stopped or delivered, without the tabs beneath them. */
export const cardsOf = (page: string): string => page.slice(page.indexOf('id="run-cards"'), page.indexOf('role="tablist"'));

/** The start card, beside or under the tabs. */
export const startCardOf = (page: string): string => /<section [^>]*data-start="[\s\S]*?<\/section>/.exec(page)?.[0] ?? "";

/** The start card's one button, or Start anyway in its place: its tag and words. */
export const startButton = (page: string): string => /<button[^>]*data-action="(?:start|start-build|continue|start-after-feedback|start-anyway)"[^>]*>[^<]*/.exec(startCardOf(page))?.[0] ?? "";

/** What one tab holds, open or not: "plan", "models", "settings" or "review". */
export const tabOf = (page: string, tab: string): string => new RegExp(`<div[^>]*id="panel-${tab}"[\\s\\S]*?(?=<div[^>]*role="tabpanel"|</main>)`).exec(page)?.[0] ?? "";

/** One card of work in progress, whole, by its place in the page: its words, facts and ways on. */
export const workCard = (page: string, index = 0): string => cardsOf(page).split(/(?=<section class="nowcard)/)[index + 1]?.split('data-accounts')[0]!.replace(/<section[^>]*$/, "") ?? "";

/** The card of the whole run's stops, and the one a restart leaves. */
export const runStopCard = (page: string): string => /<section [^>]*data-run-stop="?[\s\S]*?(?=<section [^>]*data-(?:restart-review|accounts)|<section class="nowcard|<h2 [^>]*data-cards-heading)/.exec(page)?.[0] ?? "";

/** A button of a page by its words: its tag and all it holds. */
export const button = (page: string, label: string): string => new RegExp(`<button[^>]*>(?:(?!</button>)[\\s\\S])*${label}</button>`).exec(page)?.[0] ?? "";
