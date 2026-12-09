import { describe, expect, it } from "vitest";
import { distributePoints, pickProblems, rankSimilar, similarScore, worksheetPoints } from "@/lib/worksheet-compose";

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

describe("학습지 배점: 항상 100점, 남는 점수는 어려운 문제부터", () => {
  const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
  it("나눠떨어지면 모두 같다", () => {
    expect(worksheetPoints(Array(20).fill("중"))).toEqual(Array(20).fill(5));
  });
  it("난이도가 같거나 없으면 뒷번호부터 1점 더", () => {
    const p = worksheetPoints(Array(15).fill(null));
    expect(p.slice(0, 5)).toEqual([6, 6, 6, 6, 6]);
    expect(p.slice(5)).toEqual(Array(10).fill(7));
    expect(sum(p)).toBe(100);
  });
  it("어려운 문제가 먼저 1점 더(최상>상>중>중하>하, 모름은 가장 쉬운 쪽)", () => {
    // 7문제: 14점씩 + 남는 2점
    const p = worksheetPoints(["상", "하", "최상", null, "중", "킬러", "중"]);
    expect(p).toEqual([14, 14, 15, 14, 14, 15, 14]); // 최상(2번째 자리)·킬러(=최상)
    expect(sum(p)).toBe(100);
    const q = worksheetPoints(["하", "상", "중", "중", "하", "하", "상", "중", "중하"]); // 9문제: 11점씩 + 1점
    expect(q[6]).toBe(12); // 상 중 뒷번호
    expect(sum(q)).toBe(100);
  });
  it("여러 문제 수에서 합은 항상 100", () => {
    for (let n = 1; n <= 100; n++) expect(sum(worksheetPoints(Array(n).fill("중")))).toBe(100);
    expect(worksheetPoints([])).toEqual([]);
  });
});
