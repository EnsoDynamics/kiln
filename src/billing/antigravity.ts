// How an Antigravity CLI account pays, as a billing reading (Kiln Antigravity CLI technical design,
// "How the account pays"; AC-BILL-01, AC-BILL-02). The first matching row applies:
//
//   Signed in with a Gemini API key                         Asks first
//   Google Cloud sign-in with a Cloud project, no license   Asks first
//   A personal Google account, free or on a Google AI plan  Uses it
//   Anything else                                           Can't use it, and says why and what works
//
// It decides from one account reading (`readAntigravity`), which runs no model. Kiln never reads,
// digests or saves a key (AC-RUN-04): an API key's credential is its kind alone.

import { ANTIGRAVITY_ENV, ANTIGRAVITY_NOT_SIGNED_IN, readAntigravity, signInOf, type AntigravityReading } from "../agents/antigravity.js";
import type { BillingSummary, Inspection } from "./inspection.js";
import type { ChargeObservation, SpendingEvidence } from "./spending.js";

/** The route a personal account's plan pays on; never one a person accepts. */
export const ANTIGRAVITY_PLAN_ROUTE = "Antigravity personal plan";
export const GEMINI_API_PAYER = "Gemini API key";
export const GEMINI_API_SETTINGS_URL = "https://aistudio.google.com/usage";
export const GOOGLE_CLOUD_BILLING_URL = "https://console.cloud.google.com/billing";
export const GOOGLE_AI_PLAN_URL = "https://one.google.com/ai";

/** What works, said wherever Kiln can't use the account (AC-BILL-01). */
export const ANTIGRAVITY_WHAT_WORKS = "Kiln can use Antigravity CLI signed in to a personal Google account, free or on a Google AI plan, or, once you allow its charges for a run, on a Gemini API key or a Google Cloud project.";
/** A free-tier account whose address isn't a personal one could be a Workspace account on its starter quota (BILL-002). */
export const ANTIGRAVITY_NOT_PERSONAL = `Kiln can't tell that this Google account is a personal one, so it doesn't use it. ${ANTIGRAVITY_WHAT_WORKS}`;
export const ANTIGRAVITY_UNIDENTIFIED = `Kiln can't identify how this Antigravity CLI account pays, so it doesn't use it. ${ANTIGRAVITY_WHAT_WORKS}`;
/** A Cloud sign-in that carries a license tier is Gemini Enterprise, not a Cloud project billed for each request (BILL-002, ACCT-001). */
export const ANTIGRAVITY_LICENSED_CLOUD = `This Google Cloud sign-in has a Gemini license, as Gemini Enterprise does, so Kiln doesn't use it. ${ANTIGRAVITY_WHAT_WORKS}`;
export const ANTIGRAVITY_LICENSE_UNREAD = "Kiln couldn't read whether this Google Cloud sign-in has a Gemini license, so it can't tell how the account pays. Press Refresh in the Accounts card.";
export const ANTIGRAVITY_PLAN_UNREAD = "Kiln couldn't read this Google account's plan, so it can't tell how the account pays. Press Refresh in the Accounts card.";
export const ANTIGRAVITY_BASE_URL_SET = "GOOGLE_GEMINI_BASE_URL sends Antigravity CLI's requests to another address, so Kiln can't tell who pays for them. Unset it, then press Refresh in the Accounts card.";
export const ANTIGRAVITY_ADC_NO_PROJECT = "Antigravity CLI is signed in with Application Default Credentials and its settings name no Cloud project, so Kiln can't tell who pays. Set the project in Antigravity's /config, or sign in with agy login, then press Refresh in the Accounts card.";
export const ANTIGRAVITY_UNREAD = "Kiln couldn't read Antigravity CLI's account. Press Refresh in the Accounts card.";

const signIn = (reading: Pick<AntigravityReading, "authMethod" | "config">) => signInOf(reading.authMethod, reading.config);
/** A Cloud sign-in with a Cloud project set: a Cloud project, unless it carries a license tier. */
const cloudProject = (reading: Pick<AntigravityReading, "authMethod" | "config">) => signIn(reading) === "cloud" && !!reading.config?.project;

/** The identity an earlier reading held, as much of an account as this module needs. */
export interface EarlierAccount { email?: string; authMethod?: string; accountKind?: string; plan?: string; project?: string }

/**
 * A reading whose plan read failed keeps the answer of an earlier good one for the same email and
 * sign-in method (technical design, "How the account pays"): a personal account with its plan, or
 * a Cloud project, for the same project. An account never identified stays as read.
 *
 *   withEarlierPlan({ …, authMethod: "consumer", email: "a@gmail.com", accountKind: "unidentified" }, { email: "a@gmail.com", authMethod: "consumer", accountKind: "personal", plan: "Google AI Pro" })
 *   // { …, accountKind: "personal", plan: "Google AI Pro" }
 */
export function withEarlierPlan(reading: AntigravityReading, ...earlier: (EarlierAccount | undefined)[]): AntigravityReading {
  if (reading.accountKind !== "unidentified" || reading.tierRead || reading.tier !== undefined || !reading.email) return reading;
  const same = (one: EarlierAccount | undefined) => one?.email === reading.email && one?.authMethod === reading.authMethod;
  if (signIn(reading) === "google") {
    const held = earlier.find(one => one?.accountKind === "personal" && same(one));
    return held ? { ...reading, accountKind: "personal", ...(held.plan ? { plan: held.plan } : {}) } : reading;
  }
  if (cloudProject(reading) && earlier.some(one => one?.accountKind === "cloud_project" && same(one) && one.project === reading.config!.project)) return { ...reading, accountKind: "cloud_project" };
  return reading;
}

/** Why Kiln can't use the account a reading shows; undefined for one it uses or asks about first. */
export function antigravityAccountProblem(reading: AntigravityReading, env: NodeJS.ProcessEnv): string | undefined {
  if (!reading.installed || reading.tooOld || reading.failed) return reading.problem ?? ANTIGRAVITY_UNREAD;
  if (reading.signedOut) return ANTIGRAVITY_NOT_SIGNED_IN;
  if (reading.accountKind !== "unidentified" && reading.accountKind !== undefined) return undefined;
  if (env.GOOGLE_GEMINI_BASE_URL) return ANTIGRAVITY_BASE_URL_SET;
  if (env.AGY_ADC_AUTH && !reading.config?.project) return ANTIGRAVITY_ADC_NO_PROJECT;
  // With no settings read, how the account signed in and which provider it uses are unknown: the failed step says what to do.
  if (!reading.config && reading.problem) return reading.problem;
  if (signIn(reading) === "google" && reading.tier === undefined && !reading.tierRead) return ANTIGRAVITY_PLAN_UNREAD;
  if (signIn(reading) === "google" && reading.tier === "free-tier") return ANTIGRAVITY_NOT_PERSONAL;
  if (cloudProject(reading) && reading.tier !== "free-tier") return reading.tier === undefined ? ANTIGRAVITY_LICENSE_UNREAD : ANTIGRAVITY_LICENSED_CLOUD;
  return ANTIGRAVITY_UNIDENTIFIED;
}

/** What a personal account's plan can charge beyond itself: its AI credits, where the plan has them. A free account has none. */
function planCharge(reading: Pick<AntigravityReading, "email" | "plan" | "tier" | "config">): ChargeObservation {
  const credits = reading.tier === "free-tier" ? undefined : reading.config?.aiCredits ?? "unknown";
  return {
    payer: reading.email ?? "Signed-in Google account", plan: reading.plan ?? "Plan unknown", route: ANTIGRAVITY_PLAN_ROUTE,
    trigger: credits === undefined ? "Nothing beyond the free account's limits" : "AI credits after a plan limit is used up, while they are on in Antigravity",
    exposure: credits === undefined ? "No charge is known" : "AI credit spending limit unreadable",
    instructions: "The account owner can turn AI credits on or off in Antigravity's /config. Kiln never changes the setting.",
    settingsUrl: GOOGLE_AI_PLAN_URL, status: credits === undefined || credits === "off" ? "overflow-off" : "overflow-unknown",
  };
}

/**
 * The terms a conversation that began on an account Kiln uses carries on with when a later reading
 * falls short (AC-BILL-01, "A conversation under way"): the personal plan of whichever account
 * `agy` is signed in to now.
 */
function continuationTerms(reading: AntigravityReading | undefined): SpendingEvidence {
  return { agentId: "antigravity", credential: { kind: "personal" }, subscription: true, charges: [planCharge(reading ?? {})] };
}

/**
 * The billing reading of one account reading.
 *
 *   inspectAntigravityReading(reading, env).evidence?.charges[0]
 *   // personal:      { payer: "a@gmail.com", plan: "Google AI Pro", route: "Antigravity personal plan", … }   used without asking
 *   // an API key:    { payer: "Gemini API key", route: "Gemini API key", status: "payable", … }               asks first
 *   // anything else: no evidence, and `readinessError` says why and what works
 */
export function inspectAntigravityReading(reading: AntigravityReading | undefined, env: NodeJS.ProcessEnv, now = new Date()): Inspection {
  const summary: BillingSummary = { agentId: "antigravity", route: "settings", approved: false, observedAt: reading?.at ?? now.toISOString(), sources: [], diagnostics: [],
    ...(reading?.email ? { email: reading.email } : {}), ...(reading?.plan ? { plan: reading.plan } : {}) };
  // A reading that fails or can't identify the account never stops a conversation under way. No one signed in, or no usable `agy`,
  // does, and so does a Cloud sign-in whose license Kiln couldn't read: it may be a Cloud project, billed for each request (AC-BILL-02).
  const unavailable = (reason: string, continues: boolean): Inspection => ({ summary, identity: null, launchEnv: env, readinessError: reason,
    ...(reading?.failed || reading?.installed && !reading.signedOut && !reading.tooOld && !reading.config ? { unanswered: true } : {}),
    ...(continues ? { canContinueSubscription: true, continuation: continuationTerms(reading) } : {}) });
  if (!reading) return unavailable(ANTIGRAVITY_UNREAD, true);
  const problem = antigravityAccountProblem(reading, env);
  if (problem) return unavailable(problem, reading.installed && !reading.tooOld && !reading.signedOut && problem !== ANTIGRAVITY_LICENSE_UNREAD);
  if (reading.accountKind === "api_key") {
    const credential = { kind: "api_key" as const };
    delete summary.plan;
    Object.assign(summary, { route: "metered", provider: "Gemini API" });
    return { summary, identity: credential, launchEnv: env, evidence: { agentId: "antigravity", credential, charges: [{
      payer: GEMINI_API_PAYER, plan: "Gemini API", route: GEMINI_API_PAYER,
      trigger: "Google bills this Gemini API key for each request, from the first one", exposure: "No spending limit is known",
      instructions: "The key's owner can check its usage and billing in Google AI Studio. To use a plan instead, sign in to Antigravity CLI with a personal Google account.",
      settingsUrl: GEMINI_API_SETTINGS_URL, status: "payable",
    }] } };
  }
  if (reading.accountKind === "cloud_project") {
    const project = reading.config!.project!;
    const credential = { kind: "cloud_project" as const, project, location: reading.config?.location, email: reading.email };
    delete summary.plan;
    Object.assign(summary, { route: "metered", provider: "Google Cloud project", accountId: project });
    return { summary, identity: credential, launchEnv: env, evidence: { agentId: "antigravity", credential, charges: [{
      payer: project, plan: "Google Cloud", route: "Google Cloud project",
      trigger: `Google bills the Google Cloud project ${project} for each request, from the first one`, exposure: "No spending limit is known",
      instructions: "The project's owner can check its billing and budgets in the Google Cloud console. To use a plan instead, sign in to Antigravity CLI with a personal Google account.",
      settingsUrl: GOOGLE_CLOUD_BILLING_URL, status: "payable",
    }] } };
  }
  const credential = { kind: "personal" as const, email: reading.email, authMethod: reading.authMethod };
  summary.route = "subscription";
  return { summary, identity: credential, launchEnv: env, evidence: { agentId: "antigravity", credential, subscription: true, charges: [planCharge(reading)] } };
}

/**
 * Antigravity CLI's billing reading. A launch takes its own account reading, in the session's
 * folder with the session's environment; every other read shares `panel`, the reading the Accounts
 * card shows. `earlier` gives the accounts read before, for a plan read that fails this time, and
 * `landed` takes a launch's own reading.
 */
export async function inspectAntigravity(executable: string, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal, options: { panel?: () => Promise<AntigravityReading | undefined>; earlier?: () => (EarlierAccount | undefined)[]; landed?: (reading: AntigravityReading) => void } = {}): Promise<Inspection> {
  let reading: AntigravityReading | undefined;
  try {
    reading = options.panel ? await options.panel() : await readAntigravity(executable, cwd, { ...env, ...ANTIGRAVITY_ENV }, signal);
  } catch { /* an attempt that didn't finish reads as a failed reading */ }
  if (reading && !options.panel) options.landed?.(reading);
  if (reading && !options.panel) reading = withEarlierPlan(reading, ...(options.earlier?.() ?? []));
  return inspectAntigravityReading(reading, env);
}
