import { createHmac, randomBytes } from "node:crypto";
import { AGENT_IDS, type AgentId } from "../state/agent-ids.js";
import { emptySpending, grantSpending, reviewSpending, type SpendingDecision, type SpendingLedger } from "./spending.js";
import { CODEX_PERSONAL_ROUTE, CODEX_WORKSPACE_ROUTE, providerTerms } from "./provider-terms.js";
import { ANTIGRAVITY_PLAN_ROUTE } from "./antigravity.js";
import type { BillingSummary, Inspection } from "./inspection.js";
import type { ReasonAbout } from "./cards.js";
export interface BillingHold { phaseKey: string; action: "launch" | "resume"; sessionId?: string; reason: string; observed: BillingSummary; at: string;
  /** The hold's own check run and rows (waivers "Check Runs"); never a separate stop. */
  run?: import("../state/records.js").CheckRun; checks?: import("../state/records.js").CheckResult[];
  /** The rows came from a finished recheck that ran the activity's completion checks (checks at a stop AC-STOPCHECK-03). */
  rowsAreCompletionChecks?: true;
  /** The questions of the phase it holds, saved as a stop's are (find repositories anywhere, "The stops that ask"). */
  locate?: import("../state/records.js").SavedQuestion[]; }
export interface BillingState {
  version: 1;
  executionId: string;
  key: string;
  revision: number;
  current?: { fingerprint: string; summary: BillingSummary };
  spending?: SpendingLedger;
  approval?: { executionId: string; contextFingerprint: string; approvedAt: string; contractVersion: string };
  hold?: BillingHold;
  /** Each agent's summary at its own latest launch (Kiln Phase Model Tiers, "Billing state"). */
  lastLaunch?: Partial<Record<import("../state/records.js").AgentId, BillingSummary>>;
}
export interface BillingView {
  executionId: string;
  pending: boolean;
  next?: BillingSummary & { readingId: string; canApprove: boolean; canClear: boolean; readinessError?: string };
  lastLaunch?: BillingSummary;
  hold?: BillingHold;
  decisions?: SpendingDecision[];
  decisionId?: string;
  canLaunch: boolean;
}
/** One target's billing as a route reads it: everything `forTarget` gives except `pending` and `canApprove`, neither of which a route reads. */
export type RouteBillingView = Omit<BillingView, "pending" | "next"> & { next?: Omit<NonNullable<BillingView["next"]>, "canApprove"> };
export class BillingError extends Error {
  constructor(readonly code: string, message: string, readonly status: 400 | 409 | 500 = 409) { super(message); }
}
export function newBillingState(executionId: string): BillingState { return { version: 1, executionId, key: randomBytes(32).toString("hex"), revision: 0 }; }
export function assertBillingState(value: BillingState | undefined, executionId: string | undefined): void {
  if (!value) return;
  if (value.version !== 1 || !executionId || value.executionId !== executionId || !/^[0-9a-f]{64}$/.test(value.key) || !Number.isSafeInteger(value.revision) || value.revision < 0) throw new Error("Invalid billing authorization state.");
  const summary = (s: BillingSummary) => s && ["subscription", "metered", "settings"].includes(s.route) && (AGENT_IDS as readonly string[]).includes(s.agentId) && Array.isArray(s.sources) && s.sources.every(one => typeof one === "string") && typeof s.observedAt === "string" && typeof s.approved === "boolean" && Array.isArray(s.diagnostics);
  if (value.spending) {
    const { decisions, paidRoutes } = value.spending;
    const digest = (s: unknown) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
    if (!Array.isArray(paidRoutes) || !paidRoutes.every(digest) || !Array.isArray(decisions) || !decisions.every(d => d && typeof d.id === "string" && digest(d.termsId) && ["warning", "paid"].includes(d.kind) && (AGENT_IDS as readonly string[]).includes(d.agentId) && typeof d.acceptedAt === "string" && (d.withdrawnAt === undefined || typeof d.withdrawnAt === "string") && d.terms && ["payer", "plan", "route", "trigger", "exposure", "instructions", "settingsUrl"].every(k => typeof d.terms[k as keyof typeof d.terms] === "string")) || new Set(decisions.map(d => d.id)).size !== decisions.length) throw new Error("Invalid execution spending decisions.");
  }
  if (value.current && (!/^[0-9a-f]{64}$/.test(value.current.fingerprint) || !summary(value.current.summary))) throw new Error("Invalid current billing context.");
  if (value.approval && (value.approval.executionId !== executionId || !/^[0-9a-f]{64}$/.test(value.approval.contextFingerprint) || typeof value.approval.approvedAt !== "string" || typeof value.approval.contractVersion !== "string")) throw new Error("Invalid billing approval.");
  if (value.hold && (!value.hold.phaseKey || !["launch", "resume"].includes(value.hold.action) || !summary(value.hold.observed))) throw new Error("Invalid billing hold.");
  if (value.lastLaunch && (typeof value.lastLaunch !== "object" || !Object.entries(value.lastLaunch).every(([agent, one]) => (AGENT_IDS as readonly string[]).includes(agent) && summary(one!) && one!.agentId === agent))) throw new Error("Invalid launch billing snapshot.");
}
type Target = { agentId: AgentId; model: string; subscriptionContinuation?: boolean };
interface Reading { cwd: string; generation: number; executionId: string; args: string[]; target: Target; inspection: Inspection }
const defaultTarget: Target = { agentId: "claude_code", model: "" };
const keyFor = (target: Target) => JSON.stringify([target.agentId, target.model]);

/** Readings are volatile. Only private, execution-bound spending decisions survive restart. */
export class BillingAuthority {
  private readings = new Map<string, Reading>();
  private revisions = new Map<string, number>();
  private requests = new Map<string, { context: string; result: Promise<Inspection>; target: Target; own: boolean }>();
  private commandBusy = false;
  constructor(private readonly options: {
    state: () => BillingState;
    generation: (agentId: AgentId) => number;
    /** `fresh`: a read that must take its own readings, as a launch's does. */
    inspect: (cwd: string, env: NodeJS.ProcessEnv, args: string[], target: Target, fresh: boolean) => Promise<Inspection>;
    /**
     * The agents the run needs (the engine's `isNeeded`), asked once each time `pending` is read
     * while a request is in flight. It reads billing only through `routeView`, never `pending`.
     */
    neededAgents?: () => ReadonlySet<AgentId>;
    save: () => void;
    changed: () => void;
    busy: () => boolean;
    cancelled: () => boolean;
    readiness: () => boolean;
    completed: () => boolean;
    now: () => string;
  }) {}
  /**
   * A billing read is in flight for an agent the run needs (Kiln Accounts and Usage, "The
   * schedule"): one for an agent the run doesn't need holds nothing. False without asking which
   * agents are needed when nothing is in flight.
   */
  get pending(): boolean {
    if (this.requests.size === 0) return false;
    const needed = this.options.neededAgents?.();
    return [...this.requests.values()].some(request => !needed || needed.has(request.target.agentId));
  }
  /** Whether this target's own read is in flight. */
  inFlight(target: Target): boolean { return this.requests.has(keyFor(target)); }
  get busy(): boolean { return this.commandBusy; }
  invalidate(clear = true): void {
    this.readings.clear();
    if (clear) this.update(state => { delete state.current; delete state.approval; });
  }
  get view(): BillingView { return this.forTarget(defaultTarget); }
  /**
   * One target's billing for the route computation, which `isNeeded`, and so `pending`, is built
   * on: it never reads `pending`, so reading `pending` never reads `pending` again.
   */
  routeView(target: Target): RouteBillingView {
    const state = this.options.state();
    const reading = this.readings.get(keyFor(target));
    const inspection = reading && this.valid(reading) ? reading.inspection : undefined;
    const scoped = inspection && this.forDispatch(inspection, target);
    const summary = scoped?.summary;
    const review = summary?.spending;
    const active = state.spending?.decisions.filter(d => d.agentId === target.agentId && d.kind === "paid" && !d.withdrawnAt && !["Claude subscription", "Claude model usage credits", CODEX_PERSONAL_ROUTE, CODEX_WORKSPACE_ROUTE, "Cursor personal included pools", ANTIGRAVITY_PLAN_ROUTE].includes(d.terms.route)) ?? [];
    const charge = review?.charges[0];
    const reason = scoped?.readinessError ?? review?.unavailable;
    const next = summary && { ...summary, readingId: charge?.readingId ?? "", canClear: false, ...(reason ? { readinessError: reason } : {}) };
    const lastLaunch = state.lastLaunch?.[target.agentId];
    return { executionId: state.executionId, decisions: active, ...(next ? { next } : {}), ...(lastLaunch ? { lastLaunch } : {}), ...(state.hold ? { hold: state.hold } : {}), canLaunch: !!review?.permitted && !reason };
  }
  /**
   * The route view with `pending` and `canApprove`. `pending` here is true while a read for a
   * needed agent is in flight or this target's own is, so an entry for an agent the run doesn't
   * need shows it is checking during its own read without holding anything else.
   */
  forTarget(target: Target): BillingView {
    const view = this.routeView(target);
    const pending = this.pending;
    const charge = view.next?.spending?.charges[0];
    const next = view.next && { ...view.next, canApprove: charge?.required === "paid" && !charge.paidId && !view.next.readinessError && !this.busy && !this.options.busy() && !pending };
    const { executionId, decisions, lastLaunch, hold, canLaunch } = view;
    return { executionId, pending: pending || this.inFlight(target), ...(decisions ? { decisions } : {}), ...(next ? { next } : {}), ...(lastLaunch ? { lastLaunch } : {}), ...(hold ? { hold } : {}), canLaunch };
  }
  /**
   * Whether the reason a reading can't be used is about the selected model or about the account, as
   * the place that wrote the reason marked it (Kiln Home Status and Navigation BILL-002); undefined
   * for a reading with no reason, or none yet. The mark rides the reading in memory and is never saved.
   */
  reasonAbout(target: Target): ReasonAbout | undefined {
    const reading = this.readings.get(keyFor(target));
    if (!reading || !this.valid(reading)) return undefined;
    const scoped = this.forDispatch(reading.inspection, target);
    if (scoped.readinessError) return scoped.reasonAbout ?? "account";
    if (!scoped.summary.spending?.unavailable) return undefined;
    return (scoped.evidence ?? providerTerms(scoped)).unavailableAbout ?? "account";
  }
  /** Whether a target's reading gives a reason only because the agent never answered it. */
  unanswered(target: Target): boolean {
    const reading = this.readings.get(keyFor(target));
    return !!reading && this.valid(reading) && reading.inspection.unanswered === true;
  }
  /** Keep the strict observation in the shared panel/cache. Admission for an existing
   * subscription conversation may use the same facts without proof of identity or plan. */
  private forDispatch(read: Inspection, target: Target): Inspection {
    if (!target.subscriptionContinuation || !read.canContinueSubscription || read.summary.spending?.permitted) return read;
    const state = this.options.state();
    const spending = reviewSpending(state.key, state.spending ?? emptySpending(), read.continuation ?? providerTerms(read, true), "cache");
    if (!spending.permitted) return read;
    const scoped = { ...read, summary: { ...read.summary, spending, approved: true } };
    delete scoped.readinessError;
    return scoped;
  }
  private valid(reading: Reading): boolean {
    return !this.options.cancelled() && reading.generation === this.options.generation(reading.target.agentId) && reading.executionId === this.options.state().executionId;
  }
  /** `own`: the read takes its own readings, as a fresh one does, even after it waited for one in flight. */
  async refresh(cwd: string, env: NodeJS.ProcessEnv, args: string[] = [], fresh = false, target = defaultTarget, own = fresh): Promise<Inspection> {
    const key = keyFor(target);
    const context = JSON.stringify([target, cwd, args, env]);
    const previous = this.requests.get(key);
    if (previous) {
      if (!fresh && previous.context === context && (previous.own || !own)) return previous.result;
      // A panel refresh and a launch may need different arguments for the same payer.
      // Finish the current inspection before reading the next caller's own context.
      await previous.result.catch(() => {});
      return this.refresh(cwd, env, args, false, target, own);
    }
    if (this.options.cancelled()) throw new BillingError("billing_busy", "Kiln is stopping.");
    const generation = this.options.generation(target.agentId), executionId = this.options.state().executionId;
    // A launch beside this read, on the same account, can admit its own reading meanwhile: this one is then taken again.
    const inspectCurrent = async (): Promise<Inspection> => {
      const serial = (this.revisions.get(key) ?? 0) + 1;
      this.revisions.set(key, serial);
      const inspection = await this.options.inspect(cwd, { ...env }, args, target, own);
      return this.revisions.get(key) === serial || !this.valid({ cwd, generation, executionId, target, args, inspection }) ? inspection : inspectCurrent();
    };
    const pending = inspectCurrent().then(inspection => {
      const reading = { cwd, generation, executionId, target, args: [...args], inspection };
      if (!this.valid(reading)) throw new BillingError("execution_changed", "The selected execution or account changed. Press Refresh in the Accounts card.");
      this.update(state => {
        const evidence = inspection.evidence ?? providerTerms(inspection);
        const ledger = state.spending ??= emptySpending();
        const review = reviewSpending(state.key, ledger, evidence);
        inspection.summary.spending = review;
        inspection.summary.approved = review.permitted;
        if (target.agentId === "claude_code") state.current = { fingerprint: createHmac("sha256", state.key).update(JSON.stringify(inspection.identity)).digest("hex"), summary: inspection.summary };
      });
      this.readings.set(key, reading);
      this.reproject(false);
      return this.forDispatch(inspection, target);
    }).finally(() => { this.requests.delete(key); this.options.changed(); });
    this.requests.set(key, { context, result: pending, target, own }); this.options.changed();
    return pending;
  }
  async command(action: "approval" | "clear", body: Record<string, unknown>, cwd: string, env: NodeJS.ProcessEnv): Promise<BillingView> {
    const allowed = action === "approval" ? ["executionId", "readingId", "kind", "approved"] : ["executionId", "decisionId"];
    if (typeof body.executionId !== "string" || Object.keys(body).some(k => !allowed.includes(k))) throw new BillingError("invalid_request", "Specify the execution and spending decision.", 400);
    const state = this.options.state();
    if (body.executionId !== state.executionId) throw new BillingError("execution_changed", "The execution changed. Check the account’s card again.");
    if (action !== "approval") throw new BillingError("invalid_request", "Metered choices last for the execution.", 400);
    const kind = body.kind;
    if (body.approved !== true || kind !== "paid" || typeof body.readingId !== "string") throw new BillingError("invalid_request", "Accept the reviewed charges for this execution.", 400);
    if (this.commandBusy || this.options.busy()) throw new BillingError("billing_busy", "Kiln is saving a spending decision.");
    const reviewed = [...this.readings.values()].find(r => this.valid(r) && r.inspection.summary.spending?.charges.some(c => c.readingId === body.readingId));
    if (!reviewed && [...this.readings.values()].some(r => r.inspection.summary.spending?.charges.some(c => c.readingId === body.readingId))) throw new BillingError("execution_changed", "The selected account changed. Check its card again.");
    if (!reviewed) throw new BillingError("stale_billing_reading", "Check the current payer and charge terms in the account’s card.");
    this.commandBusy = true;
    const revision = state.revision;
    try {
      if (reviewed.cwd !== cwd) throw new BillingError("stale_billing_reading", "The working directory changed. Press Refresh in the Accounts card.");
      const read = await this.refresh(cwd, env, reviewed.args, true, reviewed.target);
      const charge = read.summary.spending?.charges.find(c => c.readingId === body.readingId);
      if (!charge || charge.required !== "paid" || state.revision !== revision || read.readinessError || read.summary.spending?.unavailable) throw new BillingError("stale_billing_reading", "The charge terms changed. Check them in the account’s card again.");
      let decisionId = "";
      this.update(s => { decisionId = grantSpending(s.spending!, reviewed.target.agentId, charge, kind, this.options.now()).id; s.revision++; });
      this.reproject();
      return { ...this.forTarget(reviewed.target), decisionId };
    } finally { this.commandBusy = false; this.options.changed(); }
  }
  admitObserved(inspection: Inspection, cwd: string, subscriptionContinuation = false): BillingSummary {
    this.update(state => {
      const ledger = state.spending ??= emptySpending();
      inspection.summary.spending = reviewSpending(state.key, ledger, inspection.evidence ?? providerTerms(inspection));
      inspection.summary.approved = inspection.summary.spending.permitted;
    });
    const target = { agentId: inspection.summary.agentId, model: "" };
    const key = keyFor(target);
    this.revisions.set(key, (this.revisions.get(key) ?? 0) + 1);
    this.readings.set(key, { cwd, args: [], generation: this.options.generation(target.agentId), executionId: this.options.state().executionId, target, inspection });
    this.reproject();
    return this.forDispatch(inspection, { ...target, subscriptionContinuation }).summary;
  }
  stillPermitted(summary: BillingSummary, target = defaultTarget): boolean {
    const review = summary.spending;
    const ledger = this.options.state().spending;
    const current = this.forTarget(target).next?.spending;
    if (current?.permitted && review?.permitted && current.charges.every(c => c.required === "subscription") && review.charges.every(c => c.required === "subscription")) return true;
    if (!current?.permitted || !review || current.charges.length !== review.charges.length || !review.charges.every(c => current.charges.some(now => now.termsId === c.termsId && now.required === c.required))) return false;
    return !!ledger && !!review?.permitted && review.charges.every(c => c.required === "included" || ledger.decisions.some(d => d.id === (c.required === "paid" ? c.paidId : c.warningId) && !d.withdrawnAt && d.termsId === c.termsId));
  }
  private reproject(notify = true): void {
    const state = this.options.state();
    for (const r of this.readings.values()) {
      if (!this.valid(r)) continue;
      const inspection = r.inspection;
      const review = reviewSpending(state.key, state.spending ?? emptySpending(), inspection.evidence ?? providerTerms(inspection), "cache");
      inspection.summary.spending = review;
      inspection.summary.approved = review.permitted;
    }
    if (notify) this.options.changed();
  }
  private update(change: (state: BillingState) => void): void {
    const state = this.options.state(), before = structuredClone(state);
    try { change(state); this.options.save(); }
    catch {
      for (const key of Object.keys(state)) Reflect.deleteProperty(state, key);
      Object.assign(state, before);
      throw new BillingError("billing_state_write_failed", "Billing state could not be saved. No AI work was authorized.", 500);
    }
  }
}
