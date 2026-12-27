"use client";

import { Logo } from "@/components/icons";

export interface SiteHeaderProps {
  /** On the start page the header leads to its sections. On a route it leads back. */
  isStart: boolean;
  isSaved: boolean;
  onOpenSaved?: () => void;
  onNewEvent: () => void;
}

const LINK =
  "inline-flex min-h-[44px] cursor-pointer items-center rounded-lg px-2 text-[16px] font-semibold text-card/90 underline-offset-[6px] hover:text-card hover:underline sm:px-3";

export function SiteHeader({ isStart, isSaved, onOpenSaved, onNewEvent }: SiteHeaderProps) {
  return (
    <header className="on-blue sticky top-0 z-40 bg-accent text-card">
      <div className="shell flex h-16 items-center justify-between gap-3">
        <button
          type="button"
          onClick={onNewEvent}
          aria-label="Ripple, start page"
          className="-ml-1 inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg px-1 text-[24px] font-extrabold tracking-tight"
        >
          <Logo />
          <span aria-hidden="true" className="pt-1">
            Ripple
          </span>
        </button>

        {isStart ? (
          <nav aria-label="Main" className="flex items-center sm:gap-2">
            <a href="#how-it-works" className={LINK}>
              How it works
            </a>
            {onOpenSaved ? (
              <button type="button" onClick={onOpenSaved} className={LINK}>
                Example
              </button>
            ) : null}
            <a href="#plan" className="btn btn-go ml-2 hidden min-h-[44px] py-2 md:inline-flex">
              Plan a route
            </a>
          </nav>
        ) : (
          <button
            type="button"
            onClick={onNewEvent}
            className="btn btn-go min-h-[44px] px-3 py-2 text-[15px] sm:px-5 sm:text-[16px]"
          >
            {isSaved ? "Try your own event" : "New event"}
          </button>
        )}
      </div>
    </header>
  );
}
