// What feedback sent at a review asks for once it is worked in (Kiln Follow Your Run UI
// AC-REVIEW-02): the same choice, words and request on the Review tab, a session's card and a
// session page.

export type ReviewKind = "early" | "final";
export type AfterFeedback = "again" | "on";

export const afterFeedbackChoices = (kind: ReviewKind): { value: AfterFeedback; name: string }[] => [
  { value: "again", name: "Show me this review again" },
  { value: "on", name: kind === "early" ? "Go on to the technical design" : "Go on to the build" },
];

/** An early review goes on unless asked to come back; the final one comes back unless asked to go on. */
export const afterFeedbackDefault = (kind: ReviewKind): AfterFeedback => kind === "early" ? "on" : "again";

export const sendWords = (kind: ReviewKind, after: AfterFeedback): string => after === "again" ? "Send feedback" : kind === "early" ? "Send, then go on" : "Send, then build";

/** What goes with the feedback. `refined`: the start card's refinement confirmation. */
export const feedbackOptions = (kind: ReviewKind, after: AfterFeedback, refined: boolean): { stopAgain?: boolean; startBuild?: boolean; refinementConfirmed?: boolean } =>
  kind === "early" ? { stopAgain: after === "again" } : after === "on" ? { startBuild: true, refinementConfirmed: refined } : {};
