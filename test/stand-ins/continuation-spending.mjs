// A supplied subscription can launch immediately while the test controls the running session.
export async function acceptFixtureSpending(engine) {
  if (engine.record.billing?.hold) throw new Error(engine.record.billing.hold.reason);
}
