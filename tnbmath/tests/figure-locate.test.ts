import { describe, expect, it } from "vitest";
import { locateFigure } from "@/lib/figure-trim";

// 흰 바탕 RGBA에 검은 네모(잉크)를 칠한다: [top, bottom(포함), left, right(포함)]
function page(w: number, h: number, blocks: [number, number, number, number][]) {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [t, b, l, r] of blocks)
    for (let y = t; y <= b; y++)
      for (let x = l; x <= r; x++) {
        const i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 0;
      }
  return d;
}
const O = { lineMaxH: 30, minGap: 6, attachGap: 14 };
const W = 400;
// 문제 글 2줄 + 그림(80~300, 가로 100~300) + 이름표 + 아래 빈칸
const P = page(W, 500, [[0, 20, 10, 390], [34, 54, 10, 300], [80, 300, 100, 300], [306, 318, 110, 290]]);

describe("픽셀 우선 그림 찾기", () => {
  it("AI가 그림을 제대로 짚으면 그림 덩어리 전체(이름표 포함)", () => {
    const r = locateFigure(P, W, 500, O, { top: 90, bottom: 290, left: 110, right: 290 });
    expect(r.box!.top).toBeGreaterThan(54);
    expect(r.box!.top).toBeLessThanOrEqual(80);
    expect(r.box!.bottom).toBeGreaterThan(318);
    expect(r.box!.left).toBeLessThanOrEqual(100);
    expect(r.box!.right).toBeGreaterThan(300);
    expect(r.issues).toEqual([]);
  });

  it("AI가 그림 아래 빈칸을 짚어도 가까운 그림을 찾고 '자동으로 고침' 표시", () => {
    const r = locateFigure(P, W, 500, O, { top: 360, bottom: 460, left: 110, right: 290 });
    expect(r.box!.top).toBeLessThanOrEqual(80);
    expect(r.box!.bottom).toBeGreaterThan(318);
    expect(r.issues).toContain("moved");
  });

  it("AI가 그림 밑변만 짚어도 그림 전체", () => {
    const r = locateFigure(P, W, 500, O, { top: 280, bottom: 330, left: 110, right: 290 });
    expect(r.box!.top).toBeLessThanOrEqual(80);
    expect(r.issues).toContain("moved");
  });

  it("그림 옆에 붙은 문제 글 기둥은 가로로 뺀다", () => {
    const side = page(W, 400, [[0, 20, 10, 390], [60, 300, 220, 390], [60, 80, 10, 150], [100, 120, 10, 150], [140, 160, 10, 150]]);
    const r = locateFigure(side, W, 400, O, { top: 70, bottom: 290, left: 230, right: 380 });
    expect(r.box!.left).toBeGreaterThan(150);
    expect(r.box!.left).toBeLessThanOrEqual(220);
  });

  it("AI 가로 위치가 그림 일부만 덮어도 그림 구간은 통째로", () => {
    const r = locateFigure(P, W, 500, O, { top: 90, bottom: 290, left: 250, right: 290 });
    expect(r.box!.left).toBeLessThanOrEqual(100);
  });

  it("AI는 그림 있다는데 큰 덩어리가 없으면 not_found", () => {
    const text = page(W, 200, [[0, 20, 10, 390], [34, 54, 10, 300]]);
    expect(locateFigure(text, W, 200, O, { top: 0, bottom: 60, left: 0, right: 400 })).toEqual({ box: null, issues: ["not_found"] });
  });

  it("AI는 그림 없다는데 큰 덩어리가 있으면 ai_missed(그림은 넣지 않음)", () => {
    expect(locateFigure(P, W, 500, O, null)).toEqual({ box: null, issues: ["ai_missed"] });
    const text = page(W, 200, [[0, 20, 10, 390], [34, 54, 10, 300]]);
    expect(locateFigure(text, W, 200, O, null)).toEqual({ box: null, issues: [] });
  });

  it("그림이 문제 영역 끝에 닿으면 edge", () => {
    const cut = page(W, 300, [[0, 20, 10, 390], [60, 299, 100, 300]]);
    expect(locateFigure(cut, W, 300, O, { top: 70, bottom: 290, left: 100, right: 300 }).issues).toContain("edge");
  });

  it("원장님 사진: 위 제목 띠 + 그림에 가까운 문제 글 2줄 → 그림만(글·제목 띠 줄줄이 붙지 않음)", () => {
    const pg = page(W, 520, [
      [0, 50, 0, 399], // 쪽 맨 위 초록 제목 띠(꽉 찬 큰 덩어리)
      [80, 100, 10, 390], // "17 그림과 같이 ..."
      [110, 130, 10, 330], // "DB=4cm일 때, FD의 ..." (줄 간격 좁음)
      [140, 420, 120, 300], // 그림(삼각형) — 글 줄과 간격 9px로 가까움
      [424, 440, 110, 310], // 아래 이름표 A F D B, 8cm 4cm
    ]);
    const r = locateFigure(pg, W, 520, O, { top: 150, bottom: 430, left: 120, right: 300 });
    expect(r.box!.top).toBeGreaterThan(130);
    expect(r.box!.top).toBeLessThanOrEqual(140);
    expect(r.box!.bottom).toBeGreaterThan(440);
  });
});
