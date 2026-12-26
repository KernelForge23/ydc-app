"use client";

import { useMemo } from "react";
import { formatIsoDate, getSafeWebUrl } from "@/components/evidence-panel";
import type { Source } from "@/lib/ripple/types";

export interface ReportListProps {
  summary: string;
  summarySourceIds: readonly string[];
  sources: readonly Source[];
}

export function ReportList({
  summary,
  summarySourceIds,
  sources,
}: ReportListProps) {
  const reports = useMemo(() => {
    const byId = new Map<string, Source>();
    for (const source of sources) {
      byId.set(source.id, source);
    }
    const seen = new Set<string>();
    const list: Source[] = [];
    for (const id of summarySourceIds) {
      if (seen.has(id)) continue;
      const found = byId.get(id);
      if (found) {
        seen.add(id);
        list.push(found);
      }
    }
    return list;
  }, [sources, summarySourceIds]);

  if (!summary) {
    return null;
  }

  const reportWord = reports.length === 1 ? "report" : "reports";

  return (
    <div className="flex flex-col gap-2">
      <p className="max-w-3xl text-[16px] leading-6 text-ink">{summary}</p>

      {reports.length > 0 ? (
        <details className="rounded-lg border border-line bg-page px-4 py-1">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[14px] font-medium leading-5 text-accent min-[900px]:min-h-[32px]">
            Based on {reports.length} {reportWord}
          </summary>

          <ul className="mt-2 flex flex-col gap-2 border-t border-line pt-2 text-[14px] leading-5">
            {reports.map((report) => {
              const safeUrl = getSafeWebUrl(report.url);
              return (
                <li
                  key={report.id}
                  className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-2"
                >
                  <span className="font-semibold text-ink">
                    {report.publisher || "Unknown publisher"}
                  </span>
                  <span className="text-quiet">
                    {formatIsoDate(report.publishedAt)}
                  </span>
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-words text-accent underline underline-offset-2 hover:opacity-85"
                    >
                      {report.title || safeUrl}
                    </a>
                  ) : (
                    <span className="break-words text-ink">
                      {report.title || "Source link unavailable"}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
