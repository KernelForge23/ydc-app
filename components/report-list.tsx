"use client";

import { useMemo } from "react";
import { formatIsoDate, getSafeWebUrl } from "@/components/evidence-panel";
import { ChevronIcon } from "@/components/icons";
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
    <div className="flex flex-col gap-3">
      <p className="max-w-[70ch] text-[19px] leading-7">{summary}</p>

      {reports.length > 0 ? (
        <details className="fold">
          <summary className="-ml-2 inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[16px] font-bold text-accent hover:bg-page">
            <ChevronIcon className="fold-arrow h-4 w-4" />
            <span>
              Based on {reports.length} {reportWord}
            </span>
          </summary>

          <ul className="mt-1 flex flex-col gap-3 border-l-4 border-line pl-4 text-[16px] leading-6">
            {reports.map((report) => {
              const safeUrl = getSafeWebUrl(report.url);
              return (
                <li key={report.id}>
                  <span className="font-bold">{report.publisher || "Unknown publisher"}</span>
                  <span aria-hidden="true">, </span>
                  <span className="text-quiet">{formatIsoDate(report.publishedAt)}</span>
                  <br />
                  {safeUrl ? (
                    <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-link">
                      {report.title || safeUrl}
                    </a>
                  ) : (
                    <span className="break-words">{report.title || "Source link unavailable"}</span>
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
