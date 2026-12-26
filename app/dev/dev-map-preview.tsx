"use client";

import { useState } from "react";
import { RippleMap } from "@/components/ripple-map";
import type { RippleLink, RippleNode } from "@/lib/ripple/types";

// Clearly labelled layout stress-test data (placeholder text only; zero quotes/sources).
const STRESS_NODES: RippleNode[] = [
  { id: "n-event", kind: "event", label: "Hormuz shipping disrupted", level: 0, direction: "unclear" },
  { id: "n-freight", kind: "effect", label: "Freight and fuel costs", level: 1, direction: "up" },
  { id: "n-rupee", kind: "effect", label: "Rupee exchange rate pressure", level: 1, direction: "down" },
  { id: "n-oil", kind: "effect", label: "Imported edible oil cost", level: 2, direction: "up" },
  { id: "n-gas", kind: "effect", label: "Commercial LPG and energy", level: 2, direction: "up" },
  { id: "n-pack", kind: "effect", label: "Plastic and carton supply", level: 2, direction: "unclear" },
  { id: "n-sugar", kind: "effect", label: "Bulk transport surcharges", level: 2, direction: "up" },
  { id: "n-bakery-oil", kind: "impact", label: "Your oil and fat cost", level: 3, direction: "up" },
  { id: "n-bakery-oven", kind: "impact", label: "Your oven fuel cost", level: 3, direction: "up" },
  { id: "n-bakery-pack", kind: "impact", label: "Your packaging cost", level: 3, direction: "unclear" },
];

const STRESS_LINKS: RippleLink[] = [
  { id: "l-1", from: "n-event", to: "n-freight", claim: "Placeholder claim 1.", status: "supported", score: 75, scoreParts: null, evidence: [] },
  { id: "l-2", from: "n-event", to: "n-rupee", claim: "Placeholder claim 2.", status: "limited", score: 52, scoreParts: null, evidence: [] },
  { id: "l-3", from: "n-freight", to: "n-oil", claim: "Placeholder claim 3.", status: "disputed", score: 83, scoreParts: null, evidence: [] },
  { id: "l-4", from: "n-freight", to: "n-gas", claim: "Placeholder claim 4.", status: "supported", score: 68, scoreParts: null, evidence: [] },
  { id: "l-5", from: "n-freight", to: "n-pack", claim: "Placeholder claim 5.", status: "unproven", score: null, scoreParts: null, evidence: [] },
  { id: "l-6", from: "n-freight", to: "n-sugar", claim: "Placeholder claim 6.", status: "checking", score: null, scoreParts: null, evidence: [] },
  { id: "l-7", from: "n-rupee", to: "n-oil", claim: "Placeholder claim 7.", status: "limited", score: 45, scoreParts: null, evidence: [] },
  { id: "l-8", from: "n-rupee", to: "n-pack", claim: "Placeholder claim 8.", status: "unproven", score: null, scoreParts: null, evidence: [] },
  { id: "l-9", from: "n-oil", to: "n-bakery-oil", claim: "Placeholder claim 9.", status: "limited", score: 45, scoreParts: null, evidence: [] },
  { id: "l-10", from: "n-gas", to: "n-bakery-oven", claim: "Placeholder claim 10.", status: "supported", score: 70, scoreParts: null, evidence: [] },
  { id: "l-11", from: "n-pack", to: "n-bakery-pack", claim: "Placeholder claim 11.", status: "unproven", score: null, scoreParts: null, evidence: [] },
  { id: "l-12", from: "n-sugar", to: "n-bakery-oil", claim: "Placeholder claim 12.", status: "disputed", score: 62, scoreParts: null, evidence: [] },
];

export function DevMapPreview() {
  const [selectedStandard, setSelectedStandard] = useState<string | null>("l-3");
  const [selectedRoomy, setSelectedRoomy] = useState<string | null>("l-3");

  return (
    <>
      <section className="rounded-lg border border-line bg-card p-6 sm:p-8">
        <h2 className="text-[18px] font-semibold leading-7 text-ink">
          12-link map — Option A: Standard spacing (row gap 32 px)
        </h2>
        <p className="mt-2 mb-4 text-[14px] leading-5 text-quiet">
          Layout preview with placeholder labels — not live evidence. Four
          columns are 852 px wide.
        </p>
        <RippleMap
          nodes={STRESS_NODES}
          links={STRESS_LINKS}
          selectedLinkId={selectedStandard}
          onSelectLink={setSelectedStandard}
          spacing="standard"
          hint={
            selectedStandard
              ? `Selected link ID: ${selectedStandard}. Click another link to compare.`
              : "Select any link to highlight its path."
          }
        />
      </section>

      <section className="rounded-lg border border-line bg-card p-6 sm:p-8">
        <h2 className="text-[18px] font-semibold leading-7 text-ink">
          12-link map — Option B: Roomy spacing (row gap 52 px)
        </h2>
        <p className="mt-2 mb-4 text-[14px] leading-5 text-quiet">
          Layout preview with placeholder labels — not live evidence. Same 852
          px width with extra vertical breathing room between rows.
        </p>
        <RippleMap
          nodes={STRESS_NODES}
          links={STRESS_LINKS}
          selectedLinkId={selectedRoomy}
          onSelectLink={setSelectedRoomy}
          spacing="roomy"
          hint={
            selectedRoomy
              ? `Selected link ID: ${selectedRoomy}. Click another link to compare.`
              : "Select any link to highlight its path."
          }
        />
      </section>
    </>
  );
}
