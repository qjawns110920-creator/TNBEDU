import { describe, expect, it } from "vitest";
import { figureBounds, figureRows, figureRowsAround, type InkRows } from "@/lib/figure-trim";

// 가로 400px 그림을 줄 단위로 흉내 낸다: [시작 y, 끝 y(포함), 왼쪽 x, 오른쪽 x]
function ink(h: number, blocks: [number, number, number, number][]): InkRows {
  const count = new Array(h).fill(0);
  const left = new Array(h).fill(-1);
  const right = new Array(h).fill(-1);
  for (const [t, b, l, r] of blocks)
    for (let y = t; y <= b; y++) {
      count[y] = Math.max(count[y], Math.round((r - l) / 3));
      left[y] = left[y] < 0 ? l : Math.min(left[y], l);
      right[y] = Math.max(right[y], r);
    }
  return { count, left, right, width: 400 };
}
const O = { lineMaxH: 30, minGap: 6, attachGap: 14 };

describe("그림만 남기기(글 줄·선지 줄 떼기)", () => {
  it("위에 딸려 온 문제 글 두 줄을 뗀다", () => {
    const r = figureRows(ink(300, [[2, 20, 10, 390], [30, 48, 10, 300], [70, 290, 40, 360]]), O);
    expect(r[0]).toBeGreaterThan(48);
    expect(r[0]).toBeLessThanOrEqual(70);
    expect(r[1]).toBe(300); // 아래는 뗀 것이 없으니 그대로
  });

  it("그래프 위쪽의 좁은 'y' 이름표는 남긴다(조금 떨어져 있어도)", () => {
    expect(figureRows(ink(300, [[2, 16, 190, 205], [24, 290, 40, 360]]), O)).toEqual([0, 300]);
    expect(figureRows(ink(300, [[2, 16, 190, 205], [36, 290, 40, 360]]), O)).toEqual([0, 300]);
  });

  it("x축 아래 눈금 숫자 줄(간격 좁음)은 남긴다", () => {
    expect(figureRows(ink(300, [[0, 250, 20, 380], [258, 272, 20, 380]]), O)).toEqual([0, 300]);
  });

  it("아래쪽 선지 줄(간격 큼)은 폭이 좁아도 뗀다", () => {
    const wide = figureRows(ink(320, [[0, 230, 40, 360], [270, 288, 5, 395]]), O);
    expect(wide[1]).toBeLessThan(270);
    expect(wide[1]).toBeGreaterThan(230);
    const narrow = figureRows(ink(320, [[0, 230, 40, 360], [270, 288, 5, 200]]), O);
    expect(narrow[1]).toBeLessThan(270);
  });

  it("원장님 사진 같은 경우: 위 글 2줄 + 그래프(아래 O·C·D 이름표) + 선지 2줄 → 그래프와 이름표만", () => {
    const r = figureRows(
      ink(520, [
        [0, 8, 10, 380], // 위에서 반쯤 잘린 글 줄
        [22, 44, 10, 360], // "사각형 ACDB의 넓이가 18일 때, AB의 값은?"
        [80, 380, 60, 340], // 그래프 본체(축·곡선)
        [388, 404, 70, 300], // x축 아래 O, C, D 이름표(바로 붙음)
        [440, 462, 10, 390], // ① √35 ② 2√10 ③ 3√5
        [480, 502, 10, 230], // ④ 5√2 ⑤ √55 (폭 좁음)
      ]),
      O
    );
    expect(r[0]).toBeGreaterThan(44);
    expect(r[0]).toBeLessThanOrEqual(80);
    expect(r[1]).toBeGreaterThan(404); // O·C·D 이름표는 남김
    expect(r[1]).toBeLessThan(440); // 선지는 뗌
  });

  it("그림이 위아래 두 부분이어도(둘 다 키가 큼) 둘 다 남긴다", () => {
    expect(figureRows(ink(400, [[0, 150, 40, 360], [200, 380, 40, 360]]), O)).toEqual([0, 400]);
  });

  it("글 줄만 있으면(표가 낮은 경우 등) 아무것도 떼지 않는다", () => {
    expect(figureRows(ink(100, [[2, 20, 10, 390], [40, 60, 10, 390]]), O)).toEqual([0, 100]);
  });

  it("덩어리가 하나면 그대로", () => {
    expect(figureRows(ink(200, [[10, 190, 10, 390]]), O)).toEqual([0, 200]);
  });

  it("양옆 빈 여백도 그림에 맞춰 줄인다(떼어 낸 글 줄 폭은 따지지 않음)", () => {
    const b = figureBounds(ink(300, [[2, 20, 5, 395], [60, 290, 120, 280]]), O);
    expect(b.left).toBeGreaterThanOrEqual(110);
    expect(b.left).toBeLessThanOrEqual(120);
    expect(b.right).toBeGreaterThan(280);
    expect(b.right).toBeLessThanOrEqual(292);
  });

  describe("AI가 그림 위치를 빗나가게 짚었을 때(문제 전체 높이에서 찾기)", () => {
    // 문제 글 2줄 + 사다리꼴(80~380) + 이름표(386~400) + 아래 구분선(470)
    const page = ink(500, [[0, 20, 10, 390], [34, 54, 10, 300], [80, 380, 100, 300], [386, 400, 90, 310], [470, 471, 0, 399]]);

    it("그림 아래쪽만 잡혔어도(사다리꼴 밑변만) 그림 전체를 찾는다", () => {
      const r = figureRowsAround(page, O, 350, 480)!;
      expect(r[0]).toBeGreaterThan(54);
      expect(r[0]).toBeLessThanOrEqual(80);
      expect(r[1]).toBeGreaterThan(400); // 이름표 포함
      expect(r[1]).toBeLessThan(470); // 구분선은 뺌
    });

    it("그림 위쪽만 잡혀도 같은 결과", () => {
      expect(figureRowsAround(page, O, 40, 150)).toEqual(figureRowsAround(page, O, 350, 480));
    });

    it("짚은 곳에 그림 본체가 없으면 null(기존 방식으로)", () => {
      expect(figureRowsAround(page, O, 0, 60)).toBeNull();
    });
  });
});
