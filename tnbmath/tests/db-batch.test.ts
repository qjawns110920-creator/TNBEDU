import { describe, expect, it } from "vitest";
import { batches, findInBatches, IN_BATCH } from "@/lib/db-batch";

describe("많은 id를 나눠 묻기(운영 DB 값 개수 제한)", () => {
  it("크기대로 나누고 빈 목록은 빈 배열", () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(batches([], 2)).toEqual([]);
  });
  it("교재 1064문제도 한 번에 400개 넘게 묻지 않는다, 겹친 id는 한 번만", async () => {
    const ids = Array.from({ length: 1064 }, (_, i) => `p${i}`);
    const sizes: number[] = [];
    const got = await findInBatches([...ids, "p1", "p2"], async (chunk) => {
      sizes.push(chunk.length);
      return chunk;
    });
    expect(Math.max(...sizes)).toBeLessThanOrEqual(IN_BATCH);
    expect(sizes).toEqual([400, 400, 264]);
    expect(got).toHaveLength(1064);
  });
  it("빈 목록이면 묻지 않는다", async () => {
    let called = 0;
    expect(await findInBatches([], async () => (called++, []))).toEqual([]);
    expect(called).toBe(0);
  });
});
