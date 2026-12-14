// `Snapshot.billingCards` (Kiln Home Status and Navigation, "Billing Cards"): one card for each
// account a run can be billed on, grouping the readings Kiln takes for each activity's choices.
// The page and `kiln status` both read it, so they say the same thing.
import { AGENT_IDS, AGENT_NAMES, type AgentId } from "../state/records.js";
import type { BillingView } from "../billing/authority.js";
import { CURSOR_LIMIT_SCOPE, countedFor } from "../models/counted-limits.js";
import { billedSeparately, billingHeading, cardKey, cardReading, chargeTerms, slotName, type BillingCard, type ReasonAbout } from "../billing/cards.js";
import type { Engine } from "./engine.js";

interface Reading { key: string; model: string; view: BillingView; about: ReasonAbout | undefined }
/** The readings one card shows: those with a charge, which name its payer, and those without one that joined it. */
interface Group { id: string; charged: Reading[]; joined: Reading[]; head?: Reading }

const readingKey = (target: { agentId: AgentId; model: string }) => JSON.stringify([target.agentId, target.model]);

export function billingCards(engine: Engine): BillingCard[] {
  const targets = engine.spendingTargets(true);
  const planned = engine.plannedChoices(true);
  const billing = engine.record.billing;
  const cards: BillingCard[] = [];
  for (const agentId of AGENT_IDS) {
    const launched = billing?.lastLaunch?.[agentId];
    const saved = billing?.spending?.decisions.some(decision => decision.agentId === agentId && !decision.withdrawnAt);
    const reading = (model: string): Reading => {
      const target = engine.billingTarget(agentId, model);
      return { key: readingKey(target), model: target.model, view: engine.billing.forTarget(target), about: engine.billing.reasonAbout(target) };
    };
    let readings = [...new Map(targets.filter(target => target.agentId === agentId).map(target => reading(target.model)).map(one => [one.key, one])).values()];
    // An agent no unfinished activity names keeps the card it has today: its own reading, an accepted route or its last launch.
    if (!readings.length) { const own = reading(""); if (own.view.next || saved || launched) readings = [own]; }
    if (!readings.length) continue;

    const groups: Group[] = [];
    for (const one of readings) {
      const base = one.view.next?.spending?.charges[0];
      if (!base) continue;
      const id = cardKey(agentId, base);
      const group = groups.find(existing => existing.id === id);
      if (group) group.charged.push(one); else groups.push({ id, charged: [one], joined: [] });
    }
    // A reading with no charge names no payer Kiln trusts. One about the account, or still being checked, shows on a card;
    // one about the selected model shows on the rows of the activities that chose it, and on no card (BILL-002).
    const rest = readings.filter(one => !one.view.next?.spending?.charges.length && (one.view.next ? one.about !== "model" : one.view.pending));
    if (groups.length === 1) groups[0]!.joined.push(...rest);
    else if (groups.length === 0 && rest.length) groups.push({ id: `${agentId}:`, charged: [], joined: rest });
    else for (const one of rest) groups.push({ id: `${agentId}::${one.model}`, charged: [], joined: [one] });
    // Nothing with a charge, about the account or being checked: still one card, headed from the first reading, with no reason.
    if (!groups.length) {
      const head = readings.find(one => one.view.next);
      if (!head && !launched) continue;
      groups.push({ id: `${agentId}:`, charged: [], joined: [], ...(head ? { head } : {}) });
    }

    const agentCards = groups.map((group): BillingCard => {
      const head = group.charged[0] ?? group.joined.find(one => one.view.next) ?? group.head;
      const summary = head?.view.next ?? launched;
      const heading = summary ? billingHeading(summary) : { title: AGENT_NAMES[agentId], line: `Checking how ${AGENT_NAMES[agentId]} is billed…` };
      const charges = group.charged.flatMap(one => one.view.next!.spending!.charges.map(charge => ({ charge, of: one })));
      const paid = charges.find(({ charge }) => billedSeparately(charge));
      const keys = new Set(group.charged.map(one => one.key));
      const uses = (target: { agentId: AgentId; model: string }) => target.agentId === agentId && keys.has(readingKey(engine.billingTarget(agentId, target.model)));
      const accepted = paid?.charge.paidId ? billing?.spending?.decisions.find(decision => decision.id === paid.charge.paidId) : undefined;
      const unusable = group.joined.find(one => one.view.next?.readinessError)?.view.next?.readinessError;
      // Cursor CLI's card always says its usage once Kiln holds a reading of the account, as Unknown when it has no reading (AC-BILL-04).
      const usage = agentId === "cursor" && head?.view.next ? cursorUsage(engine, group.charged) : [];
      // Only an activity that would use the route is named: one that started on it, or one whose choice of it isn't skipped (AC-BILL-06).
      const usedBy = paid ? planned.flatMap(activity => activity.started
        ? uses(activity.started) ? [{ activity: activity.activity, as: "the choice it started on" }] : []
        : activity.choices.filter(choice => choice.standing !== "skipped" && uses(choice.target)).map(choice => ({ activity: activity.activity, as: slotName(choice.slot) }))) : [];
      const holdNames = billing?.hold?.observed.agentId === agentId;
      // A separate route nothing would use, and no billing hold names, shows no warning and no tick (AC-BILL-03).
      const warn = paid && (usedBy.length > 0 || holdNames);
      const card: BillingCard = {
        id: group.id, agentId, agent: AGENT_NAMES[agentId], ...heading,
        billed: !group.charged.length ? "unknown" : paid ? "separate" : "subscription",
        ...(usage.length ? { usage } : {}),
        ...(paid && warn ? { separate: {
          terms: chargeTerms(paid.charge), instructions: paid.charge.instructions, usedBy,
          executionId: paid.of.view.executionId, readingId: paid.charge.readingId, canAccept: !!paid.of.view.next?.canApprove && paid.of.view.next.readingId === paid.charge.readingId,
          ...(accepted ? { accepted: { at: accepted.acceptedAt } } : {}),
        } } : {}),
        // Details links the separate route's settings whether or not the card warns (AC-ACCT-05).
        ...(paid ? { settingsUrl: paid.charge.settingsUrl } : {}),
        ...(unusable ? { unusable: { reason: unusable } } : {}),
        ...(group.joined.some(one => !one.view.next) || !summary ? { checking: true as const } : {}),
        ...(head?.view.next ? { reading: cardReading(head.view.next) } : {}),
        pending: engine.billing.pending,
      };
      if (holdNames || card.separate && !card.separate.accepted && card.separate.usedBy.length) card.held = true;
      return card;
    });
    // The billing used at the last launch shows on the card its base charge matches, or else on the agent's first card.
    if (launched) {
      const base = launched.spending?.charges[0];
      (agentCards.find(card => base && card.id === cardKey(agentId, base)) ?? agentCards[0]!).lastLaunch = launched;
    }
    cards.push(...agentCards);
  }
  return cards;
}

const USAGE_UNREAD = "Kiln couldn't read the usage that applies to the selected model.";

/**
 * Cursor's usage on a card: the last reading of its limit for Cursor's own models, with the time it was read, however old, on
 * the account a card's reading names (Kiln Accounts and Usage, "Account Readings"). A model that limit doesn't count for, another
 * provider's, adds an unknown "Other models" line, never 0%. A card with no reading that has a charge, an account Kiln can't use or
 * no choice whose payer it can confirm, has one unknown line (AC-BILL-04).
 */
function cursorUsage(engine: Engine, readings: Reading[]): NonNullable<BillingCard["usage"]> {
  let line: NonNullable<BillingCard["usage"]>[number] | undefined;
  let other = false;
  for (const one of readings) {
    const meter = one.view.next ? engine.cursorLimitReading(one.model, one.view.next) : undefined;
    if (meter && (!line?.readAt || line.readAt < meter.observedAt)) line = { label: meter.label, percent: meter.percent, readAt: meter.observedAt };
    else if (!meter && one.view.next && !countedFor({ scope: CURSOR_LIMIT_SCOPE }, one.model)) other = true;
  }
  if (!line) return [{ label: "Usage", percent: null, unread: USAGE_UNREAD }];
  return other ? [line, { label: "Other models", percent: null, unread: USAGE_UNREAD }] : [line];
}
