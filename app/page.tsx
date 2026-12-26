"use client";

import { useState } from "react";
import { EventForm } from "@/components/event-form";
import type { RippleRequest } from "@/lib/ripple/types";

export default function Home() {
  const [submittedRequest, setSubmittedRequest] =
    useState<RippleRequest | null>(null);

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-4 py-4 sm:px-6">
          <span className="text-[18px] font-semibold tracking-tight text-ink">
            Ripple
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        <EventForm onSubmit={setSubmittedRequest} />

        {submittedRequest ? (
          <section
            role="status"
            aria-live="polite"
            className="mx-auto w-full max-w-2xl rounded-lg border border-line bg-card p-6"
          >
            <h2 className="text-[18px] font-semibold leading-7 text-ink">
              Ready for your run
            </h2>
            <p className="mt-2 text-[16px] leading-6 text-quiet">
              Form accepted for{" "}
              <span className="font-medium text-ink">
                {submittedRequest.businessType}
              </span>{" "}
              in{" "}
              <span className="font-medium text-ink">
                {submittedRequest.city}
              </span>
              . Live streaming connects in a later phase.
            </p>
            <dl className="mt-4 flex flex-col gap-2 text-[14px] leading-5">
              <div>
                <dt className="font-semibold text-quiet">Event</dt>
                <dd className="text-ink">{submittedRequest.event}</dd>
              </div>
              <div>
                <dt className="font-semibold text-quiet">Purchases</dt>
                <dd className="text-ink">
                  {submittedRequest.purchases.length > 0
                    ? submittedRequest.purchases.join(", ")
                    : "None added"}
                </dd>
              </div>
            </dl>
          </section>
        ) : null}
      </main>

      <footer className="border-t border-line bg-card">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-4 sm:px-6">
          <p className="text-[14px] leading-5 text-quiet">
            Based on public sources. Not financial advice.
          </p>
        </div>
      </footer>
    </div>
  );
}
