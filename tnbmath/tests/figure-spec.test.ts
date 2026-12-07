import { describe, expect, it } from "vitest";
import { parseFigureSpec, renderFigure, type FigureSpec } from "@/lib/figure-spec";
import { sanitizeSvg } from "@/lib/figure-svg";

const PARABOLA = {
  kind: "graph",
  view: { xmin: -1, xmax: 5, ymin: -2, ymax: 5 },
  axes: { xTicks: [{ v: 1 }, { v: 3 }], yTicks: [{ v: 3 }] },
  points: { A: [0.27, 2], B: [3.73, 2] },
  items: [
    { type: "function", expr: "x^2-4x+3", label: "y=f(x)" },
    { type: "line", through: [[0, 2], [1, 2]], dashed: true },
    { type: "point", at: "A", pos: "nw" },
    { type: "point", at: "B", pos: "ne" },
  ],
};

const spec = (raw: unknown): FigureSpec => {
  const r = parseFigureSpec(raw);
  if ("error" in r) throw new Error(r.error);
  return r.spec;
};

describe("그림 설계도 읽기", () => {
  it("정상 설계도", () => {
    const s = spec(PARABOLA);
    expect(s.items).toHaveLength(4);
    expect(s.points?.A).toEqual([0.27, 2]);
  });
  it("못 읽는 함수식·잘못된 범위는 거절", () => {
    expect("error" in parseFigureSpec({ ...PARABOLA, items: [{ type: "function", expr: "x+y" }] })).toBe(true);
    expect("error" in parseFigureSpec({ ...PARABOLA, view: { xmin: 3, xmax: 1, ymin: 0, ymax: 1 } })).toBe(true);
    expect("error" in parseFigureSpec({ ...PARABOLA, items: [{ type: "script" }] })).toBe(true);
    expect("error" in parseFigureSpec(null)).toBe(true);
  });
  it("표", () => {
    const s = spec({ kind: "table", table: { rows: [["x", "1", "2"], ["f(x)", "3", "5"]] } });
    expect(s.table?.rows).toHaveLength(2);
  });
});

describe("그림 그리기", () => {
  it("SVG가 안전 정리를 통과하고 곡선·축·이름이 다 있다", () => {
    const svg = renderFigure(spec(PARABOLA));
    const clean = sanitizeSvg(svg)!;
    expect(clean).not.toBeNull();
    expect(clean).toContain("<path"); // 곡선
    expect(clean).toContain('marker-end="url(#arw)"'); // 축 화살표
    expect(clean).toContain(">A</tspan>");
    expect(clean).toContain('stroke-dasharray="4 3"'); // 점선
  });

  it("곡선 좌표는 식대로(꼭짓점 (2,-1)을 지난다) · 그림 범위 안에만", () => {
    const svg = renderFigure(spec(PARABOLA));
    const d = svg.match(/<path d="(M[^"]+)" fill="none" stroke="#000" stroke-width="1.6"/)![1];
    const ys = [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => Number(m[2]));
    const xs = [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => Number(m[1]));
    // 그림: 가로 440, 여백 30 → x=2 는 30 + (3/6)*380 = 220
    const i = xs.findIndex((x) => Math.abs(x - 220) < 0.5);
    const H = Number(svg.match(/viewBox="0 0 440 (\d+)"/)![1]);
    const ih = H - 60;
    expect(ys[i]).toBeCloseTo(30 + ((5 - -1) / 7) * ih, 0); // y=-1
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(30 - 0.01);
    expect(Math.max(...ys)).toBeLessThanOrEqual(30 + ih + 0.01);
  });

  it("점근선이 있는 곡선(1/x)은 끊어서 그린다", () => {
    const svg = renderFigure(spec({ kind: "graph", view: { xmin: -4, xmax: 4, ymin: -4, ymax: 4 }, axes: {}, items: [{ type: "function", expr: "1/x" }] }));
    const d = svg.match(/<path d="(M[^"]+)" fill="none" stroke="#000" stroke-width="1.6"/)![1];
    expect((d.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("도형: 직각 표시·같은 길이 표시·색칠", () => {
    const svg = renderFigure(
      spec({
        kind: "geometry",
        view: { xmin: -1, xmax: 5, ymin: -1, ymax: 4 },
        points: { A: [0, 0], B: [4, 0], C: [0, 3] },
        items: [
          { type: "polygon", points: ["A", "B", "C"], fill: true },
          { type: "angle", vertex: "A", from: "B", to: "C", right: true },
          { type: "mark", from: "A", to: "B", count: 2 },
          { type: "point", at: "A", pos: "sw", dot: "none" },
        ],
      })
    );
    expect(sanitizeSvg(svg)).not.toBeNull();
    expect(svg).toContain('fill="#d9d9d9"');
    expect(svg).toContain("<polyline"); // 직각 표시
  });

  it("글자: 문자는 기울임, 아래첨자", () => {
    const svg = renderFigure(spec({ kind: "graph", view: { xmin: 0, xmax: 1, ymin: 0, ymax: 1 }, items: [{ type: "text", at: [0.5, 0.5], text: "P_1" }] }));
    expect(svg).toContain('<tspan font-style="italic">P</tspan><tspan baseline-shift="sub"');
  });

  it("표", () => {
    const svg = renderFigure(spec({ kind: "table", table: { rows: [["x", "1", "2"], ["f(x)", "3", "5"]] } }));
    expect(sanitizeSvg(svg)).not.toBeNull();
    expect((svg.match(/<line/g) ?? []).length).toBe(3 + 4);
  });
});
