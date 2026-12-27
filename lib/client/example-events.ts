import type { RippleRequest } from "@/lib/ripple/types";

/** One-click events to try. They only fill in the form, so the user can still change them. */
export const EXAMPLE_EVENTS: { name: string; request: RippleRequest }[] = [
  {
    name: "Onion prices for a restaurant",
    request: {
      event: "Onion prices rise in Maharashtra",
      businessType: "Restaurant",
      city: "Nashik",
      purchases: ["Onions", "Tomatoes", "Cooking oil", "LPG"],
    },
  },
  {
    name: "Red Sea crisis for a furniture shop",
    request: {
      event: "Red Sea crisis",
      businessType: "Furniture shop",
      city: "Jaipur",
      purchases: ["Imported wood", "Foam", "Fabric", "Metal fittings"],
    },
  },
  {
    name: "GST changes for a grocery store",
    request: {
      event: "GST changes on packaged food",
      businessType: "Grocery store",
      city: "Indore",
      purchases: ["Biscuits", "Packaged snacks", "Butter", "Soft drinks"],
    },
  },
];
