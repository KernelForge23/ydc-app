import { describe, expect, it } from "vitest";
import { cleanText, isNearCopy, quoteIsOnPage } from "./quote-check";

const page =
  "Intro.\n\nThe [Basic Customs Duty](https://x.in/a) on **crude palm oil** has been\nreduced from 10 per cent to 5 per cent \u2013 the \u201Cbiggest\u201D cut this year. Freight rose 15 per cent in one single month across the Gulf.";

describe("the agreed cases", () => {
  it.each([
    ["The Basic Customs Duty on crude palm oil has been reduced from 10 per cent to 5 per cent", true],
    ['to 5 per cent - the "biggest" cut this year.', true],
    ["The Basic Customs Duty on crude palm oil has been reduced from 10 per cent to 7 per cent", false],
    ["5 per cent in one single month across the Gulf.", false],
    ["The Basic Customs Duty on crude palm oil ... Freight rose 15 per cent", false],
    ["Customs duty on palm oil was cut by half by the government", false],
    ["crude palm oil", false],
    ["", false],
  ])("%j is %s", (quote, expected) => expect(quoteIsOnPage(quote, page)).toBe(expected));

  it("finds nothing on an empty page", () => {
    expect(quoteIsOnPage("The Basic Customs Duty on crude palm oil", "")).toBe(false);
  });
});

describe("numbers and words are never cut", () => {
  const rest = " per cent in the last week of the month";
  it.each([
    [`Costs rose 1.5${rest}`, `5${rest}`],
    [`Costs rose 1,500${rest}`, `500${rest}`],
    [`Costs rose 10-15${rest}`, `15${rest}`],
    [`Growth was \u22125${rest}`, `5${rest}`],
    ["Edible oil costs in Pune rose by 5.5 per cent", "Edible oil costs in Pune rose by 5"],
    ["Edible oil costs in Pune rose by 5,000 rupees", "Edible oil costs in Pune rose by 5"],
    ["Edible oil costs in Pune rose by 5% this week", "Edible oil costs in Pune rose by 5"],
    ["Edible oil costs in Pune rose unexpectedly", "Edible oil costs in Pune rose un"],
    ["It is unlikely that edible oil prices will rise", "likely that edible oil prices will rise"],
    ["\u0924\u0947\u0932 \u0915\u0940 \u0915\u0940\u092E\u0924\u0947\u0902 \u092A\u0941\u0923\u0947 \u092E\u0947\u0902 \u092C\u0939\u0941\u0924 \u0924\u0947\u091C\u093C\u0940 \u0938\u0947 \u092C\u0922\u093C\u0940\u0902", "\u0924\u0947\u0932 \u0915\u0940 \u0915\u0940\u092E\u0924\u0947\u0902 \u092A\u0941\u0923\u0947 \u092E\u0947\u0902 \u092C\u0939\u0941\u0924 \u0924\u0947\u091C\u093C\u0940 \u0938\u0947 \u092C\u0922\u093C\u0940"],
  ])("in %j, refuses %j", (text, quote) => {
    expect(quoteIsOnPage(quote, text)).toBe(false);
    expect(quoteIsOnPage(text, text)).toBe(true);
  });

  it("accepts a whole copy even when a cut one comes first", () => {
    const quote = `5${rest}`;
    expect(quoteIsOnPage(quote, `Freight rose 15${rest}. Fuel rose 5${rest}.`)).toBe(true);
  });
});

it("needs 30 to 300 characters", () => {
  const sized = (length: number) => "word ".repeat(80).slice(0, length - 1) + "x";
  for (const [length, expected] of [[29, false], [30, true], [300, true], [301, false]] as const) {
    expect(quoteIsOnPage(sized(length), sized(length)), `${length}`).toBe(expected);
  }
});

it("is strict about capitals, letters and order", () => {
  const text = "Palm oil prices rose sharply across India this month.";
  for (const quote of [text.toLowerCase(), text.replace("sharply", "sharpIy"), text.replace("rose", "fell"), `${text} Again.`]) {
    expect(quoteIsOnPage(quote, text)).toBe(false);
  }
});

it("cleans both texts the same way", () => {
  expect(cleanText("a\u00A0b\u200B **c** ![alt text](http://i.in/x.png) | `d` \\_e\\_ \uFEFF")).toBe("a b c d e");
});

describe("nearly identical quotes", () => {
  // Real pairs that two sites ran in our live tests.
  it.each([
    ["He added that rising crude prices are pushing up not just oil procurement costs but also packaging expenses, lamination, plastics, and paper, all of which form a significant share of what FMCG companies spend.",
      "Rising crude prices affect not just oil procurement but also lamination, plastic and paper-based packaging materials, all of which form a significant part of FMCG costs,"],
    ["Biscuits, namkeen, frozen foods, instant meals and bakery products are all becoming more expensive as manufacturers absorb rising input costs and eventually pass them on.",
      "This ripple effect is now becoming visible across FMCG shelves too. Biscuits, namkeen, frozen foods, instant meals and even bakery products are becoming costlier as manufacturers battle rising input costs."],
  ])("are copies: %s", (a, b) => {
    expect(isNearCopy(a, b)).toBe(true);
    expect(isNearCopy(b, a)).toBe(true);
  });

  it.each([
    ["Higher freight, insurance costs, rupee depreciation, and oil-exporting countries diverting cooking oils for biofuel have impacted the landed cost,",
      "Shipping routes have been affected and insurance costs for cargo have risen, pushing up landed prices."],
    ["Average prices of imported palm oil in Mumbai rose by 5 per cent during the last month, traders said.",
      "Average prices of imported palm oil in Mumbai rose by 9 per cent during the last month, traders said."],
    ["Oil prices rose sharply in India.", "Oil prices rose sharply in India."],
  ])("are not copies: %s", (a, b) => expect(isNearCopy(a, b)).toBe(false));
});
