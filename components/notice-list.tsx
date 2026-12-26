"use client";

import type { Notice } from "@/lib/ripple/types";

export interface NoticeListProps {
  notices: readonly Notice[];
}

/**
 * Calm, non-blocking notes about missing pieces.
 * Collapses behind a compact summary when more than 1 notice arrives
 * so even 6+ notices never push the map off the screen.
 */
export function NoticeList({ notices }: NoticeListProps) {
  if (notices.length === 0) {
    return null;
  }

  if (notices.length === 1) {
    return (
      <p
        role="note"
        className="rounded-lg border border-line bg-page px-4 py-2 text-[14px] leading-5 text-quiet"
      >
        {notices[0].message}
      </p>
    );
  }

  return (
    <details
      className="rounded-lg border border-line bg-page px-4 py-1 text-[14px] leading-5 text-quiet"
    >
      <summary className="flex min-h-[44px] cursor-pointer items-center font-medium text-ink min-[900px]:min-h-[32px]">
        {notices.length} notes about this map
      </summary>
      <ul className="mt-2 flex list-disc flex-col gap-1 border-t border-line pt-2 pl-6">
        {notices.map((notice) => (
          <li key={notice.id} className="break-words">
            {notice.message}
          </li>
        ))}
      </ul>
    </details>
  );
}
