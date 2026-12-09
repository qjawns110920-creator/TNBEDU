import { describe, expect, it } from "vitest";
import { planAnswerSheet, SHEET_LIMITS, SINGLE_COLUMN_MAX } from "@/lib/answer-sheet";

const flat = (p: ReturnType<typeof planAnswerSheet>) => p.pages.flat(2);

describe("planAnswerSheet", () => {
  it("문항이 적으면 1단 한 쪽", () => {
    const p = planAnswerSheet(6);
    expect(p.pages).toEqual([[[0, 1, 2, 3, 4, 5]]]);
  });
  it("1단 최대치까지 1단, 넘으면 2단(두 단 길이 비슷하게)", () => {
    expect(planAnswerSheet(SINGLE_COLUMN_MAX).pages[0].length).toBe(1);
    const p = planAnswerSheet(SINGLE_COLUMN_MAX + 1);
    expect(p.pages[0].length).toBe(2);
    expect(p.pages[0][0].length - p.pages[0][1].length).toBeLessThanOrEqual(1);
  });
  it("한 쪽 최대치를 넘으면 다음 쪽으로, 빠짐·겹침 없음", () => {
    expect(planAnswerSheet(SHEET_LIMITS.perPage).pages.length).toBe(1);
    const n = SHEET_LIMITS.perPage + 5;
    const p = planAnswerSheet(n);
    expect(p.pages.length).toBe(2);
    expect(flat(p)).toEqual([...Array(n).keys()]);
  });
  it("모든 개수에서 순서대로 한 번씩", () => {
    for (let n = 1; n <= 80; n++) expect(flat(planAnswerSheet(n))).toEqual([...Array(n).keys()]);
  });
  it("한 단 줄 수가 쪽 높이를 넘지 않음", () => {
    for (let n = 1; n <= 80; n++) expect(planAnswerSheet(n).rowsPerColumn).toBeLessThanOrEqual(SHEET_LIMITS.rowsPerPage);
  });
  it("0문항도 깨지지 않음", () => {
    expect(planAnswerSheet(0).pages.length).toBe(1);
  });
});
