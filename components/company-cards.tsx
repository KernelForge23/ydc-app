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
    <section
      aria-labelledby="companies-heading"
      className="flex flex-col gap-4 rounded-lg border border-line bg-card p-6"
    >
      <h2
        id="companies-heading"
        className="text-[18px] font-semibold leading-7 text-ink"
      >
        Listed companies facing similar costs
      </h2>

      {visible.length === 0 ? (
        <div className="flex min-h-[120px] items-center rounded-lg border border-line bg-page p-4">
          <p className="text-[16px] leading-6 text-quiet">
            Looking for listed companies…
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-3">
          {visible.map((company) => {
            const companySources = company.sourceIds
              .map((id) => sourceById.get(id))
              .filter((src): src is Source => Boolean(src));

            return (
              <article
                key={company.id}
                className="flex min-w-0 flex-col justify-between gap-4 rounded-lg border border-line bg-page p-4"
              >
                <div className="flex min-w-0 flex-col gap-2">
                  <h3 className="break-words text-[16px] font-semibold leading-6 text-ink">
                    {company.name}
                  </h3>
                  <p className="break-words text-[14px] leading-5 text-ink">
                    {company.exposure}
                  </p>
                </div>

                {companySources.length > 0 ? (
                  <ul className="flex flex-col gap-2 border-t border-line pt-2 text-[14px] leading-5">
                    {companySources.map((src) => {
                      const safeUrl = getSafeWebUrl(src.url);
                      return (
                        <li key={src.id} className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-quiet">
                            <span className="font-medium text-ink">
                              {src.publisher || "Unknown publisher"}
                            </span>{" "}
                            · {formatIsoDate(src.publishedAt)}
                          </span>
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="break-words text-accent underline underline-offset-2 hover:opacity-85"
                            >
                              {src.title || safeUrl}
                            </a>
                          ) : (
                            <span className="break-words text-ink">
                              {src.title || "Source link unavailable"}
                            </span>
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

      <p className="border-t border-line pt-4 text-[14px] leading-5 text-quiet">
        For information only. Not investment advice.
      </p>
    </section>
  );
}
