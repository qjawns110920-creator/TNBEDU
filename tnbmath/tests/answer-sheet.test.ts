import { describe, expect, it } from "vitest";
import { planAnswerSheet, SHEET_LIMITS } from "@/lib/answer-sheet";

const flat = (p: ReturnType<typeof planAnswerSheet>) => p.pages.flat(2);

describe("planAnswerSheet", () => {
  it("문항이 적으면 한 장에 2부, 1단", () => {
    const p = planAnswerSheet(6);
    expect(p.perPage).toBe(2);
    expect(p.pages).toEqual([[[0, 1, 2, 3, 4, 5]]]);
  });
  it("9문항부터 2단, 두 단 길이를 비슷하게", () => {
    const p = planAnswerSheet(9);
    expect(p.pages[0].length).toBe(2);
    expect(p.pages[0][0]).toEqual([0, 1, 2, 3, 4]);
    expect(p.pages[0][1]).toEqual([5, 6, 7, 8]);
  });
  it("반쪽에 다 들어가는 최대치까지는 2부", () => {
    const max = SHEET_LIMITS.halfRows * 2;
    expect(planAnswerSheet(max).perPage).toBe(2);
    expect(planAnswerSheet(max + 1).perPage).toBe(1);
  });
  it("아주 많으면 다음 쪽으로, 빠짐·겹침 없음", () => {
    const n = SHEET_LIMITS.fullRows * 2 + 5;
    const p = planAnswerSheet(n);
    expect(p.pages.length).toBe(2);
    expect(flat(p)).toEqual([...Array(n).keys()]);
  });
  it("모든 개수에서 순서대로 한 번씩", () => {
    for (let n = 1; n <= 80; n++) expect(flat(planAnswerSheet(n))).toEqual([...Array(n).keys()]);
  });
  it("0문항도 깨지지 않음", () => {
    expect(planAnswerSheet(0).pages.length).toBe(1);
  });
});
