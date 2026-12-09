import { describe, expect, it } from "vitest";
import { compileSolid, convexHullFaces, hullEdges, obliqueProjection, type P3 } from "@/lib/figure-solid";
import { parseFigureSpec, renderFigure } from "@/lib/figure-spec";

const CUBE: Record<string, P3> = { A: [0, 0, 3], B: [3, 0, 3], C: [3, 3, 3], D: [0, 3, 3], E: [0, 0, 0], F: [3, 0, 0], G: [3, 3, 0], H: [0, 3, 0] };

describe("입체: 볼록 껍질과 숨은 모서리", () => {
  it("정육면체: 면 6개, 모서리 12개 중 뒤쪽 아래 꼭짓점(H)에 붙은 3개만 점선", () => {
    const names = Object.keys(CUBE);
    const pts = names.map((n) => CUBE[n]);
    expect(convexHullFaces(pts)).toHaveLength(6);
    const edges = hullEdges(pts, obliqueProjection().toViewer);
    expect(edges).toHaveLength(12);
    const hidden = edges.filter((e) => !e.visible).map((e) => [names[e.a], names[e.b]].sort().join(""));
    expect(hidden.sort()).toEqual(["DH", "EH", "GH"]);
  });
  it("삼각기둥: 면 5개, 모서리 9개, 뒤 꼭짓점(D 아래)의 모서리는 점선", () => {
    const P: Record<string, P3> = { A: [3, 5, 6], B: [0, 0, 6], C: [16, 0, 6], D: [3, 5, 0], E: [0, 0, 0], F: [16, 0, 0] };
    const names = Object.keys(P);
    const edges = hullEdges(names.map((n) => P[n]), obliqueProjection().toViewer);
    expect(edges).toHaveLength(9);
    const hidden = edges.filter((e) => !e.visible).map((e) => [names[e.a], names[e.b]].sort().join(""));
    expect(hidden.sort()).toEqual(["AD", "DE", "DF"]);
  });
  it("한 평면 위의 점은 다면체가 아니다", () => {
    expect(convexHullFaces([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]])).toEqual([]);
    expect(compileSolid({ points3: { A: [0, 0, 0], B: [1, 0, 0], C: [0, 1, 0], D: [1, 1, 0] }, items: [{ type: "polyhedron", vertices: ["A", "B", "C", "D"] }] })).toHaveProperty("error");
  });
});

describe("입체 설계도 → 그림", () => {
  it("정육면체: 점선 3개, 꼭짓점 이름 자동", () => {
    const r = parseFigureSpec({ kind: "solid", points3: CUBE, items: [{ type: "polyhedron", vertices: Object.keys(CUBE) }] });
    if ("error" in r) throw new Error(r.error);
    const svg = renderFigure(r.spec);
    expect((svg.match(/stroke-dasharray/g) ?? []).length).toBe(3);
    for (const n of Object.keys(CUBE)) expect(svg).toContain(`>${n}</tspan>`);
  });
  it("원기둥·원뿔·구: 뒤쪽 테두리 점선, 앞쪽 실선(곡선)", () => {
    for (const it of [
      { type: "cylinder", base: [0, 0, 0], r: 2, h: 5 },
      { type: "cone", base: [0, 0, 0], r: 3, h: 6 },
      { type: "sphere", center: [0, 0, 0], r: 3 },
    ]) {
      const r = parseFigureSpec({ kind: "solid", items: [it] });
      if ("error" in r) throw new Error(`${it.type}: ${r.error}`);
      const svg = renderFigure(r.spec);
      expect(svg, it.type).toMatch(/<path d="M[^"]+" fill="none" stroke="#000" stroke-width="1.6" stroke-linejoin="round" stroke-dasharray/);
      expect(svg, it.type).toMatch(/<path d="M[^"]+" fill="none" stroke="#000" stroke-width="1.6" stroke-linejoin="round"\/>/);
    }
  });
  it("잘못된 입체와 '못 그림'은 이유와 함께 오류", () => {
    expect(parseFigureSpec({ kind: "solid", items: [{ type: "cylinder", base: [0, 0, 0], r: -1, h: 2 }] })).toHaveProperty("error");
    const u = parseFigureSpec({ kind: "unsupported", reason: "전개도라서" });
    expect("error" in u && u.error).toContain("전개도");
  });
  it("평면 설계도에서는 AI가 곡선(curve)을 직접 쓸 수 없다", () => {
    const r = parseFigureSpec({ kind: "geometry", view: { xmin: 0, xmax: 4, ymin: 0, ymax: 4 }, items: [{ type: "curve", points: [[0, 0], [4, 4]] }, { type: "segment", from: [0, 0], to: [4, 0] }] });
    if ("error" in r) throw new Error(r.error);
    expect(r.spec.items?.map((x) => x.type)).toEqual(["segment"]);
  });
});
