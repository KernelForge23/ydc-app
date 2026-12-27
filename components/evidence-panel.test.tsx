// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import type { RippleLink, Source } from "@/lib/ripple/types";
import {
  EvidencePanel,
  formatIsoDate,
  getSafeWebUrl,
} from "./evidence-panel";

function labelFor(nodeId: string): string {
  return bakerySample.nodes.find((n) => n.id === nodeId)?.label ?? "";
}

describe("EvidencePanel helpers", () => {
  it("formats YYYY-MM-DD directly without timezone shift", () => {
    expect(formatIsoDate("2026-12-11")).toBe("11 Dec 2026");
    expect(formatIsoDate("2026-09-24")).toBe("24 Sep 2026");
    expect(formatIsoDate("2026-01-01")).toBe("1 Jan 2026");
    expect(formatIsoDate(null)).toBe("Date not given");
    expect(formatIsoDate("not-a-date")).toBe("Date not given");
  });

  it("allows only http and https URLs", () => {
    expect(getSafeWebUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(getSafeWebUrl("http://example.com/a")).toBe("http://example.com/a");
    expect(getSafeWebUrl("javascript:alert(1)")).toBeNull();
    expect(getSafeWebUrl("data:text/html,hi")).toBeNull();
    expect(getSafeWebUrl("not a url")).toBeNull();
  });
});

describe("EvidencePanel", () => {
  it("shows a calm prompt when no link is selected", () => {
    render(<EvidencePanel link={null} sources={[]} isDone={false} />);
    expect(screen.getByText("Select any link to see its evidence.")).toBeTruthy();
  });

  it("renders all four bakerySample links with exact quotes, dates, and score totals of 75, 83, and 45", () => {
    const expectedScores = new Map<string, number>([
      ["l-event-freight", 75],
      ["l-freight-oil", 83],
      ["l-oil-bakery", 45],
    ]);

    for (const link of bakerySample.links) {
      const { container, unmount } = render(
        <EvidencePanel
          link={link}
          fromLabel={labelFor(link.from)}
          toLabel={labelFor(link.to)}
          sources={bakerySample.sources}
          runStartedAt={bakerySample.startedAt}
          isDone
        />,
      );

      expect(screen.getByText(link.claim)).toBeTruthy();

      const expectedScore = expectedScores.get(link.id);
      if (expectedScore !== undefined) {
        // Shown once in the header and once as the Total inside "Why this score?"
        expect(screen.getAllByText(`${expectedScore} / 100`)).toHaveLength(2);

        const details = container.querySelector("details");
        expect(details).not.toBeNull();
        // Closed by default
        expect(details?.hasAttribute("open")).toBe(false);

        // Sum of displayed parts matches the link score
        expect(within(details!).getByText(`${expectedScore} / 100`)).toBeTruthy();
      } else {
        expect(screen.queryByText(/\/ 100/)).toBeNull();
      }

      if (link.id === "l-freight-oil") {
        expect(
          screen.getByText(
            "83 counts only the supporting evidence. A recent source disagrees.",
          ),
        ).toBeTruthy();
        expect(screen.getByText(/BusinessLine/)).toBeTruthy();
        expect(screen.getByText(/11 Dec 2026/)).toBeTruthy();
        expect(screen.getByText(/Economic Times/)).toBeTruthy();
        expect(screen.getByText(/Date not given/)).toBeTruthy();
        expect(screen.getByText(/ANI/)).toBeTruthy();
        expect(screen.getByText(/24 Sep 2026/)).toBeTruthy();
        expect(
          screen.getByText(
            "The source suggests this but does not say it directly.",
          ),
        ).toBeTruthy();
        expect(
          screen.getByText(/Newest source: 15 days old/),
        ).toBeTruthy();
      }

      if (link.id === "l-event-freight") {
        expect(
          screen.getByText("We found no recent evidence against this."),
        ).toBeTruthy();
      }

      if (link.id === "l-freight-packaging") {
        expect(
          screen.getByText(
            "We found no source that supports this. Treat it as a possibility, not a fact.",
          ),
        ).toBeTruthy();
      }

      // All source anchor links open safely in a new tab
      for (const anchor of container.querySelectorAll("a")) {
        expect(anchor.getAttribute("target")).toBe("_blank");
        expect(anchor.getAttribute("rel")).toBe("noopener noreferrer");
        expect(anchor.getAttribute("href")).toMatch(/^https?:\/\//);
      }

      unmount();
    }
  });

  it("hides 'no recent evidence against this' while the run is still in progress", () => {
    render(
      <EvidencePanel
        link={bakerySample.links[0]}
        fromLabel="A"
        toLabel="B"
        sources={bakerySample.sources}
        runStartedAt={bakerySample.startedAt}
        isDone={false}
      />,
    );
    expect(
      screen.queryByText("We found no recent evidence against this."),
    ).toBeNull();
  });

  it("handles checking, opposing-only, missing source, and unsafe URLs without crashing", () => {
    const checkingLink: RippleLink = {
      id: "l-check",
      from: "n1",
      to: "n2",
      claim: "Checking claim.",
      status: "checking",
      score: null,
      scoreParts: null,
      evidence: [],
    };
    const { rerender } = render(
      <EvidencePanel link={checkingLink} sources={[]} isDone={false} />,
    );
    expect(
      screen.getByText("We're looking for evidence for this link."),
    ).toBeTruthy();
    expect(screen.queryByText(/\/ 100/)).toBeNull();

    const unsafeSource: Source = {
      id: "s-bad",
      url: "javascript:alert(1)",
      title: "Unsafe Title",
      publisher: "Unknown",
      publishedAt: null,
      tier: "other",
      originId: "bad-1",
    };
    const opposingOnly: RippleLink = {
      id: "l-opp",
      from: "n1",
      to: "n2",
      claim: "Opposing only claim.",
      status: "unproven",
      score: null,
      scoreParts: null,
      evidence: [
        {
          sourceId: "s-bad",
          quote: "Opposing quote text",
          stance: "contradicts",
          directness: "states",
        },
        {
          sourceId: "s-missing",
          quote: "Missing source quote",
          stance: "contradicts",
          directness: "states",
        },
      ],
    };

    rerender(
      <EvidencePanel link={opposingOnly} sources={[unsafeSource]} isDone />,
    );
    expect(screen.getByText(/Opposing quote text/)).toBeTruthy();
    expect(screen.getByText("Unsafe Title")).toBeTruthy();
    // Unsafe URL must NOT be rendered as a clickable <a>
    expect(screen.queryByRole("link", { name: "Unsafe Title" })).toBeNull();
    expect(screen.getByText("Source details unavailable.")).toBeTruthy();
  });

  it("renders HTML-like quotes as plain text and wraps long quotes/titles/URLs safely", () => {
    const xssQuote = `<script>alert(1)</script><img onerror="alert(2)" src="x"> ${"word".repeat(80)}`;
    const longSource: Source = {
      id: "s-long",
      url: `https://example.com/${"a".repeat(200)}`,
      title: "LongTitleWithoutSpaces".repeat(10),
      publisher: "Test Publisher",
      publishedAt: "2026-12-01",
      tier: "news",
      originId: "long-1",
    };
    const link: RippleLink = {
      id: "l-xss",
      from: "n1",
      to: "n2",
      claim: "Safe claim.",
      status: "limited",
      score: 45,
      scoreParts: { source: 15, recency: 15, independence: 10, directness: 5 },
      evidence: [
        {
          sourceId: "s-long",
          quote: xssQuote,
          stance: "supports",
          directness: "states",
        },
      ],
    };

    const { container } = render(
      <EvidencePanel
        link={link}
        sources={[longSource]}
        runStartedAt="2026-12-26T10:00:00.000Z"
        isDone
      />,
    );

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
    expect(container.textContent).toContain('<img onerror="alert(2)" src="x">');
  });

  it("updates an open link in place with aria-live while keeping focus where it was", () => {
    const supported: RippleLink = {
      ...bakerySample.links[1],
      status: "supported",
      evidence: bakerySample.links[1].evidence.filter(
        (item) => item.stance === "supports",
      ),
    };
    const disputed: RippleLink = bakerySample.links[1];

    const { rerender } = render(
      <div>
        <button type="button">Keep focus</button>
        <EvidencePanel
          link={supported}
          fromLabel="Freight and fuel costs"
          toLabel="Imported edible oil cost"
          sources={bakerySample.sources}
          runStartedAt={bakerySample.startedAt}
          isDone={false}
        />
      </div>,
    );

    const btn = screen.getByRole("button", { name: "Keep focus" });
    btn.focus();
    fireEvent.click(btn);
    expect(document.activeElement).toBe(btn);
    expect(screen.getByText("Supported")).toBeTruthy();

    rerender(
      <div>
        <button type="button">Keep focus</button>
        <EvidencePanel
          link={disputed}
          fromLabel="Freight and fuel costs"
          toLabel="Imported edible oil cost"
          sources={bakerySample.sources}
          runStartedAt={bakerySample.startedAt}
          isDone
        />
      </div>,
    );

    expect(document.activeElement).toBe(btn);
    expect(screen.getByText("Disputed")).toBeTruthy();
    const live = document.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toContain("Disputed, 83 of 100");
  });

  it("uses no raw hex codes and imports no server/engine modules", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(
      resolve(process.cwd(), "components/evidence-panel.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/lib\/(you|ai)\//);
  });
});
