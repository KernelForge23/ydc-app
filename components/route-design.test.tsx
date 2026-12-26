// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { EXAMPLE_EVENTS } from "@/lib/client/example-events";
import { getSavedBakeryRun } from "@/lib/client/saved-run";
import { rippleRequestSchema } from "@/lib/ripple/schema";
import type { RippleRun } from "@/lib/ripple/types";
import { EventForm } from "./event-form";
import { LinkBoard } from "./link-board";
import { RippleApp } from "./ripple-app";
import { RippleMap } from "./ripple-map";
import { countFinishedSteps } from "./run-progress";
import { SectionNav } from "./section-nav";

const saved = getSavedBakeryRun()!;
const { nodes, links } = bakerySample;

/** Stands in for the browser's own watcher, and lets a test bring elements into view. */
function watchViews() {
  const watched: { callback: IntersectionObserverCallback; targets: Element[] }[] = [];
  vi.stubGlobal("IntersectionObserver", class {
    entry = { callback: (() => {}) as IntersectionObserverCallback, targets: [] as Element[] };
    constructor(callback: IntersectionObserverCallback) { this.entry.callback = callback; watched.push(this.entry); }
    observe(target: Element) { this.entry.targets.push(target); }
    disconnect() { this.entry.targets = []; }
  });
  return (isIntersecting: (target: Element) => boolean) => act(() => watched.forEach(({ callback, targets }) => {
    if (targets.length > 0) callback(targets.map((target) => ({ target, isIntersecting: isIntersecting(target) })) as never, {} as never);
  }));
}
afterEach(() => vi.unstubAllGlobals());

describe("the map", () => {
  const show = (props = {}) => render(<RippleMap nodes={nodes} links={links} selectedLinkId={null} onSelectLink={vi.fn()} {...props} />);

  it("runs a train only when the run is complete, and only on links with evidence", () => {
    expect(show().container.querySelectorAll(".train")).toHaveLength(0);
    expect(show({ isComplete: true }).container.querySelectorAll(".train")).toHaveLength(1);
    const unproven = links.map((link) => ({ ...link, status: "unproven" as const, score: null }));
    expect(show({ isComplete: true, links: unproven }).container.querySelectorAll(".train")).toHaveLength(0);
  });

  it("holds its animations until it comes into view", () => {
    const bringIntoView = watchViews();
    const { container } = show();
    expect(container.querySelector(".is-waiting")).not.toBeNull();
    bringIntoView(() => false);
    expect(container.querySelector(".is-waiting")).not.toBeNull();
    bringIntoView(() => true);
    expect(container.querySelector(".is-waiting")).toBeNull();
  });

  it("draws a line again when its label changes, and shows a search while checking", () => {
    const checking = links.map((link) => ({ ...link, status: "checking" as const, score: null }));
    const { container, rerender } = show({ links: checking });
    expect(container.querySelectorAll(".route-searching")).toHaveLength(4);
    expect(container.querySelectorAll(".route-reveal")).toHaveLength(0);
    rerender(<RippleMap nodes={nodes} links={links} selectedLinkId={null} onSelectLink={vi.fn()} />);
    expect(container.querySelectorAll(".route-searching")).toHaveLength(0);
    expect(container.querySelectorAll(".route-reveal")).toHaveLength(4);
  });
});

describe("the board", () => {
  it("lists every link with its label and score, and opens one", () => {
    const onSelect = vi.fn();
    render(<LinkBoard nodes={nodes} links={links} selectedLinkId="l-freight-oil" onSelectLink={onSelect} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Hormuz shipping disrupted to Freight and fuel costs. Supported, 75.",
      "Freight and fuel costs to Imported edible oil cost. Disputed, 83.",
      "Imported edible oil cost to Your oil and fat cost. Limited evidence, 45.",
      "Freight and fuel costs to Your packaging cost. Unproven.",
    ]);
    expect(buttons.map((button) => button.getAttribute("aria-pressed"))).toEqual(["false", "true", "false", "false"]);
    fireEvent.click(buttons[3]);
    expect(onSelect).toHaveBeenCalledWith("l-freight-packaging");
  });

  it("shows nothing before there are links", () => {
    expect(render(<LinkBoard nodes={nodes} links={[]} selectedLinkId={null} onSelectLink={vi.fn()} />).container.firstChild).toBeNull();
  });
});

describe("the start page", () => {
  it("fills in each example without sending it, and every example is a valid request", () => {
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} />);
    for (const { name, request } of EXAMPLE_EVENTS) {
      expect(rippleRequestSchema.safeParse(request).success).toBe(true);
      fireEvent.click(screen.getByRole("button", { name }));
      expect((screen.getByLabelText("News event") as HTMLInputElement).value).toBe(request.event);
      expect((screen.getByLabelText("City") as HTMLInputElement).value).toBe(request.city);
      expect(within(screen.getByRole("list", { name: "Added purchases" })).getAllByRole("listitem")).toHaveLength(request.purchases.length);
    }
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("opens the saved run at the link picked on its own map", () => {
    render(<RippleApp savedRun={saved} />);
    const disputed = saved.links.findLast((link) => link.status === "disputed")!;
    fireEvent.click(document.querySelector(`[data-link-id="${disputed.id}"]`)!);
    expect(screen.getByText(/^Saved example from/)).toBeTruthy();
    expect(screen.getAllByText(`${disputed.score} counts only the supporting evidence. A recent source disagrees.`).length).toBeGreaterThan(0);
  });

  it("explains itself, and names all five You.com APIs", () => {
    render(<RippleApp />);
    const section = within(screen.getByRole("region", { name: "Three stops from headline to action" }));
    for (const api of ["Search", "Extract", "Research", "Finance Research", "Answer"]) expect(section.getAllByText(api).length).toBeGreaterThan(0);
    expect(screen.queryByText("See a route Ripple has already checked")).toBeNull();
  });
});

describe("the results page", () => {
  it("moves the focus to the route's heading, and has a menu for every section", () => {
    render(<RippleApp savedRun={saved} />);
    fireEvent.click(screen.getByRole("button", { name: "Example" }));
    expect(document.activeElement?.tagName).toBe("H1");
    expect(document.activeElement?.textContent).toContain(saved.request.event);
    const menu = within(screen.getByRole("navigation", { name: "On this page" }));
    const targets = menu.getAllByRole("link").map((link) => link.getAttribute("href")!);
    expect(targets).toEqual(["#map", "#actions", "#companies", "#what-if"]);
    for (const target of targets) expect(document.querySelector(target)).not.toBeNull();
  });

  it("marks the section that is in view", () => {
    const bringIntoView = watchViews();
    render(<><SectionNav sections={[{ id: "one", label: "One" }, { id: "two", label: "Two" }]} /><p id="one" /><p id="two" /></>);
    bringIntoView((target) => target.id === "two");
    expect(screen.getByRole("link", { name: "Two" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("link", { name: "One" }).getAttribute("aria-current")).toBeNull();
  });
});

describe("countFinishedSteps", () => {
  const run = (changes: Partial<RippleRun>) => ({ ...bakerySample, ...changes });
  const checking = links.map((link) => ({ ...link, status: "checking" as const }));
  it.each([
    ["nothing yet", null, 0],
    ["a start without a summary", run({ summary: "", nodes: [], links: [], actions: [] }), 0],
    ["the reports", run({ nodes: [], links: [], actions: [] }), 1],
    ["links that are still checked", run({ links: checking, actions: [] }), 2],
    ["every label", run({ actions: [] }), 3],
    ["the actions", run({}), 4],
  ])("counts what has arrived: %s", (_name, value, count) => {
    expect(countFinishedSteps("running", value)).toBe(count);
    expect(countFinishedSteps("done", value)).toBe(5);
  });
});

describe("a run that ends early", () => {
  const reply = (events: object[]) => () => new Response(events.map((event) => JSON.stringify(event)).join("\n"), { status: 200 });
  const start = { type: "start", id: "r", startedAt: bakerySample.startedAt, request: bakerySample.request };
  const fail = { type: "error", message: "A service is not answering." };
  const send = () => {
    fireEvent.click(screen.getByRole("button", { name: "Use the bakery example" }));
    fireEvent.click(screen.getByRole("button", { name: "Show the route" }));
  };

  it("never leaves a link on Checking", async () => {
    const waiting = links.map((link, i) => (i === 0 ? link : { ...link, status: "checking", score: null, scoreParts: null, evidence: [] }));
    const events = [start, ...nodes.map((node) => ({ type: "node", node })), ...waiting.map((link) => ({ type: "link", link })), fail];
    render(<RippleApp runOptions={{ fetcher: reply(events) }} />);
    send();
    expect((await screen.findAllByText("Not checked")).length).toBeGreaterThan(2);
    expect(screen.queryByText("Checking")).toBeNull();
    expect(document.querySelector(".route-searching")).toBeNull();
    fireEvent.click(document.querySelectorAll('[data-status="checking"]')[0]);
    expect(screen.getAllByText("The run ended before this link was checked.").length).toBeGreaterThan(0);
  });

  it("promises no map when it failed before there was one", async () => {
    render(<RippleApp runOptions={{ fetcher: reply([start, fail]) }} />);
    send();
    expect(await screen.findByText("A service is not answering.")).toBeTruthy();
    expect(screen.queryByText("Working out what could be affected…")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "On this page" })).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
