import { describe, it, expect } from "vitest";
import { colorOf, colorVars, isDesign, sheetUnit, shortTypeName, DESIGNS } from "@/lib/print-design";

describe("print-design", () => {
  it("디자인은 D·J·O", () => {
    expect(DESIGNS.map((d) => d.id)).toEqual(["D", "J", "O"]);
    expect(isDesign("J")).toBe(true);
    expect(isDesign("Z")).toBe(false);
  });

  it("모르는 색은 기본(네이비), 노랑은 글씨 색을 따로", () => {
    expect(colorOf("없음").id).toBe("nv");
    const y = colorVars("yl");
    expect(y["--on"]).toBe("#1a1a1a");
    expect(y["--act"]).not.toBe(y["--ac"]);
    expect(colorVars("nv")["--act"]).toBe(colorVars("nv")["--ac"]);
  });

  it("유형 이름의 괄호 설명은 뺀다", () => {
    expect(shortTypeName("곱셈 공식 (합·차, 세제곱, 세 항)")).toBe("곱셈 공식");
    expect(shortTypeName("곱셈 공식의 변형 (a²+b²) 응용")).toBe("곱셈 공식의 변형 응용");
    expect(shortTypeName(null)).toBe("");
  });

  it("절반 넘게 같은 단원이면 그 단원", () => {
    const a = { courseName: "공통수학1", unitNo: 1, unitName: "다항식" };
    const b = { courseName: "공통수학1", unitNo: 2, unitName: "방정식과 부등식" };
    expect(sheetUnit([a, a, b], "고1")).toEqual({ badge: "01", crumb: "공통수학1 · Ⅰ. 다항식", thumb: "다항식" });
  });

  it("단원이 섞이거나 모르면 '종합'", () => {
    const a = { courseName: "공통수학1", unitNo: 1, unitName: "다항식" };
    const b = { courseName: "공통수학1", unitNo: 2, unitName: "방정식과 부등식" };
    const none = { courseName: null, unitNo: null, unitName: null };
    expect(sheetUnit([a, b], "고1")).toEqual({ badge: "종합", crumb: "공통수학1 · 종합", thumb: "종합" });
    expect(sheetUnit([none, none], "고1").crumb).toBe("고1 · 종합");
    expect(sheetUnit([], null).crumb).toBe("종합");
  });
});

describe("양면 인쇄 쪽 번호", () => {
  it("양면이면 짝수 쪽만 왼쪽(바깥쪽), 아니면 늘 오른쪽", async () => {
    const { isLeftPage } = await import("@/components/print/WorksheetDesign");
    expect([1, 2, 3, 4].map((p) => isLeftPage(p, true))).toEqual([false, true, false, true]);
    expect([1, 2, 3].map((p) => isLeftPage(p, false))).toEqual([false, false, false]);
  });
});
