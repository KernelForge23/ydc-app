import type { RippleRequest } from "@/lib/ripple/types";

/**
 * Plain demo form values for the one-click bakery button.
 * Kept separate from data/bakery-sample.ts so hand-made sample quotes/links
 * are never pulled into the live production bundle.
 */
export const BAKERY_EXAMPLE_REQUEST: RippleRequest = {
  event: "Shipping disruption in the Strait of Hormuz",
  businessType: "Bakery",
  city: "Pune",
  purchases: ["Edible oil and fat", "Flour", "Butter", "Sugar", "Packaging"],
};
