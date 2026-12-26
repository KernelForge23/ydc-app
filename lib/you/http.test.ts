import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { callYou, YouError } from "./http";

const KEY = "fake-key-for-tests-123";
const schema = z.object({ ok: z.boolean() });
const good = () => Response.json({ ok: true });
const bad = (status: number, body: unknown = {}, headers = {}) =>
  Response.json(body, { status, headers });
const fast = { timeoutMs: 1_000, retryWaitMs: 1 };

const fetchMock = vi.fn<typeof fetch>();
const call = (options = {}, body: object = { query: "q" }) =>
  callYou("search", body, schema, { ...fast, ...options });
const failure = async (promise: Promise<unknown>): Promise<YouError> => {
  const error = await promise.then(() => null, (reason: unknown) => reason);
  expect(error).toBeInstanceOf(YouError);
  return error as YouError;
};
/** Never answers, but stops when it is told to, as the real fetch does. */
const hangs: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason));
  });

beforeEach(() => {
  vi.stubEnv("YDC_API_KEY", KEY);
  vi.stubEnv("RIPPLE_CACHE", "");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sending", () => {
  it("posts JSON with the key in its header", async () => {
    fetchMock.mockResolvedValueOnce(good());
    await expect(call()).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://ydc-index.io/v1/search");
    expect(init).toMatchObject({ method: "POST", body: '{"query":"q"}' });
    expect(init!.headers).toEqual({ "X-API-Key": KEY, "Content-Type": "application/json" });
  });

  it.each(["", "   ", "two\nlines", "smart\u201Dquote"])("refuses the key %j without calling", async (key) => {
    vi.stubEnv("YDC_API_KEY", key);
    expect((await failure(call())).code).toBe("not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("retrying", () => {
  it.each([429, 500, 503, 504])("tries once more after %i", async (status) => {
    fetchMock.mockResolvedValueOnce(bad(status)).mockResolvedValueOnce(good());
    await expect(call()).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after two attempts", async () => {
    fetchMock.mockImplementation(async () => bad(429));
    expect(await failure(call())).toMatchObject({ code: "http_error", status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401, 402, 403, 422, 502])("does not retry %i", async (status) => {
    fetchMock.mockImplementation(async () => bad(status));
    expect((await failure(call())).status).toBe(status);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("respects a reply that says not to retry", async () => {
    fetchMock.mockImplementation(async () =>
      bad(500, { error: { code: "internal_error", retryable: false } }),
    );
    expect((await failure(call())).code).toBe("internal_error");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tries once more after a dropped connection", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(good());
    await expect(call()).resolves.toEqual({ ok: true });
    fetchMock.mockReset().mockRejectedValue(new TypeError("fetch failed"));
    expect((await failure(call())).code).toBe("network");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["0", 0, 900],
    ["1", 950, 2_500],
    ["60", 0, 900],
    ["soon", 0, 900],
    ["-5", 0, 900],
  ])("Retry-After %s waits a sensible time", async (header, atLeast, atMost) => {
    fetchMock.mockResolvedValueOnce(bad(429, {}, { "Retry-After": header })).mockResolvedValueOnce(good());
    const started = performance.now();
    await call({ timeoutMs: 5_000 });
    const took = performance.now() - started;
    expect(took).toBeGreaterThanOrEqual(atLeast);
    expect(took).toBeLessThan(atMost);
  });
});

describe("stopping", () => {
  it("tells a time-out from a cancelled call, and retries neither", async () => {
    fetchMock.mockImplementation(hangs);
    expect((await failure(call({ timeoutMs: 30 }))).code).toBe("timeout");
    const user = new AbortController();
    const running = failure(call({ signal: user.signal }));
    user.abort();
    expect((await running).code).toBe("cancelled");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("makes no call when already cancelled", async () => {
    expect((await failure(call({ signal: AbortSignal.abort() }))).code).toBe("cancelled");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stops at once while waiting to retry", async () => {
    fetchMock.mockImplementation(async () => bad(429));
    const user = new AbortController();
    const running = failure(call({ signal: user.signal, retryWaitMs: 60_000, timeoutMs: 60_000 }));
    setTimeout(() => user.abort(), 20);
    expect((await running).code).toBe("cancelled");
    expect((await failure(call({ retryWaitMs: 60_000, timeoutMs: 40 }))).code).toBe("timeout");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("bad replies and secrets", () => {
  it.each(["<html>oops</html>", "", "null", '{"ok":"yes"}'])("reports %j as a bad reply", async (text) => {
    fetchMock.mockImplementation(async () => new Response(text));
    expect((await failure(call())).code).toBe("bad_reply");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never repeats the key or the reply in an error", async () => {
    const leaks = [
      async () => bad(401, { error: { code: `bad key ${KEY}`, message: KEY } }),
      async () => bad(500, { message: KEY }),
      async () => { throw new TypeError(`invalid header value ${KEY}`); },
      async () => new Response(KEY),
    ];
    for (const leak of leaks) {
      fetchMock.mockImplementation(leak);
      const error = await failure(call());
      expect(`${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`).not.toContain(KEY);
    }
  });
});

describe("saved replies", () => {
  let cacheDir: string;
  beforeEach(async () => {
    vi.stubEnv("RIPPLE_CACHE", "on");
    cacheDir = await mkdtemp(path.join(tmpdir(), "ripple-"));
    fetchMock.mockImplementation(async () => good());
  });
  afterEach(() => rm(cacheDir, { recursive: true, force: true }));

  it("reuses a reply only for the same request", async () => {
    await call({ cacheDir });
    await expect(call({ cacheDir })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await call({ cacheDir }, { query: "other" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stores no key", async () => {
    await call({ cacheDir });
    const files = await readdir(cacheDir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^search-[0-9a-f]{64}\.json$/);
  });

  it("does not save failures or bad replies", async () => {
    fetchMock.mockResolvedValueOnce(bad(401)).mockResolvedValueOnce(Response.json({ ok: "no" }));
    await failure(call({ cacheDir }));
    await failure(call({ cacheDir }));
    expect(await readdir(cacheDir)).toEqual([]);
  });

  it("asks again when the saved file is damaged", async () => {
    await call({ cacheDir });
    await writeFile(path.join(cacheDir, (await readdir(cacheDir))[0]), '{"ok":');
    await expect(call({ cacheDir })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["off by default", "RIPPLE_CACHE", ""],
    ["off in production", "NODE_ENV", "production"],
  ])("is %s", async (_name, setting, value) => {
    vi.stubEnv(setting, value);
    await call({ cacheDir });
    await call({ cacheDir });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await readdir(cacheDir)).toEqual([]);
  });
});
