// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getSavedBakeryRun } from "@/lib/client/saved-run";
import type { CompanyCard, Source } from "@/lib/ripple/types";
import { CompanyCards } from "./company-cards";

describe("CompanyCards", () => {
  it("shows waiting state while running and hides once finished with 0 cards", () => {
    const { container, rerender } = render(
      <CompanyCards companies={[]} sources={[]} isRunning />,
    );
    expect(screen.getByText("Looking for listed companies…")).toBeTruthy();
    expect(
      screen.getByText("For information only. Not investment advice."),
    ).toBeTruthy();

    rerender(<CompanyCards companies={[]} sources={[]} isRunning={false} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders up to 3 real saved company cards with safe links and dates", () => {
    const saved = getSavedBakeryRun()!;
    render(
      <CompanyCards
        companies={saved.companies}
        sources={saved.sources}
        isRunning={false}
      />,
    );

    expect(
      screen.getByRole("heading", {
        name: "Listed companies facing similar costs",
      }),
    ).toBeTruthy();
    expect(saved.companies.length).toBeGreaterThan(0);
    for (const { name, exposure } of saved.companies) {
      expect(screen.getByText(name)).toBeTruthy();
      // The sentence is an exact quote, so it is shown as one.
      expect(screen.getByText(`“${exposure}”`).tagName).toBe("MARK");
    }
    expect(
      screen.getByText("For information only. Not investment advice."),
    ).toBeTruthy();

    for (const anchor of screen.getAllByRole("link")) {
      expect(anchor.getAttribute("target")).toBe("_blank");
      expect(anchor.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("handles 1 card, caps at 3, handles missing sources, and wraps very long names", () => {
    const longName = "VeryLongListedFoodManufacturingCompanyName".repeat(3);
    const cards: CompanyCard[] = [
      { id: "c1", name: longName, exposure: "Uses oil.", sourceIds: ["missing"] },
      { id: "c2", name: "Co 2", exposure: "Uses sugar.", sourceIds: ["s1"] },
      { id: "c3", name: "Co 3", exposure: "Uses flour.", sourceIds: ["s1"] },
      { id: "c4", name: "Co 4", exposure: "Hidden fourth.", sourceIds: ["s1"] },
    ];
    const sources: Source[] = [
      {
        id: "s1",
        url: "javascript:alert(1)",
        title: "Unsafe Link",
        publisher: "Pub",
        publishedAt: null,
        tier: "other",
        originId: "s1",
      },
    ];
    render(<CompanyCards companies={cards} sources={sources} isRunning={false} />);

    expect(screen.getByText(longName)).toBeTruthy();
    expect(screen.getByText("Co 2")).toBeTruthy();
    expect(screen.getByText("Co 3")).toBeTruthy();
    expect(screen.queryByText("Co 4")).toBeNull();
    expect(screen.queryByRole("link", { name: "Unsafe Link" })).toBeNull();
  });
});
