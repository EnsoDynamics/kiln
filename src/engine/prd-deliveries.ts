// A PRD's deliveries in its own repository: the current record's, and each archived execution's
// (Kiln Pick Up Work Built by Hand, "Choosing the Branch"). The home and a finished run's page pass
// them to `lineCopy`, which counts one only when a copy of the base holds its merge commit.

import { recordedDeliveries, type RecordedDelivery } from "../requirements/line-copy.js";
import type { PrdRecord } from "../state/records.js";
import { readExecution } from "./continuation-state.js";

const archived = new Map<string, RecordedDelivery[]>();

export function prdDeliveries(record: PrdRecord, stateDirectory: string): RecordedDelivery[] {
  const found = recordedDeliveries(record, true);
  for (const execution of record.continuation?.executions ?? []) {
    // An archive is named by its digest, so what it holds never changes.
    const key = `${stateDirectory}\0${execution.archiveId}`;
    let rows = archived.get(key);
    if (!rows) {
      // An archive that can't be read confirms no merge, and Git's ancestry alone decides, as it does for any delivery not confirmed.
      try { rows = recordedDeliveries(readExecution(stateDirectory, execution).record as PrdRecord); } catch { rows = []; }
      archived.set(key, rows);
    }
    found.push(...rows);
  }
  return found;
}
