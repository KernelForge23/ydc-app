// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AskLink, EXAMPLE_QUESTIONS } from "./ask-link";

describe("AskLink", () => {
  it("validates blank and 201-char questions and sends valid ones once on double-click", () => {
    const onAsk = vi.fn();
    render(
      <AskLink
        linkId="l1"
        claim="Freight may raise oil prices."
        event="Hormuz disruption"
        city="Pune"
        isSavedExample={false}
        entry={null}
        accessCode=""
        onAccessCodeChange={vi.fn()}
        onAsk={onAsk}
      />,
    );

    const askBtn = screen.getByRole("button", { name: "Ask" });
    fireEvent.click(askBtn);
    expect(screen.getByText("Enter a question.")).toBeTruthy();
    expect(onAsk).not.toHaveBeenCalled();

    const input = screen.getByLabelText("Question about this link");
    fireEvent.change(input, { target: { value: "x".repeat(201) } });
    fireEvent.click(askBtn);
    expect(screen.getByText(/200 characters or fewer/i)).toBeTruthy();
    expect(onAsk).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "Will prices drop?" } });
    fireEvent.click(askBtn);
    fireEvent.click(askBtn);
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(onAsk).toHaveBeenCalledWith(
      "l1",
      {
        question: "Will prices drop?",
        claim: "Freight may raise oil prices.",
        event: "Hormuz disruption",
        city: "Pune",
      },
      "Will prices drop?",
    );
  });

  it("shows example questions, unsourced warning, HTML as plain text, and saved-example notice", () => {
    const onAsk = vi.fn();
    const { container } = render(
      <AskLink
        linkId="l1"
        claim="Claim."
        event="Event"
        city="Pune"
        isSavedExample
        entry={{
          status: "answered",
          question: EXAMPLE_QUESTIONS[0],
          answer: {
            text: '<script>alert(1)</script> Plain answer.',
            sources: [],
          },
        }}
        accessCode=""
        onAccessCodeChange={vi.fn()}
        onAsk={onAsk}
      />,
    );

    expect(
      screen.getByText(
        "Asking sends a live question and needs the access code.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Unsourced")).toBeTruthy();
    expect(
      screen.getByText("Treat this as a starting point, not a fact."),
    ).toBeTruthy();
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");

    fireEvent.click(
      screen.getByRole("button", { name: EXAMPLE_QUESTIONS[1] }),
    );
    expect(onAsk).toHaveBeenCalledWith(
      "l1",
      expect.objectContaining({ question: EXAMPLE_QUESTIONS[1] }),
      EXAMPLE_QUESTIONS[1],
    );
  });

  it("shows sourced replies with safe new-tab links and shows code input on 401", () => {
    const { rerender } = render(
      <AskLink
        linkId="l1"
        claim="Claim."
        event="Event"
        city="Pune"
        isSavedExample={false}
        entry={{
          status: "answered",
          question: "Any updates?",
          answer: {
            text: "Yes, duty changed.",
            sources: [
              {
                url: "https://pib.gov.in/release",
                title: "PIB Release",
                excerpt: "Duty reduced.",
              },
              {
                url: "javascript:alert(1)",
                title: "Unsafe",
                excerpt: null,
              },
            ],
          },
        }}
        accessCode=""
        onAccessCodeChange={vi.fn()}
        onAsk={vi.fn()}
      />,
    );

    const anchor = screen.getByRole("link", { name: "PIB Release" });
    expect(anchor.getAttribute("target")).toBe("_blank");
    expect(anchor.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.queryByRole("link", { name: "Unsafe" })).toBeNull();
    expect(screen.queryByText("Unsourced")).toBeNull();

    rerender(
      <AskLink
        linkId="l1"
        claim="Claim."
        event="Event"
        city="Pune"
        isSavedExample
        entry={{
          status: "error",
          question: "Any updates?",
          error: "That code didn't work.",
          needsAccessCode: true,
        }}
        accessCode=""
        onAccessCodeChange={vi.fn()}
        onAsk={vi.fn()}
      />,
    );

    expect(screen.getByText("That code didn't work.")).toBeTruthy();
    expect(screen.getByLabelText("Access code")).toBeTruthy();
  });
});
