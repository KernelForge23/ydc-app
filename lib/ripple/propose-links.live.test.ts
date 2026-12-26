import { expect, it } from "vitest";
import { proposeLinks } from "./propose-links";

// Costs one or two Gemini calls for each business, and no You.com credit.
const event = "Shipping disruption in the Strait of Hormuz";
const summary =
  "Shipping through the Strait of Hormuz remains severely disrupted, with traffic about 80% below pre-war levels amid ongoing tanker attacks and mine strikes.";

it.concurrent.each([
  { businessType: "Bakery", city: "Pune", purchases: ["Edible oil and fat", "Flour", "Butter", "Sugar", "Packaging"] },
  { businessType: "Tailor", city: "Surat", purchases: ["Polyester fabric", "Cotton fabric", "Thread", "Buttons and zips"] },
])("maps the event for a $businessType in $city", async (business) => {
  const started = performance.now();
  const { nodes, links, queries } = await proposeLinks({ event, ...business }, summary);
  const label = new Map(nodes.map((node) => [node.id, node.label]));
  const arrow = { up: "(up)", down: "(down)", unclear: "(unclear)" };
  console.log(
    [
      `${business.businessType.toUpperCase()} in ${business.city}: ${nodes.length} boxes, ${links.length} links (${((performance.now() - started) / 1000).toFixed(1)} s). NOTHING HERE IS PROVEN YET.`,
      ...nodes.map((node) => `  level ${node.level}  ${node.kind.padEnd(6)}  ${node.label} ${arrow[node.direction]}`),
      "LINKS",
      ...links.map((link) => `  ${label.get(link.from)}  ->  ${label.get(link.to)}\n      ${link.claim}\n      search: ${queries.get(link.id)}`),
    ].join("\n"),
  );
  expect(nodes.some((node) => node.kind === "impact")).toBe(true);
});
