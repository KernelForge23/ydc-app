import type { RunPhase } from "@/lib/client/use-ripple-run";
import type { RippleRun } from "@/lib/ripple/types";

const STEPS = ["Reports", "Route", "Evidence", "Other side", "What to do"] as const;

/** How many steps are behind us, read from what has arrived so far. */
export function countFinishedSteps(phase: RunPhase, run: RippleRun | null): number {
  if (phase === "done") return STEPS.length;
  if (!run?.summary) return 0;
  if (run.links.length === 0) return 1;
  if (run.links.some((link) => link.status === "checking")) return 2;
  return run.actions.length > 0 ? 4 : 3;
}

/** The run itself as a small line of stops. The words beside it say the same. */
export function RunProgress({ phase, run }: { phase: RunPhase; run: RippleRun | null }) {
  const finished = countFinishedSteps(phase, run);
  return (
    <ol aria-hidden="true" className="flex">
      {STEPS.map((step, index) => {
        const isDone = index < finished;
        const isCurrent = index === finished && phase === "running";
        return (
          <li key={step} className="relative flex flex-1 flex-col items-center gap-2 text-center">
            {index > 0 ? (
              <span className="absolute right-1/2 top-[9px] h-1.5 w-full bg-line">
                <span
                  className={`block h-full origin-left bg-accent transition-transform duration-500 ${index <= finished ? "" : "scale-x-0"}`}
                />
              </span>
            ) : null}
            <span
              className={[
                "relative h-6 w-6 rounded-full border-[5px] transition-colors",
                isDone
                  ? "border-accent bg-accent"
                  : isCurrent
                    ? "pulse-ring border-ink bg-signal"
                    : "border-line bg-card",
              ].join(" ")}
            />
            <span
              className={`hidden text-[16px] leading-5 sm:block ${isDone || isCurrent ? "font-bold" : "text-quiet"}`}
            >
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
