import { expect, it } from "vitest";
import { mapLimit } from "./map-limit";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("runs at most 4 at once, keeps the order and survives a failure", async () => {
  let running = 0;
  let most = 0;
  const results = await mapLimit([...Array(10).keys()], 4, async (n) => {
    most = Math.max(most, ++running);
    await pause(10 - n);
    running--;
    if (n === 3) throw new Error("three");
    return n * 2;
  });
  expect(most).toBe(4);
  expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  expect(results[3].status).toBe("rejected");
  expect(results.map((r) => (r.status === "fulfilled" ? r.value : "failed"))).toEqual([
    0, 2, 4, "failed", 8, 10, 12, 14, 16, 18,
  ]);
});

it("handles an empty list, few items, and a worker that throws straight away", async () => {
  expect(await mapLimit([], 4, async () => 1)).toEqual([]);
  expect(await mapLimit(["a"], 4, async (x) => x)).toEqual([{ status: "fulfilled", value: "a" }]);
  const [result] = await mapLimit([1], 1, () => { throw new Error("now"); });
  expect(result.status).toBe("rejected");
  await expect(mapLimit([1], 0, async () => 1)).rejects.toThrow(RangeError);
});
