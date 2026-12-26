// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NoticeList } from "./notice-list";

describe("NoticeList", () => {
  it("renders nothing when empty", () => {
    const { container } = render(<NoticeList notices={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows a single notice directly", () => {
    render(
      <NoticeList
        notices={[
          { id: "n1", message: "We found no source linking this event to packaging." },
        ]}
      />,
    );
    expect(
      screen.getByText("We found no source linking this event to packaging."),
    ).toBeTruthy();
  });

  it("collapses 6 notices behind a compact closed summary so the map stays in view", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({
      id: `n-${i}`,
      message: `Note number ${i + 1}`,
    }));
    const { container } = render(<NoticeList notices={six} />);
    const details = container.querySelector("details");
    expect(details).not.toBeNull();
    expect(details?.hasAttribute("open")).toBe(false);
    expect(screen.getByText("6 notes about this map")).toBeTruthy();
    expect(screen.getByText("Note number 6")).toBeTruthy();
  });
});
