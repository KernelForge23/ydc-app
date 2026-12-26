import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bakerySample } from "@/data/bakery-sample";
import { AiError } from "../ai/gemini";
import { YouError } from "../you/http";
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
    return { links, sources, failedLinks: 0, isOutOfCredit: false, quotes: {} } as never;
  },
  challengeLinks: async () => ({ opposing: new Map(), sources: [], quotes: {} }) as never,
  writeActions: async () => bakerySample.actions,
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
const notices = (events: RippleStreamEvent[]) =>
  events.flatMap((event) => (event.type === "notice" ? [event.notice.message] : []));
const endings = (events: RippleStreamEvent[]) => events.filter(({ type }) => type === "done" || type === "error");

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => { log = vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe("a full run", () => {
  it("sends valid events in the agreed order", async () => {
    const events = await run(fakes());
    const order = types(events).filter((type, index, all) => type !== all[index - 1]);
    expect(order).toEqual(["start", "source", "summary", "node", "link", "source", "link", "action", "done"]);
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
    expect(notices(events)).toEqual([NOTICE]);
    expect(types(events).slice(-2)).toEqual(["notice", "done"]);
    expect([...lastLinks(events).values()]).toEqual(links);
  });

  it("says so when the time limit ends the search, and leaves finished links alone", async () => {
    const events = await run(fakes({ challengeLinks: never }), { timeLimitMs: 30 });
    expect(notices(events)).toEqual([NOTICE, "We couldn't suggest actions on this run."]);
    expect([...lastLinks(events).values()]).toEqual(links);
  });
});

describe("actions and missing parts", () => {
  const unproven = waiting.map((link) => ({ ...link, status: "unproven" as const }));
  /** The evidence step when it could not check these many links. */
  const gathers = (result: RippleLink[], failedLinks: number, isOutOfCredit = false): EngineSteps["gatherEvidence"] =>
    async (_map, { send } = {}) => {
      for (const source of sources) send?.({ type: "source", source });
      for (const link of result) send?.({ type: "link", link });
      return { links: result, sources, failedLinks, isOutOfCredit, quotes: {} } as never;
    };
  const noCredit = new YouError("research", "payment_required", 402);
  const OPPOSING = "We couldn't look for opposing evidence on this run.";
  const NO_CREDIT = "Our search credit has run out, so parts of this map could not be checked.";
  const NOT_ENOUGH = "There isn't enough evidence to suggest actions.";

  it("gives the actions only links they may use", async () => {
    const writeActions = vi.fn<EngineSteps["writeActions"]>(async () => bakerySample.actions);
    const events = await run(fakes({ writeActions }));
    const given = writeActions.mock.calls[0][1];
    expect(given.length).toBeGreaterThan(0);
    expect(given.some(({ status }) => status === "unproven" || status === "checking")).toBe(false);
    expect(types(events).slice(-3)).toEqual(["action", "action", "done"]);
    expect(notices(events)).toEqual([]);
  });

  it("keeps the map when writing actions fails, or gives none", async () => {
    for (const writeActions of [async () => { throw new AiError("timeout"); }, async () => []]) {
      const events = await run(fakes({ writeActions }));
      expect(notices(events)).toEqual(["We couldn't suggest actions on this run."]);
      expect([...lastLinks(events).values()]).toEqual(links);
      expect(types(events).at(-1)).toBe("done");
    }
  });

  it("asks for no actions when nothing is proven", async () => {
    const writeActions = vi.fn();
    const events = await run(fakes({ gatherEvidence: gathers(unproven, 0), writeActions }));
    expect(writeActions).not.toHaveBeenCalled();
    expect(notices(events)).toEqual([NOT_ENOUGH]);
  });

  it("says how many links could not be checked", async () => {
    expect(notices(await run(fakes({ gatherEvidence: gathers(links, 1) })))).toEqual(["We couldn't check 1 link on this run."]);
    expect(notices(await run(fakes({ gatherEvidence: gathers(unproven, unproven.length) }))))
      .toEqual([`We couldn't check ${unproven.length} links on this run.`, NOT_ENOUGH]);
  });

  it("survives several failures at once, with one last event", async () => {
    const failing = async () => { throw new AiError("http_error", 503); };
    const events = await run(fakes({ gatherEvidence: gathers(links, 2), challengeLinks: failing, writeActions: failing }));
    expect(notices(events)).toEqual(["We couldn't check 2 links on this run.", OPPOSING, "We couldn't suggest actions on this run."]);
    expect(endings(events)).toEqual([{ type: "done" }]);
  });

  it("gives one notice for the credit, not one for each call it stopped", async () => {
    const challengeLinks = async () => { throw noCredit; };
    expect(notices(await run(fakes({ gatherEvidence: gathers(unproven, 7, true), challengeLinks })))).toEqual([NO_CREDIT, NOT_ENOUGH]);
    expect(notices(await run(fakes({ challengeLinks })))).toEqual([NO_CREDIT]);
  });

  it("explains it when the credit is gone before there is a map", async () => {
    const events = await run(fakes({ findEvent: async () => { throw noCredit; } }));
    expect(types(events)).toEqual(["start", "error"]);
    expect(events[1]).toMatchObject({ message: expect.stringContaining("credit has run out") });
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
    expect(notices(events)).toHaveLength(3);
    expect(notices(events)[0]).toMatch("We ran out of time on");
    expect(events.find(({ type }) => type === "notice")).toMatchObject({ notice: { message: `We ran out of time on ${links.length - 1} links.` } });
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
