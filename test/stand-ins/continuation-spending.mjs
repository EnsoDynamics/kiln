// Exercise the personal stand-in account's warning on the newly activated execution.
export async function acceptFixtureSpending(engine) {
  await engine.settled();
  const charge = engine.record.billing?.hold?.observed.spending?.charges[0];
  if (charge?.required !== "warning" || charge.warningId) throw new Error("Expected the new execution's spending warning.");
  await engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: charge.readingId, kind: "warning", approved: true });
  const target = engine.phaseRecoveryTarget();
  const result = await engine.checkAgain(target ? { target, intent: "verify" } : {});
  if (!result.ok) throw new Error(result.reason);
}
