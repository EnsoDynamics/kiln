import { expect, it } from "vitest";
import { viewEventReader } from "./view-event-stream.js";

it("keeps split JSON and split delimiters together without dropping a following event", async () => {
  const first = 'event: snapshot\ndata: {"state":"folder_missing"}\n\n';
  const next = "event: heartbeat\ndata: now\n\n";
  const read = viewEventReader(new Response(new ReadableStream({
    start(controller) {
      for (const chunk of [first.slice(0, 28), first.slice(28, -1), "\n" + next + "event: snapshot\n"]) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  })));
  expect(await read()).toBe(first);
  expect(await read()).toBe(next);
  await expect(read()).rejects.toThrow("closed before a complete event");
});
