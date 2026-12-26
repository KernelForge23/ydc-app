import { expect, it } from "vitest";
import { findCompanies } from "./companies";

// Costs about $0.15 in You.com credit, or nothing with RIPPLE_CACHE=on once the replies are saved.
it("finds listed companies that face the bakery's costs", async () => {
  const started = performance.now();
  const found = await findCompanies({
    event: "Shipping disruption in the Strait of Hormuz",
    businessType: "Bakery",
    city: "Pune",
    purchases: ["Edible oil and fat", "Flour", "Butter", "Sugar", "Packaging"],
  });
  console.log([
    `${found.length} cards in ${((performance.now() - started) / 1000).toFixed(1)} s`,
    ...found.flatMap(({ card, sources }) => [`CARD ${card.name}: ${card.exposure}`, ...sources.map(({ url }) => `     ${url}`)]),
  ].join("\n"));
  expect(found.length).toBeGreaterThan(0);
});
