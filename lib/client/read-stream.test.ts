import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import type { RippleStreamEvent } from "@/lib/ripple/types";
import { readRippleStream } from "./read-stream";

function responseFromChunks(chunks: Uint8Array[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

describe("readRippleStream", () => {
  it("reads a line split into single bytes, preserving Hindi text and emoji", async () => {
    const encoder = new TextEncoder();
    const events: RippleStreamEvent[] = [
      {
        type: "start",
        id: "r-utf8",
        startedAt: "2026-12-26T10:00:00.000Z",
        request: {
          event: "तेल की कीमतें 🛢️",
          businessType: "बेकरी",
          city: "पुणे",
          purchases: ["घी 🧈"],
        },
      },
      { type: "done" },
    ];
    const bytes = encoder.encode(events.map((e) => JSON.stringify(e)).join("\n") + "\n");
    const singleByteChunks = Array.from(bytes, (b) => new Uint8Array([b]));

    const received: RippleStreamEvent[] = [];
    const result = await readRippleStream(
      responseFromChunks(singleByteChunks),
      (event) => received.push(event),
    );

    expect(result).toEqual({ outcome: "done", skippedLines: 0 });
    expect(received).toEqual(events);
  });

  it("handles 10 lines in one chunk, CRLF line breaks, blank lines, and no final newline", async () => {
    const encoder = new TextEncoder();
    const payload = [
      JSON.stringify({
        type: "start",
        id: "r-1",
        startedAt: "2026-12-26T10:00:00.000Z",
        request: bakerySample.request,
      }),
      "",
      JSON.stringify({ type: "node", node: bakerySample.nodes[0] }),
      JSON.stringify({ type: "node", node: bakerySample.nodes[1] }),
      JSON.stringify({ type: "node", node: bakerySample.nodes[2] }),
      "   ",
      JSON.stringify({ type: "node", node: bakerySample.nodes[3] }),
      JSON.stringify({ type: "node", node: bakerySample.nodes[4] }),
      JSON.stringify({ type: "source", source: bakerySample.sources[0] }),
      JSON.stringify({ type: "summary", text: "Test", sourceIds: ["s-businessline"] }),
      JSON.stringify({ type: "notice", notice: bakerySample.notices[0] }),
      JSON.stringify({ type: "done" }),
    ].join("\r\n");

    const received: RippleStreamEvent[] = [];
    const result = await readRippleStream(
      responseFromChunks([encoder.encode(payload)]),
      (event) => received.push(event),
    );

    expect(result).toEqual({ outcome: "done", skippedLines: 0 });
    expect(received).toHaveLength(10);
    expect(received[9]).toEqual({ type: "done" });
  });

  it("skips and counts broken JSON and unknown event types while continuing", async () => {
    const encoder = new TextEncoder();
    const payload = [
      "{not valid json",
      JSON.stringify({ type: "unknown_future_event", foo: 1 }),
      JSON.stringify({
        type: "start",
        id: "r-skip",
        startedAt: "2026-12-26T10:00:00.000Z",
        request: bakerySample.request,
      }),
      JSON.stringify({ type: "done" }),
    ].join("\n");

    const received: RippleStreamEvent[] = [];
    const result = await readRippleStream(
      responseFromChunks([encoder.encode(payload)]),
      (event) => received.push(event),
    );

    expect(result).toEqual({ outcome: "done", skippedLines: 2 });
    expect(received.map((e) => e.type)).toEqual(["start", "done"]);
  });

  it("stops at the first done or error event and ignores trailing events", async () => {
    const encoder = new TextEncoder();
    const payload = [
      JSON.stringify({
        type: "start",
        id: "r-err",
        startedAt: "2026-12-26T10:00:00.000Z",
        request: bakerySample.request,
      }),
      JSON.stringify({ type: "error", message: "Upstream timed out" }),
      JSON.stringify({ type: "node", node: bakerySample.nodes[0] }),
      JSON.stringify({ type: "done" }),
    ].join("\n");

    const received: RippleStreamEvent[] = [];
    const result = await readRippleStream(
      responseFromChunks([encoder.encode(payload)]),
      (event) => received.push(event),
    );

    expect(result).toEqual({
      outcome: "error",
      errorMessage: "Upstream timed out",
      skippedLines: 0,
    });
    expect(received.map((e) => e.type)).toEqual(["start", "error"]);
  });

  it("reports incomplete when the stream ends without done or error", async () => {
    const encoder = new TextEncoder();
    const payload = JSON.stringify({
      type: "start",
      id: "r-cut",
      startedAt: "2026-12-26T10:00:00.000Z",
      request: bakerySample.request,
    });

    const received: RippleStreamEvent[] = [];
    const result = await readRippleStream(
      responseFromChunks([encoder.encode(`${payload}\n`)]),
      (event) => received.push(event),
    );

    expect(result.outcome).toBe("incomplete");
    expect(received).toHaveLength(1);
  });
});
