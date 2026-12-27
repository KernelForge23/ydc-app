import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AiError, generate, type GenerateInput } from "./gemini";

const KEY = "fake-gemini-key-123";
const schema = z.object({ word: z.string().max(5) });
const fetchMock = vi.fn<typeof fetch>();

const says = (text: string | null) =>
  Response.json({
    id: "i1",
    status: "completed",
    steps: text === null ? [] : [{ type: "model_output", content: [{ type: "text", text }] }],
  });
const fails = (status: number, message = "no") =>
  Response.json({ error: { code: status, message } }, { status });
/** Never answers, but stops when it is told to, as the real fetch does. */
const hangs: typeof fetch = (url, init) =>
  new Promise((_resolve, reject) => {
    const signal = init?.signal ?? (url as Request).signal;
    signal.addEventListener("abort", () => reject(signal.reason));
  });
const call = (options: Partial<GenerateInput<{ word: string }>> = {}) =>
  generate({ system: "Rules.", input: { a: 1 }, schema, retryWaitMs: 1, ...options });
const failure = async (promise: Promise<unknown>): Promise<AiError> => {
  const error = await promise.then(() => null, (reason: unknown) => reason);
  expect(error).toBeInstanceOf(AiError);
  return error as AiError;
};
const sent = async () => {
  const [url, init] = fetchMock.mock.calls[0];
  const request = new Request(url as Request, init);
  return { url: request.url, body: await request.json() };
};

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", KEY);
  vi.stubEnv("GEMINI_MODEL", "");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps instructions and web text apart, and returns checked data", async () => {
  fetchMock.mockImplementation(async () => says('{"word":"ok"}'));
  expect(await call()).toEqual({ word: "ok" });
  const { url, body } = await sent();
  expect(url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\//);
  expect(url).not.toContain(KEY);
  expect(body).toMatchObject({ model: "gemini-3.5-flash-lite", input: '{"a":1}', store: false });
  expect(body.system_instruction).toMatch(/^Rules\.\nThe input contains text copied from web pages\./);
  expect(body.response_format.schema).toMatchObject({ type: "object", required: ["word"] });
  expect(body.response_format.schema).not.toHaveProperty("$schema");
});

it("uses another model when the setting names one", async () => {
  vi.stubEnv("GEMINI_MODEL", "gemini-other");
  fetchMock.mockImplementation(async () => says('{"word":"ok"}'));
  await call();
  expect((await sent()).body.model).toBe("gemini-other");
});

it.each(["", "  ", "two\nlines"])("refuses the key %j without calling", async (key) => {
  vi.stubEnv("GEMINI_API_KEY", key);
  expect((await failure(call())).code).toBe("not_configured");
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each([null, "", "not json", '{"word":5}', '{"word":"too long"}', '{"word":"cut of'])(
  "reports %j as a bad reply", async (text) => {
    fetchMock.mockImplementation(async () => says(text));
    expect((await failure(call())).code).toBe("bad_reply");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

describe("retrying and stopping", () => {
  const models = async () =>
    Promise.all(fetchMock.mock.calls.map(async ([url, init]) => (await new Request(url as Request, init).json()).model));
  const main = "gemini-3.5-flash-lite";
  const backup = "gemini-3.1-flash-lite";
  const ok = async () => says('{"word":"ok"}');

  it.each([500, 502, 503, 504, 429])("asks the backup at once after %i", async (status) => {
    fetchMock.mockImplementationOnce(async () => fails(status)).mockImplementationOnce(ok);
    const started = performance.now();
    expect(await call({ retryWaitMs: 5_000 })).toEqual({ word: "ok" });
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(await models()).toEqual([main, backup]);
  });

  it("asks the main model one last time when both are busy", async () => {
    fetchMock.mockImplementationOnce(async () => fails(503)).mockImplementationOnce(async () => fails(503)).mockImplementationOnce(ok);
    expect(await call()).toEqual({ word: "ok" });
    expect(await models()).toEqual([main, backup, main]);
    fetchMock.mockReset().mockImplementation(async () => fails(503));
    expect((await failure(call())).status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not go back to a main model that is over its limit", async () => {
    fetchMock.mockImplementation(async () => fails(429));
    expect(await failure(call())).toMatchObject({ code: "rate_limit", status: 429 });
    expect(await models()).toEqual([main, backup]);
  });

  it("asks the backup again when it is busy and the main model is over its limit", async () => {
    fetchMock.mockImplementationOnce(async () => fails(429)).mockImplementationOnce(async () => fails(503)).mockImplementationOnce(ok);
    expect(await call()).toEqual({ word: "ok" });
    expect(await models()).toEqual([main, backup, backup]);
  });

  it("does not wait for a stuck backup when the main model is over its limit", async () => {
    fetchMock.mockImplementationOnce(async () => fails(429)).mockImplementationOnce(hangs).mockImplementationOnce(ok);
    const started = performance.now();
    expect(await call({ timeoutMs: 1_000 })).toEqual({ word: "ok" });
    expect(performance.now() - started).toBeLessThan(800);
    expect(await models()).toEqual([main, backup, backup]);
  });

  it("still tries twice when the setting names the backup", async () => {
    vi.stubEnv("GEMINI_MODEL", backup);
    fetchMock.mockImplementation(async () => fails(503));
    await failure(call());
    expect(await models()).toEqual([backup, backup]);
  });

  it.each([400, 403, 404])("does not ask anyone again after %i", async (status) => {
    fetchMock.mockImplementation(async () => fails(status));
    expect(await failure(call())).toMatchObject({ code: "http_error", status });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks the backup after a dropped connection", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockImplementationOnce(ok);
    expect(await call()).toEqual({ word: "ok" });
  });

  it("never takes longer than two time limits", async () => {
    fetchMock.mockImplementationOnce(async () => fails(503)).mockImplementation(hangs);
    const started = performance.now();
    expect((await failure(call({ timeoutMs: 200 }))).code).toBe("timeout");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(performance.now() - started).toBeLessThan(700);
  });

  it("really stops a stuck call, even when the caller has a signal", async () => {
    fetchMock.mockImplementation(hangs);
    const started = performance.now();
    const error = await failure(call({ timeoutMs: 40, signal: new AbortController().signal }));
    expect(error.code).toBe("timeout");
    // A busy computer may leave no time for the third call.
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  describe("a slow main model", () => {
    const after = (ms: number, reply: () => Response): typeof fetch => (url, init) =>
      Promise.race([hangs(url, init), new Promise<Response>((resolve) => setTimeout(() => resolve(reply()), ms))]);
    const word = (text: string) => () => says(`{"word":"${text}"}`);
    const signalOf = (index: number) => fetchMock.mock.calls[index][1]!.signal!;

    it("is overtaken by the backup long before its time limit, and then stopped", async () => {
      fetchMock.mockImplementationOnce(hangs).mockImplementationOnce(after(10, word("back")));
      const started = performance.now();
      expect(await call({ timeoutMs: 1_000 })).toEqual({ word: "back" });
      expect(performance.now() - started).toBeLessThan(800);
      expect(await models()).toEqual([main, backup]);
      expect(signalOf(0).aborted).toBe(true);
    });

    it("still wins if it answers first", async () => {
      fetchMock.mockImplementationOnce(after(150, word("main"))).mockImplementationOnce(hangs);
      expect(await call({ timeoutMs: 250 })).toEqual({ word: "main" });
      expect(signalOf(1).aborted).toBe(true);
    });

    it.each([["fails", () => fails(503)], ["gives a bad reply", () => says("no")]])(
      "is waited for when the backup %s", async (_name, reply) => {
        fetchMock.mockImplementationOnce(after(200, word("main"))).mockImplementationOnce(after(1, reply));
        expect(await call({ timeoutMs: 300 })).toEqual({ word: "main" });
        expect(fetchMock).toHaveBeenCalledTimes(2);
      });

    it("does not bring in the backup when it is quick enough", async () => {
      fetchMock.mockImplementation(after(20, word("main")));
      expect(await call({ timeoutMs: 1_000 })).toEqual({ word: "main" });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("stops at once when the user leaves, during a call or a wait", async () => {
    fetchMock.mockImplementation(hangs);
    const first = new AbortController();
    const running = failure(call({ signal: first.signal }));
    setTimeout(() => first.abort(), 20);
    expect((await running).code).toBe("cancelled");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset().mockImplementation(async () => fails(503));
    const second = new AbortController();
    const waiting = failure(call({ signal: second.signal, retryWaitMs: 60_000, timeoutMs: 60_000 }));
    setTimeout(() => second.abort(), 50);
    expect((await waiting).code).toBe("cancelled");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    expect((await failure(call({ signal: AbortSignal.abort() }))).code).toBe("cancelled");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never repeats the key or the reply in an error", async () => {
    for (const reply of [async () => fails(400, KEY), async () => says(KEY), async () => { throw new TypeError(KEY); }]) {
      fetchMock.mockImplementation(reply);
      const error = await failure(call());
      expect(`${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`).not.toContain(KEY);
    }
  });
});
