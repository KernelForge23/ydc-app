import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runEngine } from "@/lib/ripple/run-engine";
import { POST } from "./route";

vi.mock("@/lib/ripple/run-engine", () => ({ runEngine: vi.fn() }));
const engine = vi.mocked(runEngine);

const good = { event: "Shipping disruption", businessType: "Bakery", city: "Pune", purchases: ["Flour"] };
const post = (body: BodyInit, headers: Record<string, string> = {}, signal?: AbortSignal) =>
  POST(new Request("http://localhost/api/ripple", { method: "POST", body, headers, signal, duplex: "half" } as RequestInit));
const send = (body: unknown, headers?: Record<string, string>) => post(JSON.stringify(body), headers);
const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  engine.mockReset().mockImplementation(async (_request, { emit }) => emit({ type: "done" }));
  vi.stubEnv("YDC_API_KEY", "you-test-key");
  vi.stubEnv("GEMINI_API_KEY", "ai-test-key");
  vi.stubEnv("RIPPLE_ACCESS_CODE", "");
});
afterEach(() => vi.unstubAllEnvs());

async function expectRefusal(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  const body = await response.json();
  expect(body).toEqual({ error, message: expect.any(String) });
  expect(JSON.stringify(body)).not.toMatch(/test-key|right-code/);
  expect(engine).not.toHaveBeenCalled();
}

describe("refusals", () => {
  it.each([
    ["a blank event", { ...good, event: "   " }],
    ["201 characters", { ...good, event: "a".repeat(201) }],
    ["6 purchases", { ...good, purchases: Array(6).fill("Flour") }],
    ["a missing city", { ...good, city: undefined }],
    ["a list", [good]],
    ["null", null],
  ])("refuses %s", async (_name, body) => expectRefusal(await send(body), 400, "invalid_request"));

  it.each([
    ["broken JSON", "{"],
    ["an empty body", ""],
    ["text that is not UTF-8", new Uint8Array([0x22, 0xff, 0xfe, 0x22])],
    ["a 1 MB body", JSON.stringify({ ...good, extra: "x".repeat(1_048_576) })],
  ])("refuses %s", async (_name, body) => expectRefusal(await post(body), 400, "invalid_request"));

  it("stops reading a large body that does not give its size", async () => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) { sent++; controller.enqueue(new Uint8Array(4_096)); },
    });
    await expectRefusal(await post(body), 400, "invalid_request");
    expect(sent).toBeLessThan(10);
  });

  it.each([["wrong", "wrong-code"], ["missing", undefined], ["only the start of the", "right"]])(
    "refuses a %s code", async (_name, code) => {
      vi.stubEnv("RIPPLE_ACCESS_CODE", "right-code");
      await expectRefusal(await send(good, code ? { "x-ripple-code": code } : {}), 401, "access_code");
    });

  it.each(["YDC_API_KEY", "GEMINI_API_KEY"])("refuses when %s is missing", async (key) => {
    vi.stubEnv(key, "");
    await expectRefusal(await send(good), 503, "not_configured");
  });

  it.each(["", "   "])("refuses every run in production when the code is %j", async (code) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RIPPLE_ACCESS_CODE", code);
    await expectRefusal(await send(good, { "x-ripple-code": code }), 503, "not_configured");
  });
});

describe("runs", () => {
  it("accepts the right code in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RIPPLE_ACCESS_CODE", "right-code");
    const response = await send(good, { "x-ripple-code": "right-code" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('{"type":"done"}\n');
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers before the engine ends, and keeps Hindi and emoji whole", async () => {
    const text = "पुणे में तेल महंगा 🛢️\nनई पंक्ति";
    let finish = () => {};
    engine.mockImplementation(async (_request, { emit }) => {
      emit({ type: "summary", text, sourceIds: [] });
      await new Promise<void>((resolve) => { finish = resolve; });
      emit({ type: "done" });
    });
    const response = await send({ ...good, event: text });
    const reader = response.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first.match(/\n/g)).toHaveLength(1);
    expect(JSON.parse(first).text).toBe(text);
    expect(engine.mock.calls[0][0].event).toBe(text);
    finish();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('{"type":"done"}\n');
    expect((await reader.read()).done).toBe(true);
  });

  it.each(["closing the stream", "ending the request"])("stops the engine on %s", async (how) => {
    let signal: AbortSignal | undefined;
    engine.mockImplementation((_request, options) => {
      signal = options.signal;
      return new Promise((resolve) => signal!.addEventListener("abort", () => resolve()));
    });
    const user = new AbortController();
    const response = await post(JSON.stringify(good), {}, user.signal);
    expect(signal?.aborted).toBe(false);
    if (how === "closing the stream") await response.body!.cancel();
    else user.abort();
    await pause();
    expect(signal?.aborted).toBe(true);
  });
});
