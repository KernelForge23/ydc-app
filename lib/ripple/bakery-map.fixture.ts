import type { RippleLink } from "./types";

// A bakery map that A3 made, kept fixed so that RIPPLE_CACHE=on makes live tests free to repeat.
const map: [from: string, to: string, claim: string, query: string][] = [
  ["event", "crude", "Strait of Hormuz disruptions may increase global crude oil prices.", "crude oil prices Strait of Hormuz disruption global"],
  ["event", "freight", "Shipping blockages in the Middle East may raise maritime freight rates.", "maritime freight rates Middle East shipping disruption"],
  ["crude", "fuel", "Higher crude oil prices may increase local transport fuel costs.", "fuel prices rise transport India"],
  ["freight", "oil-import", "Higher freight rates may increase the cost of importing edible oils.", "edible oil import shipping costs India"],
  ["crude", "plastic", "Higher crude oil prices may raise plastic packaging material prices.", "plastic packaging material prices India petrochemicals"],
  ["oil-import", "oil-bill", "Increased import costs may raise your oil and fat costs.", "edible oil prices bakery India"],
  ["plastic", "packaging-bill", "Higher plastic packaging material prices may increase your packaging costs.", "bakery packaging material prices India"],
];

export const bakeryLinks = map.map(([from, to, claim]): RippleLink => ({
  id: `l-${from}-${to}`, from: `n-${from}`, to: `n-${to}`, claim,
  status: "checking", score: null, scoreParts: null, evidence: [],
}));
export const bakeryQueries = new Map(bakeryLinks.map(({ id }, index) => [id, map[index][3]]));
