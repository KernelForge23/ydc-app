import { expect, it } from "vitest";
import { z } from "zod";
import { answer } from "./answer";
import { extract } from "./extract";
import { financeResearch, research } from "./research";
import { search } from "./search";

// Costs about $0.17 in You.com credit, or nothing with RIPPLE_CACHE=on once the replies are saved.
const ARTICLE =
  "https://www.thehindubusinessline.com/economy/logistics/hormuz-disruption-threatens-to-raise-indias-food-import-costs-as-freight-fuel-prices-climb/article71803110.ece";

const findings = z.object({
  findings: z.array(z.object({ what_changed: z.string(), source_url: z.string().nullable() })),
});
const companies = z.object({
  companies: z.array(z.object({ name: z.string(), exposure: z.string(), source_urls: z.array(z.string()) })),
});

const checks: Record<string, () => Promise<string>> = {
  search: async () => {
    const pages = await search({ query: "Strait of Hormuz shipping disruption India import costs", freshness: "month", country: "IN" });
    expect(pages.length).toBeGreaterThan(0);
    return `${pages.length} pages, ${pages.filter((p) => p.pageAge).length} dated, ${pages.filter((p) => p.highlights.length).length} with highlights`;
  },
  extract: async () => {
    const page = await extract(ARTICLE);
    expect(page.text.length).toBeGreaterThan(800);
    return `${page.text.length} characters`;
  },
  research: async () => {
    const { content, sources } = await research({
      input:
        "Find evidence from the last 12 months that weakens this claim: Higher freight costs may make imported edible oil more expensive in India. Prefer official notices. Give one source page for each finding.",
      schema: findings,
    });
    expect(sources.length).toBeGreaterThan(0);
    return `${content.findings.length} findings, ${sources.length} sources`;
  },
  financeResearch: async () => {
    const { content, sources } = await financeResearch({
      input:
        "Which companies listed in India are most exposed to higher imported edible oil costs? Name up to 3 and explain how each is exposed. Facts only, with no opinion on their shares.",
      schema: companies,
    });
    expect(sources.length).toBeGreaterThan(0);
    return `${content.companies.map((c) => c.name).join(", ")}; ${sources.length} sources`;
  },
  answer: async () => {
    const reply = await answer({ query: "Did India cut the import duty on edible oil in 2026?", freshness: "year", country: "IN" });
    expect(reply.text).not.toBe("");
    return `${reply.text.length} characters, ${reply.citations.length} citations`;
  },
};

it("all five You.com APIs answer", async () => {
  const lines = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      const started = performance.now();
      const result = await check().then((text) => `OK      ${text}`, (error: Error) => `FAILED  ${error.message}`);
      return `${name.padEnd(16)} ${((performance.now() - started) / 1000).toFixed(1).padStart(5)} s  ${result}`;
    }),
  );
  console.log(lines.join("\n"));
  expect(lines.filter((line) => line.includes("FAILED"))).toEqual([]);
});
