// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { RippleMap } from "./ripple-map";

describe("RippleMap", () => {
  it("renders nodes with direction words, event/impact markers, and full spoken link labels", () => {
    const onSelect = vi.fn();
    render(
      <RippleMap
        nodes={bakerySample.nodes}
        links={bakerySample.links}
        selectedLinkId="l-freight-oil"
        onSelectLink={onSelect}
      />,
    );

    expect(screen.getByText("Event")).toBeTruthy();
    expect(screen.getAllByText("Your cost")).toHaveLength(2);
    expect(screen.getAllByText("up")).toHaveLength(4);
    // An event happens. It does not go up or down.
    expect(screen.queryByText("unclear")).toBeNull();

    const disputedBtn = screen.getByRole("button", {
      name: "Freight and fuel costs to Imported edible oil cost. Disputed, score 83. Open evidence.",
    });
    expect(disputedBtn.getAttribute("aria-pressed")).toBe("true");

    const unprovenBtn = screen.getByRole("button", {
      name: "Freight and fuel costs to Your packaging cost. Unproven. Open evidence.",
    });
    expect(unprovenBtn.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(unprovenBtn);
    expect(onSelect).toHaveBeenCalledWith("l-freight-packaging");
  });

  it("orders link buttons by column then row for sensible keyboard Tab order", () => {
    render(
      <RippleMap
        nodes={bakerySample.nodes}
        links={[...bakerySample.links].reverse()}
        selectedLinkId={null}
        onSelectLink={vi.fn()}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("data-link-id"))).toEqual([
      "l-event-freight",
      "l-freight-oil",
      "l-freight-packaging",
      "l-oil-bakery",
    ]);
  });

  it("lets users click the wide invisible SVG path directly", () => {
    const onSelect = vi.fn();
    const { container } = render(
      <RippleMap
        nodes={bakerySample.nodes}
        links={bakerySample.links}
        selectedLinkId={null}
        onSelectLink={onSelect}
      />,
    );

    const hitPaths = container.querySelectorAll('svg path[stroke="transparent"]');
    expect(hitPaths).toHaveLength(4);
    expect(hitPaths[0].getAttribute("stroke-width")).toBe("24");
    fireEvent.click(hitPaths[1]);
    expect(onSelect).toHaveBeenCalledWith("l-freight-oil");
  });

  it("skips a link naming a missing box and wraps very long / Hindi labels safely", () => {
    render(
      <RippleMap
        nodes={[
          { id: "n1", kind: "event", label: "अंतरराष्ट्रीय व्यापार बाधा", level: 0, direction: "unclear" },
          { id: "n2", kind: "impact", label: "x".repeat(60), level: 1, direction: "up" },
        ]}
        links={[
          {
            id: "l-ok",
            from: "n1",
            to: "n2",
            claim: "Claim.",
            status: "checking",
            score: null,
            scoreParts: null,
            evidence: [],
          },
          {
            id: "l-broken",
            from: "n1",
            to: "missing",
            claim: "Broken.",
            status: "unproven",
            score: null,
            scoreParts: null,
            evidence: [],
          },
        ]}
        selectedLinkId={null}
        onSelectLink={vi.fn()}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute("data-link-id")).toBe("l-ok");
    expect(buttons[0].getAttribute("aria-label")).toContain("Checking. Open evidence.");
  });

  it("disables entrance animation under prefers-reduced-motion and uses no raw hex colours", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");

    const css = readFileSync(resolve(process.cwd(), "app/globals.css"), "utf8");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain("animation: none");

    const mapSrc = readFileSync(
      resolve(process.cwd(), "components/ripple-map.tsx"),
      "utf8",
    );
    expect(mapSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(mapSrc).not.toMatch(/lib\/(you|ai)\//);
  });
});
