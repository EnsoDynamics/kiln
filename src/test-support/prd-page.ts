import type { BrowserPage } from "./headless-chrome.js";

/**
 * Opens a tab of a PRD's page as a person does, once the page is drawn (Kiln Follow Your Run UI AC-START-02).
 *
 *   await openTab(page, "settings");
 */
export async function openTab(page: BrowserPage, tab: "plan" | "models" | "settings" | "review"): Promise<void> {
  await page.waitFor(`document.querySelector("#tab-${tab}")`, 30_000);
  await page.click(`#tab-${tab}`);
  await page.waitFor(`document.querySelector("#panel-${tab}") && !document.querySelector("#panel-${tab}").hidden`);
}
