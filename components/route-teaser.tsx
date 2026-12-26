"use client";

import { ArrowIcon } from "@/components/icons";
import { LinkList } from "@/components/link-list";
import { RippleMap } from "@/components/ripple-map";
import { formatSavedRunDate } from "@/lib/client/saved-run";
import type { RippleRun } from "@/lib/ripple/types";

export interface RouteTeaserProps {
  run: RippleRun;
  /** Opens the saved run, at one of its links if the user picked one. */
  onOpen: (linkId?: string) => void;
}

/** The saved run on the start page: the real map, not a picture of it. */
export function RouteTeaser({ run, onOpen }: RouteTeaserProps) {
  const { request, nodes, links, sources } = run;

  return (
    <section aria-labelledby="teaser-heading" className="py-16 lg:py-24">
      <div className="shell">
        <h2 id="teaser-heading" className="title">
          See a route Ripple has already checked
        </h2>
        <p className="mt-3 max-w-[64ch] text-quiet">
          “{request.event}”, traced to a {request.businessType.toLowerCase()} in {request.city} on{" "}
          {formatSavedRunDate(run.startedAt)}. Pick any link to see the quotes for and against it.
        </p>

        <div className="panel mt-8 p-4 lg:p-6">
          <div className="hidden lg:block">
            <RippleMap
              nodes={nodes}
              links={links}
              selectedLinkId={null}
              onSelectLink={onOpen}
              isComplete
              drawInOrder
            />
          </div>
          <div className="lg:hidden">
            <LinkList
              nodes={nodes}
              links={links}
              sources={sources}
              isDone
              isShort
              selectedLinkId={null}
              onSelectLink={onOpen}
              onCloseLink={() => {}}
            />
          </div>
        </div>

        <button type="button" onClick={() => onOpen()} className="btn btn-blue mt-7">
          Explore this route
          <ArrowIcon />
        </button>
      </div>
    </section>
  );
}
