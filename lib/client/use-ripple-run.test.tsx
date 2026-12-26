// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import type { RippleStreamEvent } from "@/lib/ripple/types";
import { createPracticeResponse } from "./practice-stream";
import { useRippleRun } from "./use-ripple-run";

function makeControlledStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    response: new Response(stream, { status: 200 }),
    send(event: RippleStreamEvent) {
      controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    },
    close() {
      controller.close();
    },
  };
}

describe("useRippleRun", () => {
  it("runs a practice stream to done and keeps the data", async () => {
    const { result } = renderHook(() =>
      useRippleRun({ practiceMode: true, practiceDelayMs: 0 }),
    );

    expect(result.current.phase).toBe("idle");
    expect(result.current.isPractice).toBe(true);

    act(() => {
      result.current.start(bakerySample.request);
    });

    await waitFor(() => {
      expect(result.current.phase).toBe("done");
    });

    expect(result.current.run?.links).toEqual(bakerySample.links);
    expect(result.current.error).toBeNull();
  });

  it("keeps everything received so far when an error event arrives", async () => {
    const stream = makeControlledStream();
    const fetcher = vi.fn(() => stream.response);

    const { result } = renderHook(() => useRippleRun({ fetcher }));

    act(() => {
      result.current.start(bakerySample.request);
    });

    await act(async () => {
      stream.send({
        type: "start",
        id: "r-err",
        startedAt: "2026-12-26T10:00:00.000Z",
        request: bakerySample.request,
      });
      stream.send({ type: "node", node: bakerySample.nodes[0] });
      stream.send({ type: "error", message: "Service failed" });
    });

    await waitFor(() => {
      expect(result.current.phase).toBe("failed");
    });

    expect(result.current.error).toBe("Service failed");
    expect(result.current.run?.nodes).toEqual([bakerySample.nodes[0]]);
  });

  it("cancels half-way and ignores any later chunks", async () => {
    const stream = makeControlledStream();
    const fetcher = vi.fn(() => stream.response);
    const { result } = renderHook(() => useRippleRun({ fetcher }));

    act(() => {
      result.current.start(bakerySample.request);
    });

    await act(async () => {
      stream.send({
        type: "start",
        id: "r-cancel",
        startedAt: "2026-12-26T10:00:00.000Z",
        request: bakerySample.request,
      });
      stream.send({ type: "node", node: bakerySample.nodes[0] });
    });

    await waitFor(() => {
      expect(result.current.run?.nodes).toHaveLength(1);
    });

    act(() => {
      result.current.cancel();
    });

    expect(result.current.phase).toBe("cancelled");

    await act(async () => {
      try {
        stream.send({ type: "node", node: bakerySample.nodes[1] });
      } catch {
        // Stream may already be cancelled
      }
    });

    expect(result.current.run?.nodes).toHaveLength(1);
    expect(result.current.phase).toBe("cancelled");
  });

  it("ignores events from an older run when restarted quickly", async () => {
    const first = makeControlledStream();
    const second = makeControlledStream();
    let call = 0;
    const fetcher = vi.fn(() => {
      call += 1;
      return call === 1 ? first.response : second.response;
    });

    const { result } = renderHook(() => useRippleRun({ fetcher }));

    act(() => {
      result.current.start(bakerySample.request);
    });
    act(() => {
      result.current.start({ ...bakerySample.request, city: "Mumbai" });
    });

    await act(async () => {
      try {
        first.send({
          type: "start",
          id: "run-old",
          startedAt: "2026-12-26T10:00:00.000Z",
          request: bakerySample.request,
        });
      } catch {
        // First stream may already be cancelled
      }
      second.send({
        type: "start",
        id: "run-new",
        startedAt: "2026-12-26T10:00:00.000Z",
        request: { ...bakerySample.request, city: "Mumbai" },
      });
      second.send({ type: "done" });
    });

    await waitFor(() => {
      expect(result.current.phase).toBe("done");
    });

    expect(result.current.run?.id).toBe("run-new");
    expect(result.current.run?.request.city).toBe("Mumbai");
  });

  it("makes exactly one request per click under React StrictMode", async () => {
    const fetcher = vi.fn(() =>
      createPracticeResponse({ delayMs: 0, awkwardChunks: false }),
    );

    function Harness() {
      const { phase, start } = useRippleRun({ fetcher });
      return (
        <div>
          <button
            type="button"
            onClick={() => start(bakerySample.request)}
          >
            Go
          </button>
          <span data-testid="phase">{phase}</span>
        </div>
      );
    }

    render(
      <StrictMode>
        <Harness />
      </StrictMode>,
    );

    expect(fetcher).toHaveBeenCalledTimes(0);

    fireEvent.click(screen.getByRole("button", { name: "Go" }));

    await waitFor(() => {
      expect(screen.getByTestId("phase").textContent).toBe("done");
    });

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reports refused when the server returns a non-200 JSON ApiError", async () => {
    const fetcher = vi.fn(
      () =>
        new Response(
          JSON.stringify({
            error: "access_code",
            message: "That code didn't work.",
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
    );

    const { result } = renderHook(() => useRippleRun({ fetcher }));

    act(() => {
      result.current.start(bakerySample.request);
    });

    await waitFor(() => {
      expect(result.current.phase).toBe("refused");
    });
    expect(result.current.error).toBe("That code didn't work.");
  });
});
