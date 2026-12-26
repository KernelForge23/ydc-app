// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import type { RippleRequest, RippleStreamEvent } from "@/lib/ripple/types";
import { RippleApp } from "./ripple-app";

function streamOf(events: RippleStreamEvent[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const e of events) {
        controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe("RippleApp B6 integration", () => {
  it("retries with the exact same answers once, clears completely on New event, and opens links from actions", async () => {
    let call = 0;
    const fetcher = vi.fn((_request: RippleRequest) => {
      void _request;
      call += 1;
      if (call === 1) {
        return streamOf([
          {
            type: "start",
            id: "r1",
            startedAt: bakerySample.startedAt,
            request: bakerySample.request,
          },
          { type: "node", node: bakerySample.nodes[0] },
          { type: "error", message: "Temporary failure." },
        ]);
      }
      return streamOf([
        {
          type: "start",
          id: "r2",
          startedAt: bakerySample.startedAt,
          request: bakerySample.request,
        },
        { type: "source", source: bakerySample.sources[0] },
        { type: "source", source: bakerySample.sources[1] },
        { type: "source", source: bakerySample.sources[2] },
        { type: "source", source: bakerySample.sources[3] },
        {
          type: "summary",
          text: bakerySample.summary,
          sourceIds: bakerySample.summarySourceIds,
        },
        ...bakerySample.nodes.map((node) => ({ type: "node" as const, node })),
        ...bakerySample.links.map((link) => ({ type: "link" as const, link })),
        ...bakerySample.actions.map((action) => ({
          type: "action" as const,
          action,
        })),
        { type: "done" },
      ]);
    });

    render(<RippleApp runOptions={{ fetcher }} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Show the ripple" }));

    await waitFor(() => {
      expect(screen.getByText("This run didn't finish.")).toBeTruthy();
    });
    expect(screen.getByText("Temporary failure.")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Retry sends exactly one new run with the same answers
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(screen.getByText("Done. 3 of 4 links have a source.")).toBeTruthy();
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][0]).toEqual(bakerySample.request);

    // Clicking an action's Based on button opens that link in the evidence panel
    const actionBtns = screen.getAllByRole("button", {
      name: /Freight and fuel costs → Imported edible oil cost/,
    });
    fireEvent.click(actionBtns[0]);
    expect(
      screen.getByText(
        "83 counts only the supporting evidence. A recent source disagrees.",
      ),
    ).toBeTruthy();

    // New event clears the old map completely and shows a fresh empty form
    fireEvent.click(screen.getByRole("button", { name: "New event" }));
    expect(
      screen.getByRole("heading", {
        name: "See how the news may affect your business",
      }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("News event") as HTMLInputElement).value,
    ).toBe("");
    expect(screen.queryByText("What to do this week")).toBeNull();
  });

  it("keeps form answers when too little news is reported", async () => {
    const fetcher = vi.fn(() =>
      streamOf([
        {
          type: "start",
          id: "r-few",
          startedAt: bakerySample.startedAt,
          request: bakerySample.request,
        },
        { type: "error", message: "Too little recent news found." },
      ]),
    );

    render(<RippleApp runOptions={{ fetcher }} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Show the ripple" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "We found too little recent news on this. Try naming the place or product.",
        ),
      ).toBeTruthy();
    });

    expect(
      (screen.getByLabelText("News event") as HTMLInputElement).value,
    ).toBe(bakerySample.request.event);
    expect((screen.getByLabelText("City") as HTMLInputElement).value).toBe(
      "Pune",
    );
  });
});
