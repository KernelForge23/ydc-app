// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { LinkList } from "./link-list";

describe("LinkList", () => {
  it("follows one line to its end before the next, toggles inline evidence, and closes on Escape returning focus", () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <LinkList
        nodes={bakerySample.nodes}
        links={[...bakerySample.links].reverse()}
        sources={bakerySample.sources}
        runStartedAt={bakerySample.startedAt}
        isDone
        selectedLinkId={null}
        onSelectLink={onSelect}
        onCloseLink={onClose}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("data-link-list-btn"))).toEqual([
      "l-event-freight",
      "l-freight-oil",
      "l-oil-bakery",
      "l-freight-packaging",
    ]);

    fireEvent.click(buttons[1]);
    expect(onSelect).toHaveBeenCalledWith("l-freight-oil");

    rerender(
      <LinkList
        nodes={bakerySample.nodes}
        links={[...bakerySample.links].reverse()}
        sources={bakerySample.sources}
        runStartedAt={bakerySample.startedAt}
        isDone
        selectedLinkId="l-freight-oil"
        onSelectLink={onSelect}
        onCloseLink={onClose}
      />,
    );

    const openBtn = screen.getByRole("button", {
      name: /Freight and fuel costs → Imported edible oil cost/,
    });
    expect(openBtn.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getByText(
        "83 counts only the supporting evidence. A recent source disagrees.",
      ),
    ).toBeTruthy();

    // Pressing Escape inside the open card closes it and returns focus to its toggle button
    fireEvent.keyDown(openBtn, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(openBtn);
  });

  it("skips links naming a missing node without crashing", () => {
    render(
      <LinkList
        nodes={bakerySample.nodes.slice(0, 2)}
        links={[
          bakerySample.links[0],
          { ...bakerySample.links[1], from: "missing-node" },
        ]}
        sources={bakerySample.sources}
        isDone
        selectedLinkId={null}
        onSelectLink={vi.fn()}
        onCloseLink={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
