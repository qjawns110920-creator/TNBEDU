import { describe, expect, it } from "vitest";
import { gradeFromUnit, matchUnits, typeInfo } from "@/lib/math-unit-grade";
import { typeGradeFor } from "@/lib/math-auto-type";

describe("단원 이름 → 학년", () => {
  it("단원이 한 학년에만 있으면 그 학년(번호·괄호·띄어쓰기 무시)", () => {
    expect(gradeFromUnit("도형의 닮음")).toBe("중2");
    expect(gradeFromUnit("3. 도형의닮음 (2)")).toBe("중2");
    expect(gradeFromUnit("이차방정식")).toBe("중3");
    expect(matchUnits("도형의 닮음")[0].course).toBe("중2-2");
  });
  it("여러 학년에 있는 단원은 AI가 본 학년이 그중 하나일 때만", () => {
    expect(gradeFromUnit("확률", "고2")).toBe("고2");
    expect(gradeFromUnit("확률", "중2")).toBe("중2");
    expect(gradeFromUnit("확률", "고1")).toBeNull();
    expect(gradeFromUnit("확률")).toBeNull();
  });
  it("단원을 못 찾으면 AI가 본 학년, 이상한 학년은 무시", () => {
    expect(gradeFromUnit("알 수 없는 단원", "중1")).toBe("중1");
    expect(gradeFromUnit(null, "중학교")).toBeNull();
  });
  it("비슷한 이름도 찾는다", () => {
    expect(gradeFromUnit("닮음의 활용")).toBe("중2");
  });
  it("유형코드 → 학년·단원", () => {
    expect(typeInfo("M3-1-01-01")).toMatchObject({ grade: "중3", unitName: "제곱근과 실수" });
    expect(typeInfo("없는코드")).toBeNull();
  });
  it("유형 후보 학년: 학년 칸이 고1로 잘못돼도 중2 단원이면 중2에서 고른다", () => {
    expect(typeGradeFor({ grade: "고1", unit: "도형의 닮음" })).toBe("중2");
    expect(typeGradeFor({ grade: "고2", unit: "확률" })).toBe("고2");
    expect(typeGradeFor({ grade: "중2", unit: null })).toBe("중2");
    expect(typeGradeFor({ grade: null, unit: "이차방정식" })).toBe("중3");
  });
});

import { checkGradeType } from "@/lib/math-unit-grade";
describe("저장된 문제 학년·유형 점검", () => {
  it("학년 칸이 고1인 중2 닮음 문제: 학년을 중2로, 고1 유형은 지우고 다시", () => {
    const r = checkGradeType({ grade: "고1", unit: "도형의 닮음", typeCode: "HC2-01-01" });
    expect(r?.grade).toBe("중2");
    expect(r?.clearType).toBe(true);
    expect(r?.reasons[0]).toContain("고1 → 중2");
    expect(r?.reasons[1]).toContain("공통수학2");
    // 고1 유형코드가 실제로 있을 때만 '다른 학년' 이유가 붙는다
    expect(checkGradeType({ grade: "고1", unit: "도형의 닮음", typeCode: null })).toEqual({
      grade: "중2",
      clearType: false,
      reasons: ["학년이 단원과 다름(고1 → 중2)"],
    });
  });
  it("학년·유형이 단원과 맞으면 null, 단원을 모르면 건드리지 않음", () => {
    expect(checkGradeType({ grade: "중3", unit: "이차방정식", typeCode: "M3-1-03-01" })).toBeNull();
    expect(checkGradeType({ grade: "중2", unit: null, typeCode: null })).toBeNull();
    expect(checkGradeType({ grade: "고2", unit: "확률", typeCode: null })).toBeNull();
  });
  it("학년은 맞는데 유형이 다른 단원이면 유형만 다시", () => {
    const r = checkGradeType({ grade: "중3", unit: "이차방정식", typeCode: "M3-1-01-01" });
    expect(r).toMatchObject({ grade: "중3", clearType: true });
    expect(r?.reasons[0]).toContain("다른 단원");
  });
});
