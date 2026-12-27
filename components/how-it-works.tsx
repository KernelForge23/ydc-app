import { LINK_STATUS_STYLES, StatusLabel } from "@/components/status-label";

const STOPS = [
  {
    title: "Find the news",
    text: "Ripple reads recent reports on your event. If nobody reported it, Ripple says so and stops.",
    apis: ["Search", "Extract"],
  },
  {
    title: "Test every link",
    text: "Gemini suggests how the event could reach you. Each link then needs a quote, found word for word on its page. A second search looks for facts against it.",
    apis: ["Search", "Extract", "Research"],
  },
  {
    title: "Decide what to do",
    text: "You get small steps for this week, listed companies with similar costs, and answers to your own questions.",
    apis: ["Finance Research", "Answer"],
  },
] as const;

const READ_AS = ["supported", "limited", "disputed", "unproven"] as const;

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-heading"
      className="scroll-mt-16 border-t border-line bg-card py-16 lg:py-24"
    >
      <div className="shell">
        <h2 id="how-heading" className="title">
          Three stops from headline to action
        </h2>

        <ol className="relative mt-10 grid gap-10 lg:mt-14 lg:grid-cols-3 lg:gap-10">
          {/* The line that joins the stops: down on phones, across on wide screens. */}
          <span
            aria-hidden="true"
            className="absolute bottom-24 left-[17px] top-4 w-[9px] rounded-full bg-accent lg:bottom-auto lg:left-0 lg:right-[calc(33.333%-60px)] lg:top-[15px] lg:h-[9px] lg:w-auto"
          />
          {STOPS.map((stop, index) => (
            <li key={stop.title} className="relative pl-16 lg:pl-0 lg:pt-16">
              <span
                aria-hidden="true"
                className="absolute left-0 top-0 grid h-11 w-11 place-items-center rounded-full border-[5px] border-accent bg-card pt-0.5 text-[18px] font-extrabold text-accent lg:-top-0.5"
              >
                {index + 1}
              </span>
              <h3 className="text-[22px] font-extrabold leading-7 tracking-tight">{stop.title}</h3>
              <p className="mt-2 max-w-[46ch] text-quiet">{stop.text}</p>
              <p className="mt-4 flex flex-wrap items-center gap-2 text-[15px] leading-5">
                <span className="text-quiet">You.com:</span>
                {stop.apis.map((api) => (
                  <span key={api} className="rounded-md bg-sky px-2.5 pb-1 pt-1.5 font-bold text-accent">
                    {api}
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ol>

        <div className="mt-16 rounded-2xl bg-page p-6 sm:p-8">
          <h3 className="text-[22px] font-extrabold leading-7 tracking-tight">How to read a route</h3>
          <ul className="mt-5 grid gap-x-10 gap-y-5 sm:grid-cols-2">
            {READ_AS.map((status) => (
              <li key={status} className="flex flex-col gap-0.5">
                <StatusLabel status={status} />
                <span className="text-[16px] leading-6 text-quiet">
                  {LINK_STATUS_STYLES[status].meaning}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
