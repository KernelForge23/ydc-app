// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { getSavedBakeryRun } from "@/lib/client/saved-run";
import type {
  AskRequest,
  RippleRequest,
  RippleStreamEvent,
} from "@/lib/ripple/types";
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
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    await waitFor(() => {
      expect(screen.getByText("This run didn't finish.")).toBeTruthy();
    });
    expect(screen.getByText("Temporary failure.")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Retry sends exactly one new run with the same answers
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toBe(
        "Done. 3 of 4 links have a source.",
      );
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][0]).toEqual(bakerySample.request);

    // Clicking an action's Based on button opens that link in the evidence panel
    const actionBtns = screen.getAllByRole("button", {
      name: /Freight and fuel costs → Imported edible oil cost/,
    });
    fireEvent.click(actionBtns[0]);
    expect(
      screen.getAllByText(
        "83 counts only the supporting evidence. A recent source disagrees.",
      ).length,
    ).toBeGreaterThanOrEqual(1);

    // New event clears the old map completely and shows a fresh empty form
    fireEvent.click(screen.getByRole("button", { name: "New event" }));
    expect(
      screen.getByRole("heading", {
        name: "Find the route from the news to your business",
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
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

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

  it("handles missing code -> wrong code -> right code without losing form answers", async () => {
    window.sessionStorage.clear();
    const seenCodes: string[] = [];
    const fetcher = vi.fn(
      (_request: RippleRequest, _signal: AbortSignal, accessCode: string) => {
        void _request;
        void _signal;
        seenCodes.push(accessCode);
        if (accessCode !== "right-code") {
          return new Response(
            JSON.stringify({
              error: "access_code",
              message: "Live runs need the right access code.",
            }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }
        return streamOf([
          {
            type: "start",
            id: "r-auth-ok",
            startedAt: bakerySample.startedAt,
            request: bakerySample.request,
          },
          { type: "done" },
        ]);
      },
    );

    render(<RippleApp runOptions={{ fetcher }} />);

    // Box is hidden initially
    expect(screen.queryByLabelText("Access code")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    await waitFor(() => {
      expect(
        screen.getByText("Enter the access code to start a live run."),
      ).toBeTruthy();
    });
    expect(
      (screen.getByLabelText("News event") as HTMLInputElement).value,
    ).toBe(bakerySample.request.event);

    // Wrong code
    const codeInput = screen.getByLabelText("Access code") as HTMLInputElement;
    fireEvent.change(codeInput, { target: { value: "wrong-code" } });
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    await waitFor(() => {
      expect(screen.getByText("That code didn't work.")).toBeTruthy();
    });
    expect((screen.getByLabelText("City") as HTMLInputElement).value).toBe(
      "Pune",
    );

    // Right code
    fireEvent.change(screen.getByLabelText("Access code"), {
      target: { value: "right-code" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toBe(
        "Done. 0 of 0 links have a source.",
      );
    });
    expect(seenCodes).toEqual(["", "wrong-code", "right-code"]);
    expect(window.sessionStorage.getItem("ripple-access-code")).toBe(
      "right-code",
    );
  });

  it("shows 503 not-configured message with saved example option and keeps form answers", async () => {
    const onOpenSaved = vi.fn();
    const fetcher = vi.fn(
      () =>
        new Response(
          JSON.stringify({ error: "not_configured", message: "No keys" }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
    );

    render(<RippleApp runOptions={{ fetcher }} onOpenSaved={onOpenSaved} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Live runs aren't set up yet. You can open the saved example.",
        ),
      ).toBeTruthy();
    });
    expect((screen.getByLabelText("City") as HTMLInputElement).value).toBe(
      "Pune",
    );
    const savedBtns = screen.getAllByRole("button", {
      name: "Open the saved example",
    });
    fireEvent.click(savedBtns[0]);
    expect(onOpenSaved).toHaveBeenCalledTimes(1);
  });

  it("opens the saved example without any API call or code, labels it, and never mixes saved and live state", async () => {
    const fetcher = vi.fn(() =>
      streamOf([
        {
          type: "start",
          id: "live-only",
          startedAt: "2026-12-27T05:00:00.000Z",
          request: {
            event: "Live event",
            businessType: "Cafe",
            city: "Mumbai",
            purchases: ["Milk"],
          },
        },
        { type: "summary", text: "Live summary text.", sourceIds: [] },
        { type: "done" },
      ]),
    );

    render(<RippleApp runOptions={{ fetcher }} savedRun={bakerySample} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Open the saved example" }),
    );

    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.getByText("Saved example from 26 Dec 2026")).toBeTruthy();
    expect(screen.getByText(bakerySample.summary)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Try your own event" }),
    ).toBeTruthy();

    // Switch back to form and run a live event
    fireEvent.click(
      screen.getByRole("button", { name: "Try your own event" }),
    );
    expect(screen.queryByText("Saved example from 26 Dec 2026")).toBeNull();

    fireEvent.change(screen.getByLabelText("News event"), {
      target: { value: "Live event" },
    });
    fireEvent.change(screen.getByLabelText("Type of business"), {
      target: { value: "Cafe" },
    });
    fireEvent.change(screen.getByLabelText("City"), {
      target: { value: "Mumbai" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    await waitFor(() => {
      expect(screen.getByText("Live summary text.")).toBeTruthy();
    });
    expect(screen.queryByText(bakerySample.summary)).toBeNull();
    expect(screen.queryByText("Saved example from 26 Dec 2026")).toBeNull();
    // Dev-only download button is available on completed live runs
    expect(
      screen.getByRole("button", { name: "Download this run" }),
    ).toBeTruthy();
  });

  it("keeps data/bakery-sample.ts out of production UI components", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const formSrc = readFileSync(
      resolve(process.cwd(), "components/event-form.tsx"),
      "utf8",
    );
    const appSrc = readFileSync(
      resolve(process.cwd(), "components/ripple-app.tsx"),
      "utf8",
    );
    expect(formSrc).not.toContain("bakery-sample");
    expect(appSrc).not.toContain("bakery-sample");
  });
});

describe("RippleApp B10 company cards and ask flow", () => {
  it("renders all 3 real company cards from the saved run and keeps answers attached to their own link across switches", async () => {
    window.sessionStorage.clear();
    const saved = getSavedBakeryRun()!;
    let resolveSlowReply!: (response: Response) => void;

    const askFetcher = vi.fn(
      (_request: AskRequest, _signal: AbortSignal, _code: string) => {
        void _request;
        void _signal;
        void _code;
        return new Promise<Response>((resolve) => {
          resolveSlowReply = resolve;
        });
      },
    );

    render(<RippleApp savedRun={saved} askFetcher={askFetcher} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Open the saved example" }),
    );

    // Real company cards appear below actions with disclaimer.
    expect(
      screen.getByRole("heading", {
        name: "Listed companies facing similar costs",
      }),
    ).toBeTruthy();
    for (const { name } of saved.companies) expect(screen.getByText(name)).toBeTruthy();
    expect(
      screen.getByText("For information only. Not investment advice."),
    ).toBeTruthy();

    // Link A, the first one, is selected on its own. Link B is another one with a score.
    const [linkA, ...others] = saved.links;
    const linkB = others.find((link) => link.score !== null && link.score !== linkA.score)!;
    const nameOf = (link: typeof linkA) => {
      const label = (id: string) => saved.nodes.find((node) => node.id === id)!.label;
      return new RegExp(`${label(link.from)} .* ${label(link.to)}`, "i");
    };
    const scoreOfA = `${linkA.score} / 100`;
    const scoreBefore = screen.getAllByText(scoreOfA).length;
    expect(scoreBefore).toBeGreaterThanOrEqual(1);

    // Ask on link A via example chip, double-click should still send once.
    const chipBtns = screen.getAllByRole("button", {
      name: "Has this changed recently?",
    });
    const targetChip = chipBtns[chipBtns.length - 1];
    fireEvent.click(targetChip);
    fireEvent.click(targetChip);
    expect(askFetcher).toHaveBeenCalledTimes(1);

    // Switch to link B BEFORE link A's reply arrives.
    const linkBButtons = screen.getAllByRole("button", {
      name: nameOf(linkB),
    });
    fireEvent.click(linkBButtons[linkBButtons.length - 1]);

    // Now resolve link A's slow reply.
    resolveSlowReply(
      new Response(
        JSON.stringify({
          text: "Answer strictly for link A.",
          sources: [
            {
              url: "https://pib.gov.in/test",
              title: "PIB Update",
              excerpt: "Official update excerpt.",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await waitFor(() => {
      // Wait one microtask cycle for state flush — link B must NOT display link A's answer.
      expect(screen.queryByText("Answer strictly for link A.")).toBeNull();
    });

    // Switch back to link A — answer must be attached to link A, and its score must be unchanged.
    const linkAButtons = screen.getAllByRole("button", {
      name: nameOf(linkA),
    });
    fireEvent.click(linkAButtons[linkAButtons.length - 1]);

    await waitFor(() => {
      expect(
        screen.getAllByText("Answer strictly for link A.").length,
      ).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByText(scoreOfA).length).toBeGreaterThanOrEqual(1);
  });

  it("handles 401 access code prompt and 502 error cleanly in AskLink", async () => {
    window.sessionStorage.clear();
    const saved = getSavedBakeryRun()!;
    let call = 0;
    const askFetcher = vi.fn(
      (_request: AskRequest, _signal: AbortSignal, code: string) => {
        void _request;
        void _signal;
        call += 1;
        if (call === 1) {
          return new Response(
            JSON.stringify({ error: "access_code", message: "Denied" }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }
        expect(code).toBe("secret-123");
        return new Response(
          JSON.stringify({
            error: "failed",
            message: "We couldn't get an answer. Please try again in a minute.",
          }),
          { status: 502, headers: { "Content-Type": "application/json" } },
        );
      },
    );

    render(<RippleApp savedRun={saved} askFetcher={askFetcher} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Open the saved example" }),
    );

    const chips = screen.getAllByRole("button", {
      name: "What could offset this cost?",
    });
    fireEvent.click(chips[chips.length - 1]);

    await waitFor(() => {
      expect(
        screen.getAllByText("Enter the access code to ask a question.").length,
      ).toBeGreaterThanOrEqual(1);
    });

    const codeInputs = screen.getAllByLabelText("Access code");
    fireEvent.change(codeInputs[codeInputs.length - 1], {
      target: { value: "secret-123" },
    });

    const askBtns = screen.getAllByRole("button", { name: "Ask" });
    fireEvent.click(askBtns[askBtns.length - 1]);

    await waitFor(() => {
      expect(
        screen.getAllByText(
          "We couldn't get an answer. Please try again in a minute.",
        ).length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it("shows waiting state for company cards while running and hides if none arrive by done", async () => {
    let emitDone!: () => void;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        const push = (e: RippleStreamEvent) =>
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        push({
          type: "start",
          id: "r-no-co",
          startedAt: bakerySample.startedAt,
          request: bakerySample.request,
        });
        emitDone = () => {
          push({ type: "done" });
          controller.close();
        };
      },
    });
    const fetcher = vi.fn(() => new Response(body, { status: 200 }));

    render(<RippleApp runOptions={{ fetcher }} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    await waitFor(() => {
      expect(screen.getByText("Looking for listed companies…")).toBeTruthy();
    });

    emitDone();

    await waitFor(() => {
      expect(screen.queryByText("Looking for listed companies…")).toBeNull();
    });
    expect(
      screen.queryByRole("heading", {
        name: "Listed companies facing similar costs",
      }),
    ).toBeNull();
  });

  it("shows a company card that arrives before any links", async () => {
    const saved = getSavedBakeryRun()!;
    const fetcher = vi.fn(() =>
      streamOf([
        {
          type: "start",
          id: "r-co-first",
          startedAt: saved.startedAt,
          request: saved.request,
        },
        { type: "source", source: saved.sources.find(({ id }) => id === saved.companies[0].sourceIds[0])! },
        { type: "company", company: saved.companies[0] },
        { type: "done" },
      ]),
    );

    render(<RippleApp runOptions={{ fetcher }} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    await waitFor(() => {
      expect(screen.getByText(saved.companies[0].name)).toBeTruthy();
    });
  });
});

describe("RippleApp B11 what-if calculator", () => {
  it("loads purchase names from the saved run with empty rupee boxes and resets on Try your own event", () => {
    const saved = getSavedBakeryRun()!;
    render(<RippleApp savedRun={saved} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Open the saved example" }),
    );

    expect(
      screen.getByRole("heading", { name: "What-if calculator" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Your own numbers. This is not a forecast."),
    ).toBeTruthy();

    const oilInput = screen.getByLabelText(
      "Amount in rupees for Edible oil and fat",
    ) as HTMLInputElement;
    expect(oilInput.value).toBe("");
    fireEvent.change(oilInput, { target: { value: "18" } });
    expect(screen.getByText("₹18 = ₹18")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Try your own event" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Open the saved example" }),
    );

    expect(
      (
        screen.getByLabelText(
          "Amount in rupees for Edible oil and fat",
        ) as HTMLInputElement
      ).value,
    ).toBe("");
  });
});
