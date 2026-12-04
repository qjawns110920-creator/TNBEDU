import { describe, expect, it } from "vitest";
import { DIFFICULTIES, difficultyLabelOf, difficultyRank, difficultyWhere, normalizeDifficulty } from "@/lib/difficulty";
import { pickProblems } from "@/lib/worksheet-compose";
import { difficultyLabel } from "@/lib/worksheet-summary";

describe("난이도 5단계", () => {
  it("하·중하·중·상·최상 순서", () => expect([...DIFFICULTIES]).toEqual(["하", "중하", "중", "상", "최상"]));
  it("예전 킬러는 최상으로 읽는다", () => {
    expect(normalizeDifficulty("킬러")).toBe("최상");
    expect(normalizeDifficulty(" 중하 ")).toBe("중하");
    expect(normalizeDifficulty("어려움")).toBeNull();
    expect(normalizeDifficulty(null)).toBeNull();
    expect(difficultyLabelOf("킬러")).toBe("최상");
    expect(difficultyLabelOf("어려움")).toBe("어려움");
  });
  it("순서 비교·DB 조건", () => {
    expect(difficultyRank("중하")).toBeLessThan(difficultyRank("중"));
    expect(difficultyRank("킬러")).toBe(difficultyRank("최상"));
    expect(difficultyRank(null)).toBe(99);
    expect(difficultyWhere("최상")).toEqual({ in: ["최상", "킬러"] });
    expect(difficultyWhere("중하")).toBe("중하");
  });
  it("자동 고르기·요약 줄도 킬러를 최상으로", () => {
    const c = (id: string, difficulty: string) => ({ id, difficulty, dupKey: null });
    const r = pickProblems([c("a", "킬러"), c("b", "최상"), c("c", "중하")], { count: 0, ratio: { 최상: 2, 중하: 1 } }, () => 0.5);
    expect(r.ids.sort()).toEqual(["a", "b", "c"]);
    expect(r.shortage).toEqual({});
    expect(difficultyLabel([{ difficulty: "중하", typeCode: null, unitName: null }, { difficulty: "킬러", typeCode: null, unitName: null }])).toBe("중하~최상");
  });
});
