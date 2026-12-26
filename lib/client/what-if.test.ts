import { describe, expect, it } from "vitest";
import {
  calculateWhatIf,
  formatPercentOneDecimal,
  formatRupees,
  parseRupeeAmount,
} from "./what-if";

describe("what-if integer paise math", () => {
  it("computes the bakery example 18 + 12 + 40 + 10 + 8 = 88 and +20% on 18", () => {
    const rows = [
      { id: "r1", label: "Oil and fat", paise: 1800 },
      { id: "r2", label: "Sugar", paise: 1200 },
      { id: "r3", label: "Flour", paise: 4000 },
      { id: "r4", label: "Butter", paise: 1000 },
      { id: "r5", label: "Packaging", paise: 800 },
    ];
    const result = calculateWhatIf(rows, "r1", 20);
    expect(result.oldTotalPaise).toBe(8800);
    expect(result.newTotalPaise).toBe(9160);
    expect(result.diffPaise).toBe(360);
    expect(formatRupees(result.oldTotalPaise)).toBe("₹88");
    expect(formatRupees(result.newTotalPaise)).toBe("₹91.60");
    expect(formatRupees(result.diffPaise)).toBe("₹3.60");
    expect(formatPercentOneDecimal(result.diffPaise, result.oldTotalPaise)).toBe(
      "4.1%",
    );
  });

  it("handles 0.10 + 0.20 = 0.30 exactly and rounds 33.33 + 10% to 36.66", () => {
    const a = parseRupeeAmount("0.10");
    const b = parseRupeeAmount("0.20");
    expect(a).toEqual({ ok: true, paise: 10 });
    expect(b).toEqual({ ok: true, paise: 20 });

    const sum = calculateWhatIf(
      [
        { id: "a", label: "A", paise: 10 },
        { id: "b", label: "B", paise: 20 },
      ],
      null,
      0,
    );
    expect(sum.oldTotalPaise).toBe(30);
    expect(formatRupees(sum.oldTotalPaise)).toBe("₹0.30");

    const rounded = calculateWhatIf(
      [{ id: "c", label: "C", paise: 3333 }],
      "c",
      10,
    );
    expect(rounded.newTotalPaise).toBe(3666);
    expect(formatRupees(rounded.newTotalPaise)).toBe("₹36.66");
  });

  it("handles -50%, 0%, and +100% bounds accurately", () => {
    const rows = [{ id: "r1", label: "Oil", paise: 1800 }];

    const down = calculateWhatIf(rows, "r1", -50);
    expect(down.newTotalPaise).toBe(900);
    expect(down.diffPaise).toBe(-900);

    const flat = calculateWhatIf(rows, "r1", 0);
    expect(flat.newTotalPaise).toBe(1800);
    expect(flat.diffPaise).toBe(0);

    const up = calculateWhatIf(rows, "r1", 100);
    expect(up.newTotalPaise).toBe(3600);
    expect(up.diffPaise).toBe(1800);

    // Clamps out-of-range inputs cleanly.
    expect(calculateWhatIf(rows, "r1", -90).appliedPercent).toBe(-50);
    expect(calculateWhatIf(rows, "r1", 250).appliedPercent).toBe(100);
  });

  it("ignores empty rows and omits percentage when old total is 0", () => {
    const result = calculateWhatIf(
      [
        { id: "r1", label: "Oil", paise: 0 },
        { id: "r2", label: "Flour", paise: null },
      ],
      "r1",
      50,
    );
    expect(result.includedRows).toHaveLength(1);
    expect(result.oldTotalPaise).toBe(0);
    expect(result.newTotalPaise).toBe(0);
    expect(result.totalPercentChange).toBeNull();
    expect(formatPercentOneDecimal(result.diffPaise, result.oldTotalPaise)).toBe(
      null,
    );
  });

  it("parses commas and rejects negatives, letters, >2 decimals, and amounts above ₹1,00,000", () => {
    expect(parseRupeeAmount("")).toEqual({ ok: true, paise: null });
    expect(parseRupeeAmount("   ")).toEqual({ ok: true, paise: null });
    expect(parseRupeeAmount("1,200")).toEqual({ ok: true, paise: 120000 });
    expect(parseRupeeAmount("1,00,000")).toEqual({
      ok: true,
      paise: 10000000,
    });
    expect(parseRupeeAmount("100000.00")).toEqual({
      ok: true,
      paise: 10000000,
    });

    expect(parseRupeeAmount("-5").ok).toBe(false);
    expect(parseRupeeAmount("abc").ok).toBe(false);
    expect(parseRupeeAmount("12abc").ok).toBe(false);
    expect(parseRupeeAmount("12.345").ok).toBe(false);
    expect(parseRupeeAmount("100000.01").ok).toBe(false);
    expect(parseRupeeAmount("1,00,001").ok).toBe(false);
    expect(parseRupeeAmount("999999999999").ok).toBe(false);
  });
});
