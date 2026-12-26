// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { EventForm } from "./event-form";

function getField(label: string) {
  return screen.getByLabelText(label) as HTMLInputElement;
}

describe("EventForm", () => {
  it("shows visible labels, main headline, and hides the saved button until wired", () => {
    render(<EventForm onSubmit={vi.fn()} />);

    expect(
      screen.getByRole("heading", {
        name: "Find the route from the news to your business",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText("Ripple shows how an event may reach the things you buy, and the quote behind each step."),
    ).toBeTruthy();
    expect(getField("News event")).toBeTruthy();
    expect(getField("Type of business")).toBeTruthy();
    expect(getField("City")).toBeTruthy();
    expect(getField("Main purchases (optional)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open the saved example" })).toBeNull();
  });

  it("refuses blank and spaces-only required fields, links errors with aria-describedby, and focuses the first problem", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    fireEvent.change(getField("News event"), { target: { value: "   " } });
    fireEvent.change(getField("Type of business"), { target: { value: "" } });
    fireEvent.change(getField("City"), { target: { value: "  \t  " } });
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    expect(onSubmit).not.toHaveBeenCalled();

    const eventInput = getField("News event");
    const businessInput = getField("Type of business");
    const cityInput = getField("City");

    expect(eventInput.getAttribute("aria-invalid")).toBe("true");
    expect(businessInput.getAttribute("aria-invalid")).toBe("true");
    expect(cityInput.getAttribute("aria-invalid")).toBe("true");

    const eventErrId = eventInput.getAttribute("aria-describedby");
    expect(eventErrId).toBeTruthy();
    expect(document.getElementById(eventErrId!)?.textContent).toContain(
      "the news event",
    );

    expect(document.activeElement).toBe(eventInput);
    // Keeps what the user typed
    expect(eventInput.value).toBe("   ");
  });

  it("accepts 200 characters and refuses 201 characters with a clear message", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    const exact200 = "a".repeat(200);
    fireEvent.change(getField("News event"), { target: { value: exact200 } });
    fireEvent.change(getField("Type of business"), {
      target: { value: "Bakery" },
    });
    fireEvent.change(getField("City"), { target: { value: "Pune" } });
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      event: exact200,
      businessType: "Bakery",
      city: "Pune",
      purchases: [],
    });

    const tooLong = "b".repeat(201);
    fireEvent.change(getField("News event"), { target: { value: tooLong } });
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/200 characters or fewer/i)).toBeTruthy();
    expect(getField("News event").value).toBe(tooLong);
  });

  it("fills the bakery example without submitting so the user can edit first", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );

    expect(onSubmit).not.toHaveBeenCalled();
    expect(getField("News event").value).toBe(bakerySample.request.event);
    expect(getField("Type of business").value).toBe(
      bakerySample.request.businessType,
    );
    expect(getField("City").value).toBe(bakerySample.request.city);

    const list = screen.getByRole("list", { name: "Added purchases" });
    for (const item of bakerySample.request.purchases) {
      expect(within(list).getByText(item)).toBeTruthy();
    }
  });

  it("allows 5 purchases, refuses a 6th with a reason, and supports removing tags", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );

    const purchaseInput = getField("Main purchases (optional)");
    fireEvent.change(purchaseInput, { target: { value: "Yeast" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByText(/up to 5 purchases/i)).toBeTruthy();
    expect(screen.queryByText("Yeast")).toBeNull();

    // Removing one allows adding a replacement
    fireEvent.click(screen.getByRole("button", { name: "Remove Packaging" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    const list = screen.getByRole("list", { name: "Added purchases" });
    expect(within(list).getByText("Yeast")).toBeTruthy();
    expect(within(list).queryByText("Packaging")).toBeNull();
  });

  it("ignores empty purchases and duplicates differing only in case or spaces", () => {
    render(<EventForm onSubmit={vi.fn()} />);

    const purchaseInput = getField("Main purchases (optional)");
    const addBtn = screen.getByRole("button", { name: "Add" });

    fireEvent.change(purchaseInput, { target: { value: "   " } });
    fireEvent.click(addBtn);
    expect(screen.queryByRole("list", { name: "Added purchases" })).toBeNull();

    fireEvent.change(purchaseInput, { target: { value: "Edible oil" } });
    fireEvent.click(addBtn);

    fireEvent.change(purchaseInput, { target: { value: "  EDIBLE   oil  " } });
    fireEvent.click(addBtn);

    const list = screen.getByRole("list", { name: "Added purchases" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("That purchase is already in your list.")).toBeTruthy();
  });

  it("adds a purchase on Enter without submitting the form", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    fireEvent.change(getField("News event"), { target: { value: "Fuel hike" } });
    fireEvent.change(getField("Type of business"), {
      target: { value: "Bakery" },
    });
    fireEvent.change(getField("City"), { target: { value: "Pune" } });

    const purchaseInput = getField("Main purchases (optional)");
    fireEvent.change(purchaseInput, { target: { value: "Butter" } });
    fireEvent.keyDown(purchaseInput, { key: "Enter" });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Butter")).toBeTruthy();
    expect(purchaseInput.value).toBe("");
  });

  it("automatically adds valid un-added text left in the purchase box when submitting", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    fireEvent.change(getField("News event"), { target: { value: "Fuel hike" } });
    fireEvent.change(getField("Type of business"), {
      target: { value: "Bakery" },
    });
    fireEvent.change(getField("City"), { target: { value: "Pune" } });
    fireEvent.change(getField("Main purchases (optional)"), {
      target: { value: "Sugar" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      event: "Fuel hike",
      businessType: "Bakery",
      city: "Pune",
      purchases: ["Sugar"],
    });
  });

  it("submits only once when double-clicking the main button", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );
    const submitBtn = screen.getByRole("button", { name: "Show the route" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("preserves Hindi text, emoji, and HTML-like strings verbatim", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    const event = "तेल की कीमत 🛢️ <b>bold</b>";
    const businessType = "बेकरी <b>shop</b>";
    const city = "पुणे";
    const purchase = "घी 🧈 <b>pure</b>";

    fireEvent.change(getField("News event"), { target: { value: event } });
    fireEvent.change(getField("Type of business"), {
      target: { value: businessType },
    });
    fireEvent.change(getField("City"), { target: { value: city } });
    fireEvent.change(getField("Main purchases (optional)"), {
      target: { value: purchase },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByText(purchase)).toBeTruthy();
    expect(document.querySelector("b")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));

    expect(onSubmit).toHaveBeenCalledWith({
      event,
      businessType,
      city,
      purchases: [purchase],
    });
  });

  it("does not contain raw hex colour codes", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(
      resolve(process.cwd(), "components/event-form.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("does not import server/engine modules into browser code", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(
      resolve(process.cwd(), "components/event-form.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/lib\/(you|ai)\//);
  });

  it("refuses a 6th or too-long purchase left in the box on submit and deduplicates case/space repeats", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Use the bakery example" }),
    );
    const purchaseInput = getField("Main purchases (optional)");
    const submitBtn = screen.getByRole("button", { name: "Show the route" });

    // 6th item left in box on submit is refused
    fireEvent.change(purchaseInput, { target: { value: "Yeast" } });
    fireEvent.click(submitBtn);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/up to 5 purchases/i)).toBeTruthy();

    // 201-char item left in box on submit is refused
    fireEvent.change(purchaseInput, { target: { value: "x".repeat(201) } });
    fireEvent.click(submitBtn);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/200 characters or fewer/i)).toBeTruthy();

    // Case/space duplicate left in box on submit is not added twice
    fireEvent.change(purchaseInput, { target: { value: "  FLOUR  " } });
    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(bakerySample.request);
  });

  it("shows Open the saved example only when onOpenSaved is provided", () => {
    const onOpenSaved = vi.fn();
    render(<EventForm onSubmit={vi.fn()} onOpenSaved={onOpenSaved} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Open the saved example" }),
    );
    expect(onOpenSaved).toHaveBeenCalledTimes(1);
  });
});
