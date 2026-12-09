import { describe, expect, it } from "vitest";
import { planAnswerSheet, rowHeight, SHEET_COLUMN_MM } from "@/lib/answer-sheet";

const flat = (p: ReturnType<typeof planAnswerSheet>) => p.pages.flat(2);
const choice = (n: number) => Array(n).fill(false);
const mixed = (n: number) => Array.from({ length: n }, (_, i) => i % 3 === 2); // 셋 중 하나가 주관식
const colH = (free: boolean[], col: number[]) => col.reduce((a, i) => a + rowHeight(free[i]), 0);

describe("planAnswerSheet", () => {
  it("문항이 적으면 1단 한 쪽", () => {
    expect(planAnswerSheet(choice(6)).pages).toEqual([[[0, 1, 2, 3, 4, 5]]]);
  });
  it("주관식 줄은 객관식보다 높다", () => {
    expect(rowHeight(true)).toBeGreaterThan(rowHeight(false));
  });
  it("한 단에 넘치면 2단, 두 단 높이가 비슷", () => {
    const free = mixed(20);
    const p = planAnswerSheet(free);
    expect(p.pages.length).toBe(1);
    expect(p.pages[0].length).toBe(2);
    const [a, b] = p.pages[0].map((c) => colH(free, c));
    expect(Math.abs(a - b)).toBeLessThanOrEqual(rowHeight(true));
  });
  it("모든 개수·섞임에서 순서대로 한 번씩, 단 높이가 쪽을 넘지 않음", () => {
    for (const make of [choice, mixed, (n: number) => Array(n).fill(true)])
      for (let n = 1; n <= 80; n++) {
        const free = make(n);
        const p = planAnswerSheet(free);
        expect(flat(p)).toEqual([...Array(n).keys()]);
        for (const page of p.pages) {
          expect(page.length).toBeLessThanOrEqual(2);
          for (const c of page) expect(colH(free, c)).toBeLessThanOrEqual(SHEET_COLUMN_MM);
        }
      }
  });
  it("많으면 다음 쪽으로", () => {
    expect(planAnswerSheet(Array(40).fill(true)).pages.length).toBeGreaterThan(1);
  });
  it("0문항도 깨지지 않음", () => {
    expect(planAnswerSheet([]).pages.length).toBe(1);
  });
});
