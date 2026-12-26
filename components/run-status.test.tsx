// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import type { RippleRun } from "@/lib/ripple/types";
import {
  classifyRunFailure,
  deriveMajorStatusAnnouncement,
  deriveRunStatus,
  RunStatus,
} from "./run-status";

function baseRun(overrides: Partial<RippleRun> = {}): RippleRun {
  return {
    ...bakerySample,
    summary: "",
    summarySourceIds: [],
    nodes: [],
    links: [],
    sources: [],
    actions: [],
    companies: [],
    notices: [],
    ...overrides,
  };
}

describe("deriveRunStatus", () => {
  it("covers every row of the status table including 0 of 0 and all-unproven", () => {
    expect(deriveRunStatus("running", null)).toBe("Finding recent reports…");
    expect(deriveRunStatus("running", baseRun())).toBe("Finding recent reports…");
    expect(
      deriveRunStatus("running", baseRun({ summary: "News summary." })),
    ).toBe("Working out what could be affected…");

    const checkingRun = baseRun({
      summary: "News summary.",
      nodes: bakerySample.nodes,
      links: [
        ...bakerySample.links.slice(0, 2),
        { ...bakerySample.links[2], status: "checking", score: null, scoreParts: null, evidence: [] },
        { ...bakerySample.links[3], status: "checking", score: null, scoreParts: null, evidence: [] },
      ],
    });
    expect(deriveRunStatus("running", checkingRun)).toBe("Checking 3 of 4 links");

    const labelledNoActions = baseRun({
      summary: "News summary.",
      nodes: bakerySample.nodes,
      links: bakerySample.links,
    });
    expect(deriveRunStatus("running", labelledNoActions)).toBe(
      "Looking for opposing evidence…",
    );

    const withActions = baseRun({
      summary: "News summary.",
      nodes: bakerySample.nodes,
      links: bakerySample.links,
      actions: bakerySample.actions,
    });
    expect(deriveRunStatus("running", withActions)).toBe("Finishing up…");

    expect(deriveRunStatus("done", bakerySample)).toBe(
      "Done. 3 of 4 links have a source.",
    );
    expect(deriveRunStatus("done", baseRun())).toBe(
      "Done. 0 of 0 links have a source.",
    );
    expect(
      deriveRunStatus(
        "done",
        baseRun({
          links: bakerySample.links.map((l) => ({
            ...l,
            status: "unproven",
            score: null,
            scoreParts: null,
            evidence: [],
          })),
        }),
      ),
    ).toBe("Done. 0 of 4 links have a source.");

    expect(deriveRunStatus("cancelled", bakerySample)).toBe(
      "Stopped. This map is not complete.",
    );

    // Screen readers announce major steps only, not every individual link counter
    expect(deriveMajorStatusAnnouncement("running", checkingRun)).toBe(
      "Checking links…",
    );
    expect(deriveMajorStatusAnnouncement("done", bakerySample)).toBe(
      "Done. 3 of 4 links have a source.",
    );
  });
});

describe("classifyRunFailure & RunStatus UI", () => {
  it("classifies too little news, offline, and generic failures accurately", () => {
    expect(classifyRunFailure("Too little recent news found.")).toBe(
      "too_little_news",
    );
    expect(classifyRunFailure("Failed to fetch")).toBe("offline");
    expect(classifyRunFailure("Timeout waiting for API")).toBe("failed");
  });

  it("renders Stop while running and Try again + Open the saved example on failure", () => {
    const onStop = vi.fn();
    const { rerender } = render(
      <RunStatus phase="running" run={null} error={null} onStop={onStop} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledTimes(1);

    const onRetry = vi.fn();
    const onOpenSaved = vi.fn();
    rerender(
      <RunStatus
        phase="failed"
        run={bakerySample}
        error="Upstream API timed out."
        onRetry={onRetry}
        onOpenSaved={onOpenSaved}
      />,
    );
    expect(screen.getByText("This run didn't finish.")).toBeTruthy();
    expect(screen.getByText("Upstream API timed out.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole("button", { name: "Open the saved example" }),
    );
    expect(onOpenSaved).toHaveBeenCalledTimes(1);

    rerender(
      <RunStatus
        phase="failed"
        run={null}
        error="Failed to fetch"
        onRetry={onRetry}
      />,
    );
    expect(
      screen.getByText(
        "We can't reach Ripple. Check your connection and try again.",
      ),
    ).toBeTruthy();
  });
});
