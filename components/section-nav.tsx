"use client";

import { useEffect, useState } from "react";

export interface PageSection {
  id: string;
  label: string;
}

/** Stays in view on a long page, and marks the part you are reading. */
export function SectionNav({ sections }: { sections: PageSection[] }) {
  const [current, setCurrent] = useState<string | null>(null);
  const ids = sections.map(({ id }) => id).join(" ");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) visible.add(target.id);
          else visible.delete(target.id);
        }
        setCurrent(ids.split(" ").find((id) => visible.has(id)) ?? null);
      },
      // A band just below the two bars at the top.
      { rootMargin: "-130px 0px -60% 0px" },
    );
    for (const id of ids.split(" ")) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [ids]);

  return (
    <nav
      aria-label="On this page"
      className="sticky top-16 z-30 border-b border-line bg-card/95 backdrop-blur-sm"
    >
      <ul className="shell flex overflow-x-auto [scrollbar-width:none] sm:gap-1">
        {sections.map(({ id, label }) => (
          <li key={id} className="shrink-0">
            <a
              href={`#${id}`}
              aria-current={current === id ? "true" : undefined}
              className={[
                "inline-flex min-h-[52px] items-center border-b-4 px-2.5 pt-1.5 text-[16px] font-bold transition-colors sm:px-4",
                current === id ? "border-signal-deep text-accent" : "border-transparent text-quiet hover:text-accent",
              ].join(" ")}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
