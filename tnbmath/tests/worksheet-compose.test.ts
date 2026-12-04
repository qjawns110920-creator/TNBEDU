import { describe, expect, it } from "vitest";
import { distributePoints, pickProblems, rankSimilar, similarScore } from "@/lib/worksheet-compose";

// 매번 같은 결과가 나오는 난수(테스트용)
function seeded(seed = 1) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const cands = [
  { id: "a", difficulty: "하", dupKey: "k1" },
  { id: "b", difficulty: "하", dupKey: "k1" }, // a와 같은 문제
  { id: "c", difficulty: "중", dupKey: "k3" },
  { id: "d", difficulty: "중", dupKey: "k4" },
  { id: "e", difficulty: "상", dupKey: "k5" },
];

describe("자동 구성: 문제 고르기", () => {
  it("문항 수만큼 고르고, 같은 문제는 한 번만", () => {
    const r = pickProblems(cands, { count: 5 }, seeded());
    expect(r.ids).toHaveLength(4);
    expect(r.ids.filter((x) => x === "a" || x === "b")).toHaveLength(1);
    expect(r.shortage).toEqual({ 전체: 1 });
  });

  it("난이도 비율대로 쉬운 것부터 고르고 모자란 만큼 알려 준다", () => {
    const r = pickProblems(cands, { count: 0, ratio: { 하: 1, 중: 2, 상: 2 } }, seeded());
    expect(r.ids.slice(1, 3).sort()).toEqual(["c", "d"]);
    expect(["a", "b"]).toContain(r.ids[0]);
    expect(r.ids[3]).toBe("e");
    expect(r.shortage).toEqual({ 상: 1 });
  });

  it("이미 담은 문제와 같은 문제는 빼고 고른다", () => {
    const r = pickProblems(cands, { count: 5, excludeIds: ["c"], excludeKeys: ["k1"] }, seeded());
    expect(r.ids.sort()).toEqual(["d", "e"]);
  });
});

describe("비슷한 문제", () => {
  const t = { id: "t", typeCode: "M1-1-01-07", unit: "다항식", difficulty: "중", grade: "고1", dupKey: "x" };
  const list = [
    { id: "same", typeCode: "M1-1-01-07", unit: "다항식", difficulty: "중", grade: "고1", dupKey: "x" }, // 같은 문제
    { id: "type", typeCode: "M1-1-01-07", unit: "다항식", difficulty: "상", grade: "고1", dupKey: "y" },
    { id: "sub", typeCode: "M1-1-01-02", unit: null, difficulty: "중", grade: "고1", dupKey: "z" },
    { id: "unit", typeCode: null, unit: "다항식", difficulty: "중", grade: "고2", dupKey: "w" },
    { id: "none", typeCode: "M2-1-01-01", unit: "집합", difficulty: "중", grade: "고1", dupKey: "v" },
  ];
  it("같은 유형 > 같은 단원·소단원 순, 같은 문제와 관계없는 문제는 빠진다", () => {
    expect(rankSimilar(t, list).map((x) => x.id)).toEqual(["type", "sub", "unit"]);
    expect(similarScore(t, list[4])).toBe(0);
  });
  it("이미 담은 문제는 뺀다", () => {
    expect(rankSimilar(t, list, ["type"]).map((x) => x.id)).toEqual(["sub", "unit"]);
  });
});

describe("배점 나누기", () => {
  it("합이 총점과 같고, 남는 점수는 뒤 문항에", () => {
    const p = distributePoints(100, 15);
    expect(p.reduce((a, b) => a + b, 0)).toBe(100);
    expect(p[0]).toBe(6);
    expect(p[14]).toBe(7);
    expect(distributePoints(100, 0)).toEqual([]);
  });
});

describe("AI 변형 문제가 가장 비슷하다", () => {
  const base = { typeCode: null, unit: null, difficulty: "중", grade: null, dupKey: null };
  const orig = { ...base, id: "o", typeCode: "M1-1-01-01", unit: "A", dupKey: "o" };
  const v1 = { ...base, id: "v1", variantOfId: "o", dupKey: "v1" };
  const v2 = { ...base, id: "v2", variantOfId: "o", dupKey: "v2" };
  const sameType = { ...base, id: "s", typeCode: "M1-1-01-01", unit: "A", dupKey: "s" };
  it("원본에서는 변형이, 변형에서는 원본·형제가 먼저", () => {
    expect(rankSimilar(orig, [sameType, v1], [], 2).map((x) => x.id)).toEqual(["v1", "s"]);
    expect(rankSimilar(v1, [sameType, orig, v2], [], 3).map((x) => x.id).slice(0, 2).sort()).toEqual(["o", "v2"]);
    expect(similarScore(v1, sameType)).toBe(0); // 단원·유형이 없는 변형은 남과는 비슷하지 않음
  });
});
