// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { ReportList } from "./report-list";

describe("ReportList", () => {
  it("shows summary and collapsible report count with publisher, safe date, and safe link", () => {
    render(
      <ReportList
        summary={bakerySample.summary}
        summarySourceIds={["s-businessline", "s-ani-duty", "s-businessline"]}
        sources={bakerySample.sources}
      />,
    );

    expect(screen.getByText(bakerySample.summary)).toBeTruthy();
    expect(screen.getByText("Based on 2 reports")).toBeTruthy();
    expect(screen.getByText("BusinessLine")).toBeTruthy();
    expect(screen.getByText("11 Dec 2026")).toBeTruthy();
    expect(screen.getByText("ANI")).toBeTruthy();
    expect(screen.getByText("24 Sep 2026")).toBeTruthy();

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("uses singular wording for 1 report and ignores missing source IDs", () => {
    render(
      <ReportList
        summary="Summary text."
        summarySourceIds={["s-businessline", "s-missing"]}
        sources={bakerySample.sources}
      />,
    );
    expect(screen.getByText("Based on 1 report")).toBeTruthy();
  });

  it("renders unsafe URLs as plain text rather than clickable anchors", () => {
    render(
      <ReportList
        summary="Summary."
        summarySourceIds={["s-unsafe"]}
        sources={[
          {
            ...bakerySample.sources[0],
            id: "s-unsafe",
            url: "javascript:alert(1)",
            title: "Unsafe Report",
          },
        ]}
      />,
    );
    expect(screen.getByText("Unsafe Report")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Unsafe Report" })).toBeNull();
  });
});
