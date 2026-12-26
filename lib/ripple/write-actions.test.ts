import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, generate } from "../ai/gemini";
import type { RippleLink, Source } from "./types";
import { usableLinks, writeActions } from "./write-actions";

vi.mock("../ai/gemini", async (original) => ({
  ...(await original<typeof import("../ai/gemini")>()), generate: vi.fn(),
}));
const aiMock = vi.mocked(generate);

const link = (from: string, to: string, status: RippleLink["status"] = "supported"): RippleLink => ({
  id: `l-${from}-${to}`, from, to, claim: `${from} may raise ${to} costs for edible oils and packaging.`, status, score: 70, scoreParts: null,
  evidence: [{ sourceId: "s-1", quote: "The duty was cut from 10% to 5% in September.", stance: "contradicts", directness: "states" }],
});
const sources: Source[] = [{ id: "s-1", url: "https://pib.gov.in/1", title: "Duty", publisher: "Press Information Bureau", publishedAt: "2026-09-24", tier: "official", originId: "s-1" }];
const request = { event: "Hormuz disruption", businessType: "Bakery", city: "Pune", purchases: ["Edible oil", "Flour", "Butter", "Packaging"] };
const links = [link("event", "freight"), link("freight", "oil", "disputed"), link("oil", "bill", "limited")];
const ASK = "Ask your oil supplier whether the September duty cut is in your price.";
const COMPARE = "Compare quotes from two local packaging suppliers before your next order.";
const PLAN = "Plan which cakes use the least oil, in case you need to change the menu.";
const action = (text: string, ...linkIds: string[]) => ({ text, linkIds: linkIds.length ? linkIds : ["link1"] });
const replies = (...lists: ReturnType<typeof action>[][]) => {
  for (const actions of lists) aiMock.mockResolvedValueOnce({ actions } as never);
};
const run = (options = {}) => writeActions(request, links, sources, options);
/** What is left of one odd action when the model also gives two good ones. */
const keeps = async (odd: { text: string; linkIds: string[] }) => {
  replies([odd, action(ASK), action(PLAN)]);
  return (await run()).some(({ text }) => text === odd.text);
};

beforeEach(() => aiMock.mockReset());

describe("which links an action may use", () => {
  const ids = (list: RippleLink[]) => usableLinks(list, "event").map(({ id }) => id);

  it("leaves out links after a broken chain", () => {
    const chain = [link("event", "a", "unproven"), link("a", "b")];
    expect(ids(chain)).toEqual([]);
    expect(ids([...chain, link("event", "c"), link("c", "a")])).toEqual(["l-a-b", "l-event-c", "l-c-a"]);
  });

  it("allows limited and disputed links, but not ones still being checked", () => {
    expect(ids([link("event", "a", "limited"), link("a", "b", "disputed"), link("b", "c", "checking"), link("c", "d")])).toEqual(["l-event-a", "l-a-b"]);
  });

  it("copes with no links, no event and a circle", () => {
    expect(ids([])).toEqual([]);
    expect(usableLinks([link("event", "a")], "")).toEqual([]);
    expect(ids([link("event", "a"), link("a", "b"), link("b", "a")])).toHaveLength(3);
  });
});

describe("writing actions", () => {
  it("gives each action an id and the real ids of its links", async () => {
    replies([action(ASK, "link2", "link3", "link2"), action(COMPARE)]);
    expect(await run()).toEqual([
      { id: "a-1", text: ASK, linkIds: ["l-freight-oil", "l-oil-bill"] },
      { id: "a-2", text: COMPARE, linkIds: ["l-event-freight"] },
    ]);
    expect(aiMock).toHaveBeenCalledTimes(1);
    const { input, system } = aiMock.mock.calls[0][0];
    expect(input).toMatchObject({ business: "Bakery", links: [{ id: "link1", label: "supported", quotes: [{ publisher: "Press Information Bureau", stance: "contradicts" }] }, {}, {}] });
    expect(system).not.toContain("duty was cut");
  });

  it("keeps three at most, and asks nothing when no link is usable", async () => {
    replies([action(ASK), action(COMPARE), action(PLAN), action("Check how much packaging you have left for this month.")]);
    expect(await run()).toHaveLength(3);
    expect(await writeActions(request, [], sources)).toEqual([]);
    expect(aiMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an unknown link", action(COMPARE, "link9")],
    ["one known and one unknown link", action(COMPARE, "link1", "l-other")],
    ["no link", { text: COMPARE, linkIds: [] }],
    ["a promise", action("Plan ahead, because oil prices will rise next month.")],
    ["a promise with a word between", action("Plan ahead, because oil prices will probably increase soon.")],
    ["a guarantee", action("Ask your supplier, which is guaranteed to lower your bill.")],
    ["shares", action("Buy shares in an edible oil company this week.")],
    ["investing", action("Check whether investing in oil makes sense for you.")],
    ["spending on a disputed link", action("Buy three months of oil from your supplier today.", "link2")],
    ["spending later in the sentence", action("Check your packaging and plan to buy a little extra now.", "link3")],
    ["a number that no source gives", action("Ask your oil supplier for a discount of 12% this week.")],
    ["our own link number", action("Ask 3 suppliers for a price for edible oil this week.")],
    ["a product that its link is not about", action("Ask whether the duty cut applies to your butter and flour.", "link2")],
    ["our own labels", action("Ask your supplier about the disputed cost of packaging.")],
    ["a web address", action("Check today's oil price at www.oil-deals.example this week.")],
    ["161 characters", action(`Ask ${"a".repeat(157)}`)],
    ["almost no text", action("Ask.")],
  ])("drops an action with %s", async (_name, odd) => expect(await keeps(odd)).toBe(false));

  it.each([
    ["a number from a quote", action("Ask your supplier whether the duty cut to 5% is in your price.", "link2")],
    ["spending on a supported link", action("Order a small test batch from a second oil supplier.")],
    ["stock in the sense of supplies", action("Check your stock of packaging and share the list with your staff.")],
    ["a check before spending", action("Ask your supplier to hold today's price before you buy more packaging.", "link3")],
    ["160 characters", action(`Ask ${"a".repeat(156)}`)],
  ])("keeps an action with %s", async (_name, good) => expect(await keeps(good)).toBe(true));

  it.each([
    ["the same text in capitals", ASK, ASK.toUpperCase()],
    ["the same advice in other words", "Check with your wholesale supplier in Pune if edible oil prices have increased before buying more.",
      "Check wholesale markets in Pune regarding the edible oil price rise before spending money on new stock."],
  ])("drops %s", async (_name, one, again) => {
    replies([action(one), action(again), action(PLAN)]);
    expect((await run()).map(({ text }) => text)).toEqual([one, PLAN]);
  });
});

describe("asking once more", () => {
  it("adds to the good ones it has", async () => {
    replies([action(ASK), action("Buy shares in oil companies now.")], [action(ASK), action(PLAN)]);
    expect((await run()).map(({ id, text }) => [id, text])).toEqual([["a-1", ASK], ["a-2", PLAN]]);
    expect(aiMock.mock.calls.map(([{ input }]) => (input as { alreadyWritten: string[] }).alreadyWritten)).toEqual([[], [ASK]]);
    expect(aiMock).toHaveBeenCalledTimes(2);
  });

  it("shows one good action, or none, but never asks a third time", async () => {
    replies([action(ASK)], []);
    expect(await run()).toHaveLength(1);
    replies([], []);
    expect(await run()).toEqual([]);
    expect(aiMock).toHaveBeenCalledTimes(4);
  });

  it("keeps the one it has when the second call fails", async () => {
    replies([action(ASK)]);
    aiMock.mockRejectedValueOnce(new AiError("timeout"));
    expect(await run()).toHaveLength(1);
    aiMock.mockRejectedValueOnce(new AiError("timeout"));
    await expect(run()).rejects.toThrow(AiError);
  });
});
