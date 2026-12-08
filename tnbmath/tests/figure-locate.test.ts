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
// 선으로 그린 네모(실제 그림처럼 안이 비어 있음): 테두리 두께 3
const frame = (t: number, b: number, l: number, r: number): [number, number, number, number][] => [
  [t, t + 2, l, r],
  [b - 2, b, l, r],
  [t, b, l, l + 2],
  [t, b, r - 2, r],
];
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

  it("AI가 그림 밑변만 짚어도 그림 전체(AI 위치가 그림 안이면 넓힌 것이라 확인 표시 없음)", () => {
    const r = locateFigure(P, W, 500, O, { top: 280, bottom: 330, left: 110, right: 290 });
    expect(r.box!.top).toBeLessThanOrEqual(80);
    expect(r.box!.bottom).toBeGreaterThan(318);
    expect(r.issues).toEqual([]);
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

  it("AI는 그림 없다는데 그림 크기가 확실한 덩어리면 자동으로 넣고 ai_missed 표시", () => {
    const lineArt = page(W, 500, [[0, 20, 10, 390], [34, 54, 10, 300], ...frame(80, 300, 100, 300), [306, 318, 110, 290]]);
    const r = locateFigure(lineArt, W, 500, O, null);
    expect(r.issues).toEqual(["ai_missed"]);
    expect(r.box!.top).toBeGreaterThan(54);
    expect(r.box!.top).toBeLessThanOrEqual(80);
    expect(r.box!.bottom).toBeGreaterThan(318);
    expect(r.box!.left).toBeLessThanOrEqual(100);
    expect(r.box!.right).toBeGreaterThan(300);
    const text = page(W, 200, [[0, 20, 10, 390], [34, 54, 10, 300]]);
    expect(locateFigure(text, W, 200, O, null)).toEqual({ box: null, issues: [] });
  });

  it("AI는 그림 없다는데 위에 꽉 칠해진 제목 띠가 있어도 그림으로 넣지 않는다(원장님 사진 3쪽 #9)", () => {
    // 제목 띠(0~79 꽉 칠함) + 문제 글 한 줄
    const banner = page(W, 200, [[0, 79, 20, 390], [110, 130, 10, 380]]);
    expect(locateFigure(banner, W, 200, O, null)).toEqual({ box: null, issues: [] });
    // 제목 띠 아래에 진짜 그림이 있으면 그림만 넣는다
    const both = page(W, 420, [[0, 79, 20, 390], [110, 130, 10, 380], ...frame(170, 390, 100, 300)]);
    const r = locateFigure(both, W, 420, O, null);
    expect(r.issues).toEqual(["ai_missed"]);
    expect(r.box!.top).toBeGreaterThan(130);
  });

  it("AI는 그림 없다는데 애매한 크기의 덩어리면 넣지 않고 ai_maybe만", () => {
    const mid = page(W, 300, [[0, 20, 10, 390], ...frame(60, 130, 100, 300)]);
    expect(locateFigure(mid, W, 300, O, null)).toEqual({ box: null, issues: ["ai_maybe"] });
  });

  it("줄 간격이 좁은 글 줄 묶음은 그림으로 넣지 않는다", () => {
    const lines: [number, number, number, number][] = [];
    for (let k = 0; k < 9; k++) lines.push([k * 24, k * 24 + 19, 10, 390]); // 글 줄 20px, 빈칸 4px(minGap보다 작음)
    const dense = page(W, 260, lines);
    expect(locateFigure(dense, W, 260, O, null).box).toBeNull();
  });

  it("회색으로 스캔된 쪽도 바탕 밝기에 맞춰 그림을 찾는다", () => {
    const gray = new Uint8ClampedArray(P);
    for (let i = 0; i < gray.length; i += 4) if (gray[i] === 255) gray[i] = gray[i + 1] = gray[i + 2] = 150;
    const r = locateFigure(gray, W, 500, O, { top: 90, bottom: 290, left: 110, right: 290 });
    expect(r.box!.top).toBeGreaterThan(54);
    expect(r.box!.top).toBeLessThanOrEqual(80);
    expect(r.box!.bottom).toBeGreaterThan(318);
    expect(r.box!.bottom).toBeLessThan(360);
    expect(r.issues).toEqual([]);
  });

  it("그림이 문제 영역 끝에 닿으면 edge", () => {
    const cut = page(W, 300, [[0, 20, 10, 390], [60, 299, 100, 300]]);
    const r = locateFigure(cut, W, 300, O, { top: 70, bottom: 290, left: 100, right: 300 });
    expect(r.issues).toContain("edge");
    expect(r.touch).toEqual({ top: false, bottom: true });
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
