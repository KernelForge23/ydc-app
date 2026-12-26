import { expect, it } from "vitest";
import { findEvent } from "./find-event";

// Costs at most $0.01 in You.com credit for each event, and one Gemini call.
it.concurrent.each(["Shipping disruption in the Strait of Hormuz", "India cuts import duty on edible oil"])(
  "finds %s",
  async (event) => {
    const started = performance.now();
    const found = await findEvent(event);
    const lines = found.reports.map(
      ({ source }) => `${found.summarySourceIds.includes(source.id) ? "*" : " "} ${source.publishedAt ?? "no date   "}  ${source.tier.padEnd(8)}  ${source.publisher}: ${source.title}\n              ${source.url}`,
    );
    console.log(
      [
        `EVENT    ${event}  (${((performance.now() - started) / 1000).toFixed(1)} s)`,
        `SUMMARY  ${found.summary}`,
        `         written by ${found.writtenBy === "ai" ? "Gemini" : "the best report (Gemini failed or its text did not pass the checks)"}, from ${found.summarySourceIds.length} report(s)`,
        ...found.notices.map((notice) => `NOTICE   ${notice.message}`),
        "REPORTS  (* = used for the summary)",
        ...lines,
      ].join("\n"),
    );
    expect(found.reports.filter(({ source }) => source.publishedAt).length).toBeGreaterThanOrEqual(3);
  },
);
