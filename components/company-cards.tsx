"use client";

import { useMemo } from "react";
import { formatIsoDate, getSafeWebUrl } from "@/components/evidence-panel";
import type { CompanyCard, Source } from "@/lib/ripple/types";

export interface CompanyCardsProps {
  companies: readonly CompanyCard[];
  sources: readonly Source[];
  /** True while the run is still streaming so we hold space calmly before cards arrive. */
  isRunning: boolean;
}

const MAX_COMPANIES = 3;

export function CompanyCards({
  companies,
  sources,
  isRunning,
}: CompanyCardsProps) {
  const sourceById = useMemo(() => {
    const map = new Map<string, Source>();
    for (const source of sources) {
      map.set(source.id, source);
    }
    return map;
  }, [sources]);

  const visible = companies.slice(0, MAX_COMPANIES);

  // Hide completely once finished with no companies (notices explain why).
  if (visible.length === 0 && !isRunning) {
    return null;
  }

  return (
    <section aria-labelledby="companies-heading">
      <h2 id="companies-heading" className="title">
        Listed companies facing similar costs
      </h2>

      {visible.length === 0 ? (
        <p className="panel mt-6 flex min-h-[140px] items-center gap-4 p-6 text-quiet">
          <span aria-hidden="true" className="pulse-ring h-3.5 w-3.5 rounded-full bg-signal" />
          Looking for listed companies…
        </p>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          {visible.map((company) => {
            const companySources = company.sourceIds
              .map((id) => sourceById.get(id))
              .filter((src): src is Source => Boolean(src));

            return (
              <article key={company.id} className="panel station-arrive flex min-w-0 flex-col gap-4 p-6">
                <h3 className="break-words text-[20px] font-extrabold leading-7 tracking-tight">
                  {company.name}
                </h3>
                <blockquote className="break-words leading-7">
                  <mark className="quote-mark">“{company.exposure}”</mark>
                </blockquote>

                {companySources.length > 0 ? (
                  <ul className="mt-auto flex flex-col gap-2 border-t border-line pt-4 text-[16px] leading-6">
                    {companySources.map((src) => {
                      const safeUrl = getSafeWebUrl(src.url);
                      return (
                        <li key={src.id} className="min-w-0">
                          <span className="block text-quiet">
                            <span className="font-bold text-ink">
                              {src.publisher || "Unknown publisher"}
                            </span>
                            {`, ${formatIsoDate(src.publishedAt)}`}
                          </span>
                          {safeUrl ? (
                            <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-link">
                              {src.title || safeUrl}
                            </a>
                          ) : (
                            <span className="break-words">{src.title || "Source link unavailable"}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <p className="mt-4 text-[16px] leading-6 text-quiet">
        For information only. Not investment advice.
      </p>
    </section>
  );
}
