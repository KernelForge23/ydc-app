// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WhatIf } from "./what-if";

describe("WhatIf", () => {
  it("starts with empty rupee boxes, disclaimer, and calculates the exact bakery sum and +20% change", () => {
    render(
      <WhatIf
        initialPurchases={[
          "oil and fat",
          "sugar",
          "flour",
          "butter",
          "packaging",
        ]}
      />,
    );

    expect(
      screen.getByText("Your own numbers. This is not a forecast."),
    ).toBeTruthy();

    const oilInput = screen.getByLabelText(
      "Amount in rupees for oil and fat",
    ) as HTMLInputElement;
    expect(oilInput.value).toBe("");

    fireEvent.change(oilInput, { target: { value: "18" } });
    fireEvent.change(
      screen.getByLabelText("Amount in rupees for sugar"),
      { target: { value: "12" } },
    );
    fireEvent.change(
      screen.getByLabelText("Amount in rupees for flour"),
      { target: { value: "40" } },
    );
    fireEvent.change(
      screen.getByLabelText("Amount in rupees for butter"),
      { target: { value: "10" } },
    );
    fireEvent.change(
      screen.getByLabelText("Amount in rupees for packaging"),
      { target: { value: "8" } },
    );

    expect(screen.getByText("₹18 + ₹12 + ₹40 + ₹10 + ₹8 = ₹88")).toBeTruthy();

    // Select oil and fat and move slider to +20%.
    const radios = screen.getAllByRole("radio");
    fireEvent.click(radios[0]);
    fireEvent.change(screen.getByRole("slider"), { target: { value: "20" } });

    expect(
      screen.getByText(
        "With oil and fat up 20%: ₹91.60, which is ₹3.60 more (4.1%).",
      ),
    ).toBeTruthy();
  });

  it("caps rows at 10, validates bad amounts, and picks no other row when removing the chosen row", () => {
    render(<WhatIf initialPurchases={["oil", "flour"]} />);

    for (let i = 0; i < 8; i += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Add row" }));
    }
    expect(screen.getAllByRole("radio")).toHaveLength(10);
    expect(screen.getByText("Maximum of 10 rows reached.")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Add row" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    // Choose oil, enter valid amount, enter invalid amount on flour.
    const radios = screen.getAllByRole("radio");
    fireEvent.click(radios[0]);
    fireEvent.change(screen.getByLabelText("Amount in rupees for oil"), {
      target: { value: "1,200" },
    });
    fireEvent.change(screen.getByLabelText("Amount in rupees for flour"), {
      target: { value: "-5" },
    });
    expect(screen.getByText("Enter 0 or a positive amount.")).toBeTruthy();

    // Removing the chosen row leaves NO row selected.
    fireEvent.click(screen.getByRole("button", { name: "Remove oil" }));
    const remainingRadios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(remainingRadios.every((radio) => !radio.checked)).toBe(true);
  });

  it("shows no percentage when total is 0 and handles blank initial purchases", () => {
    render(<WhatIf initialPurchases={[]} />);

    fireEvent.change(screen.getByLabelText("Cost name 1"), {
      target: { value: "milk" },
    });
    fireEvent.change(screen.getByLabelText("Amount in rupees for milk"), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("radio"));
    fireEvent.change(screen.getByRole("slider"), { target: { value: "50" } });

    expect(screen.getByText("₹0 = ₹0")).toBeTruthy();
    expect(screen.getByText("With milk up 50%: ₹0 (no change).")).toBeTruthy();
    expect(screen.queryByText(/\(.*%\)/)).toBeNull();
  });
});
