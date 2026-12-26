import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { AiError } from "../ai/gemini";
import { StopRun } from "./find-event";
import { runEngine, type EngineSteps } from "./run-engine";
import { streamEventSchema } from "./schema";
import type { RippleLink, RippleStreamEvent } from "./types";

const { request, nodes, links, sources, summary } = bakerySample;
const waiting: RippleLink[] = links.map((link) => ({
  ...link, status: "checking", score: null, scoreParts: null, evidence: [],
}));
const never = () => new Promise<never>(() => {});
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Steps that answer at once with the bakery sample. */
const fakes = (changes: Partial<EngineSteps> = {}): EngineSteps => ({
  findEvent: async (_event, { onReports } = {}) => {
    onReports?.([sources[0]]);
    return { summary, summarySourceIds: [sources[0].id], reports: [], notices: [], writtenBy: "ai" };
  },
  proposeLinks: async () => ({ nodes, links: waiting, queries: new Map() }) as never,
  gatherEvidence: async (_map, { send } = {}) => {
    for (const source of sources) send?.({ type: "source", source });
    for (const link of links) send?.({ type: "link", link });
    return { links, sources, notices: [], quotes: {} } as never;
  },
  challengeLinks: async () => ({ opposing: new Map(), sources: [], quotes: {} }) as never,
  ...changes,
});

async function run(deps: EngineSteps, options: { signal?: AbortSignal; timeLimitMs?: number } = {}) {
  const events: RippleStreamEvent[] = [];
  await runEngine(request, { deps, emit: (event) => events.push(event), ...options });
  return events;
}

const types = (events: RippleStreamEvent[]) => events.map(({ type }) => type);
const lastLinks = (events: RippleStreamEvent[]) =>
  new Map(events.flatMap((event) => (event.type === "link" ? [[event.link.id, event.link] as const] : [])));
const endings = (events: RippleStreamEvent[]) => events.filter(({ type }) => type === "done" || type === "error");

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe("a full run", () => {
  it("sends valid events in the agreed order", async () => {
    const events = await run(fakes());
    const order = types(events).filter((type, index, all) => type !== all[index - 1]);
    expect(order).toEqual(["start", "source", "summary", "node", "link", "source", "link", "done"]);
    for (const event of events) expect(streamEventSchema.safeParse(event).success).toBe(true);
    expect([...lastLinks(events).values()].some(({ status }) => status === "checking")).toBe(false);
  });

  it("sends a source before anything that names it, and boxes before their links", async () => {
    const known = new Set<string>();
    for (const event of await run(fakes())) {
      if (event.type === "source") known.add(event.source.id);
      if (event.type === "node") known.add(event.node.id);
      const needed = event.type === "summary" ? event.sourceIds
        : event.type === "link" ? [event.link.from, event.link.to, ...event.link.evidence.map(({ sourceId }) => sourceId)] : [];
      expect(needed.filter((id) => !known.has(id))).toEqual([]);
    }
  });

  it("sends each result when it is ready, not at the end", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const events: RippleStreamEvent[] = [];
    const running = runEngine(request, {
      emit: (event) => events.push(event),
      deps: fakes({ gatherEvidence: async (_map, { send } = {}) => {
        send?.({ type: "source", source: sources[0] });
        await gate;
        return {} as never;
      } }),
    });
    await tick();
    expect(types(events).at(-1)).toBe("source");
    release();
    await running;
    expect(types(events).at(-1)).toBe("done");
  });

  it("does not send a broken event, and logs only its type", async () => {
    const broken = { ...sources[0], url: "javascript:alert(1)" };
    const events = await run(fakes({ gatherEvidence: async (_map, { send } = {}) => {
      send?.({ type: "source", source: broken });
      return {} as never;
    } }));
    expect(JSON.stringify(events)).not.toContain("javascript:");
    expect(log.mock.calls.flat().join()).toBe('Ripple did not send a broken "source" event');
  });
});

describe("when something fails", () => {
  it("ends with the reason when no news is found", async () => {
    const events = await run(fakes({ findEvent: async () => { throw new StopRun("We found too little recent news on this."); } }));
    expect(types(events)).toEqual(["start", "error"]);
    expect(events[1]).toEqual({ type: "error", message: "We found too little recent news on this." });
  });

  it.each([
    ["one of our services", new AiError("http_error", 503)],
    ["our own code", new TypeError("secret-detail at line 3")],
    ["something that is not an error", "secret-detail"],
  ])("gives a safe message for a failure in %s", async (_name, failure) => {
    const events = await run(fakes({ proposeLinks: async () => { throw failure; } }));
    expect(endings(events)).toHaveLength(1);
    expect(types(events).at(-1)).toBe("error");
    expect(JSON.stringify(events.at(-1))).not.toMatch(/secret-detail|Gemini|503|TypeError/);
  });
});

describe("opposing evidence", () => {
  const against = { ...sources[0], id: "s-against", url: "https://pib.gov.in/duty", publishedAt: "2026-09-24", originId: "s-against" };
  const supported = links.find(({ status }) => status === "supported")!;
  const quote = { sourceId: against.id, quote: "The duty on crude edible oils has been cut to zero.", stance: "contradicts", directness: "implies" } as const;
  const challenge = { opposing: new Map([[supported.id, [quote]]]), sources: [against], quotes: {} } as never;
  const slow = <T,>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 15));
  const NOTICE = "We couldn't look for opposing evidence on this run.";

  it.each(["before", "after"])("disputes a link when it is found %s the link's own evidence", async (when) => {
    const usual = fakes().gatherEvidence;
    const events = await run(fakes(when === "before"
      ? { challengeLinks: async () => challenge, gatherEvidence: async (map, options) => { await slow(null); return usual(map, options); } }
      : { challengeLinks: () => slow(challenge) }));
    const seen = events.flatMap((event) => (event.type === "link" && event.link.id === supported.id ? [event.link] : []));
    expect(seen.map(({ status }) => status)).toEqual(["checking", "supported", "disputed"]);
    expect(seen[2]).toEqual({ ...supported, status: "disputed", evidence: [...supported.evidence, quote] });
    expect(events.findIndex((event) => event.type === "source" && event.source.id === against.id))
      .toBeLessThan(events.findIndex((event) => event.type === "link" && event.link.status === "disputed" && event.link.id === supported.id));
    expect(types(events)).not.toContain("notice");
    expect(types(events).at(-1)).toBe("done");
  });

  it("keeps every label and says so when the search fails", async () => {
    const events = await run(fakes({ challengeLinks: async () => { throw new AiError("timeout"); } }));
    expect(types(events).slice(-2)).toEqual(["notice", "done"]);
    expect(events.at(-2)).toMatchObject({ notice: { message: NOTICE } });
    expect([...lastLinks(events).values()]).toEqual(links);
  });

  it("says so when the time limit ends the search, and leaves finished links alone", async () => {
    const events = await run(fakes({ challengeLinks: never }), { timeLimitMs: 30 });
    expect(types(events).slice(-2)).toEqual(["notice", "done"]);
    expect(events.filter(({ type }) => type === "notice")).toMatchObject([{ notice: { message: NOTICE } }]);
    expect([...lastLinks(events).values()]).toEqual(links);
  });
});

describe("the time limit", () => {
  it("ends with what it has, marks the rest unproven and says so", async () => {
    let wasStopped = false;
    const events = await run(fakes({ gatherEvidence: async (_map, { send, signal } = {}) => {
      signal?.addEventListener("abort", () => {
        wasStopped = true;
        // A slow step that still tries to send must not be heard.
        setTimeout(() => send?.({ type: "link", link: links[1] }), 1);
      });
      for (const source of sources) send?.({ type: "source", source });
      send?.({ type: "link", link: links[0] });
      return never();
    } }), { timeLimitMs: 30 });
    const atEnd = events.length;
    await tick();
    expect(wasStopped).toBe(true);
    expect(events).toHaveLength(atEnd);
    expect(types(events).slice(-3)).toEqual(["notice", "notice", "done"]);
    expect(events.at(-3)).toMatchObject({ notice: { message: `We ran out of time on ${links.length - 1} links.` } });
    expect(endings(events)).toHaveLength(1);
    const final = [...lastLinks(events).values()];
    expect(final[0]).toEqual(links[0]);
    expect(final.slice(1).every(({ status, score }) => status === "unproven" && score === null)).toBe(true);
  });

  it("ends with an error when there is no map yet", async () => {
    const events = await run(fakes({ proposeLinks: never }), { timeLimitMs: 20 });
    expect(types(events).at(-1)).toBe("error");
    expect(endings(events)).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ message: expect.stringContaining("took too long") });
  });
});

describe("when the user leaves", () => {
  it("stops the work and sends nothing more, not even an ending", async () => {
    const user = new AbortController();
    const gatherEvidence = vi.fn();
    let stepSignal: AbortSignal | undefined;
    const events: RippleStreamEvent[] = [];
    const running = runEngine(request, {
      signal: user.signal,
      emit: (event) => events.push(event),
      deps: fakes({ gatherEvidence, proposeLinks: (_request, _summary, { signal } = {}) => { stepSignal = signal; return never(); } }),
    });
    await tick();
    const before = events.length;
    user.abort();
    await running;
    expect(stepSignal?.aborted).toBe(true);
    expect(events).toHaveLength(before);
    expect(endings(events)).toEqual([]);
    expect(gatherEvidence).not.toHaveBeenCalled();
  });

  it("starts nothing if they left before the run began", async () => {
    const findEvent = vi.fn();
    expect(await run(fakes({ findEvent }), { signal: AbortSignal.abort() })).toEqual([]);
    expect(findEvent).not.toHaveBeenCalled();
  });
});
