import { describe, expect, it } from "vitest";
import { packColumns } from "@/lib/print-layout";

describe("시험지형 2단 배치", () => {
  it("왼쪽 단을 채우고 오른쪽 단, 그다음 쪽으로 넘어간다", () => {
    // 단 높이 100, 여백 10: 40+10+40 = 90 → 세 번째(40)는 다음 단
    const r = packColumns([40, 40, 40, 40, 40], 100, 10);
    expect(r.pages.map((p) => p.columns)).toEqual([
      [
        [0, 1],
        [2, 3],
      ],
      [[4]],
    ]);
    expect(r.tooTall).toEqual([]);
  });

  it("자리가 조금 모자라면 문제를 나누지 않고 통째로 넘긴다", () => {
    const r = packColumns([60, 35], 100, 10); // 60+10+35 = 105 > 100
    expect(r.pages[0].columns).toEqual([[0], [1]]);
  });

  it("첫 쪽은 머리말 때문에 단이 더 짧다", () => {
    const r = packColumns([50, 50, 50, 50], 120, 10, 80);
    // 첫 쪽: 단 높이 80 → 한 단에 하나씩. 둘째 쪽: 120 → 50+10+50 = 110 한 단에 둘
    expect(r.pages.map((p) => p.columns)).toEqual([[[0], [1]], [[2, 3]]]);
  });

  it("한 단보다 긴 문제는 혼자 한 단을 쓰고 알려 준다", () => {
    const r = packColumns([30, 150, 30], 100, 10);
    expect(r.pages[0].columns).toEqual([[0], [1]]);
    expect(r.pages[1].columns).toEqual([[2]]);
    expect(r.tooTall).toEqual([1]);
  });

  it("문제가 없으면 쪽도 없다", () => {
    expect(packColumns([], 100, 10).pages).toEqual([]);
  });
});
