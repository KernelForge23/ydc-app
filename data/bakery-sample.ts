import type { RippleRun } from "../lib/ripple/types";

/**
 * Hand-assembled example for building the screens before the engine exists.
 * Quotes come from the linked pages. The links, labels and actions were written
 * by hand, so replace this with a real engine run before using it in the demo.
 */
export const bakerySample: RippleRun = {
  id: "sample-bakery",
  mode: "saved",
  startedAt: "2026-12-26T10:00:00.000Z",
  request: {
    event: "Shipping disruption in the Strait of Hormuz",
    businessType: "Bakery",
    city: "Pune",
    purchases: ["Edible oil and fat", "Flour", "Butter", "Sugar", "Packaging"],
  },
  summary:
    "Shipping through the Strait of Hormuz is severely constrained, which is adding to freight and fuel costs for food imports.",
  summarySourceIds: ["s-businessline"],
  nodes: [
    { id: "n-event", kind: "event", label: "Hormuz shipping disrupted", level: 0, direction: "unclear" },
    { id: "n-freight", kind: "effect", label: "Freight and fuel costs", level: 1, direction: "up" },
    { id: "n-oil", kind: "effect", label: "Imported edible oil cost", level: 2, direction: "up" },
    { id: "n-packaging", kind: "impact", label: "Your packaging cost", level: 2, direction: "up" },
    { id: "n-bakery-oil", kind: "impact", label: "Your oil and fat cost", level: 3, direction: "up" },
  ],
  sources: [
    {
      id: "s-businessline",
      url: "https://www.thehindubusinessline.com/economy/logistics/hormuz-disruption-threatens-to-raise-indias-food-import-costs-as-freight-fuel-prices-climb/article71803110.ece",
      title: "Hormuz disruption threatens to raise India’s food import costs as freight, fuel prices climb",
      publisher: "BusinessLine",
      publishedAt: "2026-12-11",
      tier: "news",
      originId: "businessline-hormuz",
    },
    {
      id: "s-et-duty",
      url: "https://agriculture.economictimes.indiatimes.com/news/policy-and-rural-economy/duty-cut-eases-pressure-on-edible-oil-prices-ahead-of-festive-demand/134487084",
      title: "Duty cut eases pressure on edible oil prices ahead of festive demand",
      publisher: "Economic Times",
      publishedAt: null,
      tier: "news",
      originId: "et-duty-cut",
    },
    {
      id: "s-ani-duty",
      url: "https://aninews.in/news/national/general-news/centre-reduces-customs-duty-on-crude-refined-edible-oils20260924032351/",
      title: "Centre reduces customs duty on crude, refined edible oils",
      publisher: "ANI",
      publishedAt: "2026-09-24",
      tier: "news",
      originId: "ani-duty-cut",
    },
    {
      id: "s-cmb-palm",
      url: "https://commodity-board.com/palm-oil-costs-edge-higher-pressure-builds-for-indian-packaged-foods",
      title: "Palm Oil Costs Edge Higher: Pressure Builds for Indian Packaged Foods",
      publisher: "CMB News",
      publishedAt: "2026-10-20",
      tier: "trade",
      originId: "cmb-palm-costs",
    },
  ],
  links: [
    {
      id: "l-event-freight",
      from: "n-event",
      to: "n-freight",
      claim: "The disruption is adding to freight and fuel costs.",
      status: "supported",
      score: 75,
      scoreParts: { source: 25, recency: 25, independence: 10, directness: 15 },
      evidence: [
        {
          sourceId: "s-businessline",
          quote:
            "The disruption is adding to freight and fuel costs, making the movement of food from exporting countries to importing markets more expensive.",
          stance: "supports",
          directness: "states",
        },
      ],
    },
    {
      id: "l-freight-oil",
      from: "n-freight",
      to: "n-oil",
      claim: "Higher freight costs may make imported edible oil more expensive in India.",
      status: "disputed",
      score: 83,
      scoreParts: { source: 25, recency: 25, independence: 18, directness: 15 },
      evidence: [
        {
          sourceId: "s-businessline",
          quote:
            "Higher shipping and bunker fuel costs, coupled with a weaker rupee, could make edible oils, fertilizers and other agricultural commodities more expensive.",
          stance: "supports",
          directness: "states",
        },
        {
          sourceId: "s-et-duty",
          quote:
            "Landed cost for imported edible oils had risen 8 to 11 per cent, driven by geopolitical uncertainty, higher freight and insurance charges, rupee weakness",
          stance: "supports",
          directness: "states",
        },
        {
          sourceId: "s-ani-duty",
          quote:
            "the BCD on crude soybean oil and crude palm oil has been reduced from 10 per cent to 5 per cent",
          stance: "contradicts",
          directness: "implies",
        },
      ],
    },
    {
      id: "l-oil-bakery",
      from: "n-oil",
      to: "n-bakery-oil",
      claim: "Dearer edible oil may raise what a bakery pays for oil and fat.",
      status: "limited",
      score: 45,
      scoreParts: { source: 15, recency: 15, independence: 10, directness: 5 },
      evidence: [
        {
          sourceId: "s-cmb-palm",
          quote:
            "Given palm oil’s heavy use in biscuits, snacks, chips and other processed foods, even incremental increases in oil costs can materially influence total input baskets",
          stance: "supports",
          directness: "implies",
        },
      ],
    },
    {
      id: "l-freight-packaging",
      from: "n-freight",
      to: "n-packaging",
      claim: "Higher freight costs may raise packaging prices.",
      status: "unproven",
      score: null,
      scoreParts: null,
      evidence: [],
    },
  ],
  actions: [
    {
      id: "a-hold-price",
      text: "Ask your oil supplier whether they can hold today’s price for the next month.",
      linkIds: ["l-freight-oil", "l-oil-bakery"],
    },
    {
      id: "a-check-bills",
      text: "Compare your last three oil bills before changing cake prices; September’s import duty cut may offset part of the rise.",
      linkIds: ["l-freight-oil"],
    },
  ],
  companies: [],
  notices: [
    {
      id: "notice-packaging",
      message: "We found no source linking this event to packaging prices.",
    },
  ],
};
