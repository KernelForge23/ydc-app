import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { generate } from "./gemini";

// With fakes this passes even when the real thing hangs. A signal can get lost
// when Node clears memory, so this uses a real connection and forces that.
setFlagsFromString("--expose_gc");
const clearMemory = runInNewContext("gc") as () => void;

let server: Server;
let clearing: ReturnType<typeof setInterval>;
beforeEach(async () => {
  server = createServer((request, response) => {
    if (request.url?.includes("half")) response.writeHead(200, { "Content-Type": "application/json" }).write('{"id":');
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  vi.stubEnv("GEMINI_API_KEY", "fake-key");
  clearing = setInterval(clearMemory, 25);
});
afterEach(() => {
  clearInterval(clearing);
  server.closeAllConnections();
  server.close();
  vi.unstubAllEnvs();
});

const call = (path: string, timeoutMs: number, signal?: AbortSignal) => {
  vi.stubEnv("GOOGLE_GEMINI_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}/${path}`);
  return generate({ system: "s", input: {}, schema: z.object({}), timeoutMs, retryWaitMs: 1, signal });
};

it.each(["silent", "half"])("stops a %s reply on time", async (path) => {
  await expect(call(path, 400)).rejects.toMatchObject({ code: "timeout" });
  await expect(call(path, 400, new AbortController().signal)).rejects.toMatchObject({ code: "timeout" });
}, 4_000);

it("stops a stuck call when the user leaves", async () => {
  const user = new AbortController();
  setTimeout(() => user.abort(), 400);
  await expect(call("silent", 60_000, user.signal)).rejects.toMatchObject({ code: "cancelled" });
}, 4_000);
