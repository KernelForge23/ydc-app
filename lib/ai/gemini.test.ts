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
  it.each([500, 503, 504])("tries once more after %i", async (status) => {
    fetchMock.mockImplementationOnce(async () => fails(status)).mockImplementationOnce(async () => says('{"word":"ok"}'));
    expect(await call()).toEqual({ word: "ok" });
    fetchMock.mockReset().mockImplementation(async () => fails(status));
    expect((await failure(call())).status).toBe(status);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([[400, "http_error"], [403, "http_error"], [404, "http_error"], [429, "rate_limit"]])(
    "does not retry %i", async (status, code) => {
      fetchMock.mockImplementation(async () => fails(status));
      expect(await failure(call())).toMatchObject({ code, status });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

  it("tries once more after a dropped connection", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockImplementationOnce(async () => says('{"word":"ok"}'));
    expect(await call()).toEqual({ word: "ok" });
  });

  it("really stops a stuck call, even when the caller has a signal", async () => {
    fetchMock.mockImplementation(hangs);
    const started = performance.now();
    const error = await failure(call({ timeoutMs: 40, signal: new AbortController().signal }));
    expect(error.code).toBe("timeout");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(performance.now() - started).toBeLessThan(2_000);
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
    const waiting = failure(call({ signal: second.signal, retryWaitMs: 60_000 }));
    setTimeout(() => second.abort(), 50);
    expect((await waiting).code).toBe("cancelled");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect((await failure(call({ signal: AbortSignal.abort() }))).code).toBe("cancelled");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never repeats the key or the reply in an error", async () => {
    for (const reply of [async () => fails(400, KEY), async () => says(KEY), async () => { throw new TypeError(KEY); }]) {
      fetchMock.mockImplementation(reply);
      const error = await failure(call());
      expect(`${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`).not.toContain(KEY);
    }
  });
});
