import { describe, expect, it } from "vitest";
import { figureRows, type InkRows } from "@/lib/figure-trim";

// 가로 400px 그림을 줄 단위로 흉내 낸다: [시작 y, 끝 y(포함), 왼쪽 x, 오른쪽 x]
function ink(h: number, blocks: [number, number, number, number][]): InkRows {
  const count = new Array(h).fill(0);
  const left = new Array(h).fill(-1);
  const right = new Array(h).fill(-1);
  for (const [t, b, l, r] of blocks)
    for (let y = t; y <= b; y++) {
      count[y] = Math.round((r - l) / 3);
      left[y] = l;
      right[y] = r;
    }
  return { count, left, right, width: 400 };
}
const O = { lineMaxH: 30, minGap: 6, bottomGap: 18 };

describe("그림 가장자리 글자 줄 떼기", () => {
  it("위에 딸려 온 문제 글 두 줄을 뗀다", () => {
    const r = figureRows(ink(300, [[2, 20, 10, 390], [30, 48, 10, 300], [70, 290, 40, 360]]), O);
    expect(r[0]).toBeGreaterThan(48);
    expect(r[0]).toBeLessThanOrEqual(70);
    expect(r[1]).toBeGreaterThan(290); // 아래는 그림 끝 + 작은 여유까지
  });

  it("그래프 위쪽의 좁은 'y' 이름표는 남긴다", () => {
    expect(figureRows(ink(300, [[2, 16, 190, 205], [24, 290, 40, 360]]), O)).toEqual([0, 300]);
  });

  it("x축 아래 눈금 숫자 줄(간격 좁음)은 남긴다", () => {
    expect(figureRows(ink(300, [[0, 250, 20, 380], [258, 272, 20, 380]]), O)).toEqual([0, 300]);
  });

  it("아래쪽 선지 줄(아주 넓고 간격 큼)은 뗀다", () => {
    const r = figureRows(ink(320, [[0, 230, 40, 360], [270, 288, 5, 395]]), O);
    expect(r[1]).toBeLessThan(270);
    expect(r[1]).toBeGreaterThan(230);
  });

  it("글 줄만 있으면(표가 낮은 경우 등) 아무것도 떼지 않는다", () => {
    expect(figureRows(ink(100, [[2, 20, 10, 390], [40, 60, 10, 390]]), O)).toEqual([0, 100]);
  });

  it("덩어리가 하나면 그대로", () => {
    expect(figureRows(ink(200, [[10, 190, 10, 390]]), O)).toEqual([0, 200]);
  });
});
