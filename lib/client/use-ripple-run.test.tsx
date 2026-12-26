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
            message: "Live runs need the right access code.",
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
    );

    const { result } = renderHook(() => useRippleRun({ fetcher }));

    act(() => {
      result.current.start(bakerySample.request, { accessCode: "wrong-code" });
    });

    await waitFor(() => {
      expect(result.current.phase).toBe("refused");
    });
    expect(result.current.refusalKind).toBe("access_code");
    expect(result.current.error).toBe("That code didn't work.");
  });

  it("handles 400, 401 (blank code), and 503 pre-stream refusals distinctly", async () => {
    // 401 with blank code
    const missingCodeFetcher = vi.fn(
      () =>
        new Response(JSON.stringify({ error: "access_code", message: "bad" }), {
          status: 401,
        }),
    );
    const missing = renderHook(() =>
      useRippleRun({ fetcher: missingCodeFetcher }),
    );
    act(() => {
      missing.result.current.start(bakerySample.request, { accessCode: "" });
    });
    await waitFor(() => {
      expect(missing.result.current.phase).toBe("refused");
    });
    expect(missing.result.current.error).toBe(
      "Enter the access code to start a live run.",
    );

    // 400 invalid_request
    const badReqFetcher = vi.fn(
      () =>
        new Response(
          JSON.stringify({
            error: "invalid_request",
            message: "Please fill in the event, business and city.",
          }),
          { status: 400 },
        ),
    );
    const badReq = renderHook(() => useRippleRun({ fetcher: badReqFetcher }));
    act(() => {
      badReq.result.current.start(bakerySample.request);
    });
    await waitFor(() => {
      expect(badReq.result.current.phase).toBe("refused");
    });
    expect(badReq.result.current.refusalKind).toBe("invalid_request");
    expect(badReq.result.current.error).toBe(
      "Please fill in the event, business and city.",
    );

    // 503 not_configured
    const unconfFetcher = vi.fn(
      () =>
        new Response(
          JSON.stringify({ error: "not_configured", message: "No keys." }),
          { status: 503 },
        ),
    );
    const unconf = renderHook(() => useRippleRun({ fetcher: unconfFetcher }));
    act(() => {
      unconf.result.current.start(bakerySample.request);
    });
    await waitFor(() => {
      expect(unconf.result.current.phase).toBe("refused");
    });
    expect(unconf.result.current.refusalKind).toBe("not_configured");
    expect(unconf.result.current.error).toBe(
      "Live runs aren't set up yet. You can open the saved example.",
    );
  });

  it("sends x-ripple-code header to /api/ripple and aborts on pagehide", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (_url, init) => {
        const signal = init?.signal as AbortSignal;
        const headers = init?.headers as Record<string, string>;
        expect(headers["x-ripple-code"]).toBe("judge-secret");
        expect(signal.aborted).toBe(false);

        return new Response(
          new ReadableStream<Uint8Array>({
            start() {
              // Hold stream open until pagehide fires
            },
          }),
          { status: 200 },
        );
      },
    );

    try {
      const { result } = renderHook(() =>
        useRippleRun({ practiceMode: false }),
      );
      act(() => {
        result.current.start(bakerySample.request, {
          accessCode: "judge-secret",
        });
      });

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      });

      const sentSignal = fetchSpy.mock.calls[0][1]?.signal as AbortSignal;
      expect(sentSignal.aborted).toBe(false);

      act(() => {
        window.dispatchEvent(new Event("pagehide"));
      });
      expect(sentSignal.aborted).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
