import { describe, expect, it } from "vitest";
import { autoTypeSystem, candidatesFor, normalizeGrade, readAutoTypeAnswer } from "@/lib/math-auto-type";

describe("AI 유형 붙이기: 후보·답 검사", () => {
  it("학년 표기를 맞춘다", () => {
    expect(normalizeGrade("고1")).toBe("고1");
    expect(normalizeGrade("고등 1학년")).toBe("고1");
    expect(normalizeGrade("중2-1")).toBe("중2");
    expect(normalizeGrade("")).toBeNull();
    expect(normalizeGrade(null)).toBeNull();
  });
  it("고1이면 공통수학1·2 유형이 후보", () => {
    const c = candidatesFor("고1", "");
    expect(c.length).toBeGreaterThan(100);
    expect(c.every((x) => x.code.startsWith("HC1-") || x.code.startsWith("HC2-"))).toBe(true);
    expect(c.some((x) => x.code === "HC2-03-29")).toBe(true);
  });
  it("학년을 모르면 글자가 비슷한 유형을 후보로", () => {
    const c = candidatesFor(null, "무리함수의 그래프와 직선의 위치관계", 30);
    expect(c).toHaveLength(30);
    expect(c.some((x) => x.code === "HC2-03-29")).toBe(true);
  });
  it("목록에 있는 코드만 받는다", () => {
    const allowed = new Set(["HC2-03-29", "HC2-03-28"]);
    const m = readAutoTypeAnswer(
      { items: [{ id: "a", code: "HC2-03-29" }, { id: "b", code: "XX-01" }, { id: "c", code: null }, { id: "z", code: "HC2-03-28" }] },
      ["a", "b", "c"],
      allowed
    );
    expect([...m]).toEqual([["a", "HC2-03-29"]]);
    expect(readAutoTypeAnswer("이상한 답", ["a"], allowed).size).toBe(0);
  });
  it("안내문에 후보 목록이 들어간다", () => {
    expect(autoTypeSystem([{ code: "HC2-03-29", label: "공통수학2 · 3. 유리함수와 무리함수 · [x] y" }])).toContain("HC2-03-29 | 공통수학2");
  });
});
