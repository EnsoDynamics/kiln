// Whether a page cuts words short that must be whole, in a real browser (Kiln Follow Your Run UI AC-SAME-03).

/** Where words may be shortened, each opening when pressed: a label in the bar, a terminal command, a
 * line about what an agent is running or did, and its last message. */
const MAY_BE_CUT = [
  "[data-part] .nm",
  ...["[data-command]", "[data-doing]", "[data-last-action]", "[data-output-entry] .target", "[data-pause-band] .line", ".paused-hold .told", "[data-said]"].map(place => `${place} [data-shortened]`),
].join(", ");

/**
 * An expression for the words a page's boxes cut short, whether with an ellipsis, after so many lines
 * or at the box's edge, anywhere but where they may be.
 *
 *   await page.evaluate<string[]>(CUT_WORDS)  // [] or ["H2.: Customer returns by hand"]
 */
export const CUT_WORDS = `[...document.querySelectorAll("main *")].filter(element => {
  const style = getComputedStyle(element);
  const cut = style.overflowX === "hidden" && element.scrollWidth > element.clientWidth + 1 || style.overflowY === "hidden" && element.scrollHeight > element.clientHeight + 1;
  return cut && element.clientWidth > 1 && element.innerText.trim() && !element.closest(${JSON.stringify(MAY_BE_CUT)});
}).map(element => element.tagName + "." + element.className + ": " + element.textContent.trim().slice(0, 60))`;
