/** Kiln's view sends each event as lines ending in a blank line. A network
 * chunk can contain part of a snapshot, several events, or both. */
export function viewEventReader(response: Response): () => Promise<string> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  return async () => {
    let end: number;
    while ((end = buffer.indexOf("\n\n")) < 0) {
      const { done, value } = await reader.read();
      if (done) throw new Error("Kiln's view stream closed before a complete event.");
      buffer += value;
    }
    const event = buffer.slice(0, end + 2);
    buffer = buffer.slice(end + 2);
    return event;
  };
}

/** Ignore heartbeats and output until the next complete snapshot. */
export async function nextViewSnapshot(readEvent: () => Promise<string>): Promise<import("../engine/snapshot.js").Snapshot> {
  for (;;) {
    const match = /^event: snapshot\ndata: (.*)$/m.exec(await readEvent());
    if (match) return JSON.parse(match[1]!);
  }
}
