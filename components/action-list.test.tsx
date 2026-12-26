// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { ActionList } from "./action-list";

describe("ActionList", () => {
  it("renders numbered actions with clickable Based on link buttons and disclaimer", () => {
    const onSelect = vi.fn();
    render(
      <ActionList
        actions={bakerySample.actions}
        links={bakerySample.links}
        nodes={bakerySample.nodes}
        isDone
        isCancelled={false}
        onSelectLink={onSelect}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "What to do this week" }),
    ).toBeTruthy();
    expect(screen.getByText(bakerySample.actions[0].text)).toBeTruthy();
    expect(screen.getByText(bakerySample.actions[1].text)).toBeTruthy();

    const buttons = screen.getAllByRole("button", {
      name: /Freight and fuel costs → Imported edible oil cost/,
    });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    expect(onSelect).toHaveBeenCalledWith("l-freight-oil");

    expect(
      screen.getByText("Based on public sources. Not financial advice."),
    ).toBeTruthy();
  });

  it("still shows action text when a referenced link is missing", () => {
    render(
      <ActionList
        actions={[
          {
            id: "a-missing",
            text: "Check supplier terms before reordering.",
            linkIds: ["l-does-not-exist"],
          },
        ]}
        links={bakerySample.links}
        nodes={bakerySample.nodes}
        isDone
        isCancelled={false}
        onSelectLink={vi.fn()}
      />,
    );
    expect(
      screen.getByText("Check supplier terms before reordering."),
    ).toBeTruthy();
    expect(screen.getByText("Based on: supporting link unavailable.")).toBeTruthy();
  });

  it("explains clearly when there are no actions after done or cancel, and hides while running", () => {
    const { container, rerender } = render(
      <ActionList
        actions={[]}
        links={[]}
        nodes={[]}
        isDone={false}
        isCancelled={false}
        onSelectLink={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <ActionList
        actions={[]}
        links={[]}
        nodes={[]}
        isDone
        isCancelled={false}
        onSelectLink={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "No actions suggested because this run did not find enough sourced effects.",
      ),
    ).toBeTruthy();

    rerender(
      <ActionList
        actions={[]}
        links={[]}
        nodes={[]}
        isDone={false}
        isCancelled
        onSelectLink={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "Stopped before actions were written. This map is not complete.",
      ),
    ).toBeTruthy();
  });
});
