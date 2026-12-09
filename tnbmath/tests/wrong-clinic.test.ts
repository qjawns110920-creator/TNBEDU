import { describe, expect, it } from "vitest";
import { clampPerWrong, clinicRefText, clinicResolvedAnswerIds, clinicSince, planClinic, readClinicRef, type ClinicCandidate } from "@/lib/wrong-clinic";

const P = (id: string, o: Partial<ClinicCandidate> = {}): ClinicCandidate => ({
  id, typeCode: "T1", unit: "이차방정식", difficulty: "중", grade: "고1", dupKey: `${id}글`, variantOfId: null, figureImageId: null, hasAnswer: true, ...o,
});
// 원래 문제 A(유형 T1), B(유형 T2)
const A = P("A", { dupKey: "x의 값 3을 구하시오 이차방정식 근의 합 문제입니다 길게 길게" });
const B = P("B", { typeCode: "T2", unit: "등비수열", dupKey: "등비수열 첫째항 2 공비 3 합을 구하시오 길게 길게 길게" });
const cands = [
  A, B,
  P("A-twin", { dupKey: "x의 값 5을 구하시오 이차방정식 근의 합 문제입니다 길게 길게" }),
  P("A-var", { variantOfId: "A" }),
  P("A-same1"), P("A-same2", { difficulty: "상" }),
  P("A-noans", { variantOfId: "A", hasAnswer: false }),
  P("B-twin", { typeCode: "T2", unit: "등비수열", dupKey: "등비수열 첫째항 4 공비 3 합을 구하시오 길게 길게 길게" }),
  P("seen", { variantOfId: "B" }),
];
const W = (answerId: string, problem: ClinicCandidate, wrongAt = 1) => ({ answerId, problem, wrongAt });

describe("오답 클리닉 문제 고르기", () => {
  it("쌍둥이·AI 변형 먼저, 모자라면 같은 유형. 정답 없는 문제·이미 푼 문제는 뺀다", () => {
    const g = planClinic([W("a1", A), W("b1", B)], cands, { perWrong: 3, seenIds: ["seen"] });
    expect(g[0].sourceId).toBe("A");
    expect(g[0].picks.map((p) => p.kind)).toEqual(["twin", "twin", "similar"]);
    expect(g[0].picks.map((p) => p.id)).not.toContain("A-noans");
    expect(g[0].picks.slice(0, 2).map((p) => p.id).sort()).toEqual(["A-twin", "A-var"]);
    expect(g[0].picks[2].id).toBe("A-same1"); // 같은 난이도 먼저
    expect(g[1].picks.map((p) => p.id)).toEqual(["B-twin"]); // seen 빠짐
    expect(g[1].short).toBe(2);
  });
  it("같은 문제를 여러 번 틀리면 한 묶음, 오답 id는 모두 기억", () => {
    const g = planClinic([W("a1", A, 1), W("a2", A, 5)], cands, { perWrong: 1, seenIds: [] });
    expect(g).toHaveLength(1);
    expect(g[0].answerIds).toEqual(["a1", "a2"]);
  });
  it("한 문제를 두 오답에 겹쳐 쓰지 않고, 틀린 원래 문제는 넣지 않는다", () => {
    const A2 = P("A2", { dupKey: "다른 문제 글 아주 다른 내용 길게 길게 길게 길게" });
    const g = planClinic([W("a1", A), W("x1", A2)], cands, { perWrong: 3, seenIds: [] });
    const ids = g.flatMap((x) => x.picks.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain("A");
    expect(ids).not.toContain("A2");
  });
  it("최대 문제 수를 넘지 않는다", () => {
    const g = planClinic([W("a1", A), W("b1", B)], cands, { perWrong: 3, seenIds: [], maxProblems: 2 });
    expect(g.flatMap((x) => x.picks)).toHaveLength(2);
  });
  it("개수는 1~3, 기간 계산", () => {
    expect(clampPerWrong(0)).toBe(1);
    expect(clampPerWrong(9)).toBe(3);
    expect(clampPerWrong("x")).toBe(2);
    const now = new Date("2026-12-09T00:00:00Z");
    expect(clinicSince("7", now)?.toISOString()).toBe("2026-12-02T00:00:00.000Z");
    expect(clinicSince("all", now)).toBeNull();
  });
  it("클리닉 표시 읽기·쓰기와 복습 완료 판단(그 오답의 문항을 모두 맞혀야)", () => {
    expect(readClinicRef(clinicRefText(["a1", "a1", "a2"]))).toEqual(["a1", "a2"]);
    expect(clinicRefText([])).toBeNull();
    expect(readClinicRef("깨짐")).toEqual([]);
    const items = [
      { id: "i1", clinicOf: clinicRefText(["a1"]) },
      { id: "i2", clinicOf: clinicRefText(["a1"]) },
      { id: "i3", clinicOf: clinicRefText(["b1", "b2"]) },
      { id: "i4", clinicOf: null },
    ];
    expect(clinicResolvedAnswerIds(items, new Set(["i1", "i3"])).sort()).toEqual(["b1", "b2"]);
    expect(clinicResolvedAnswerIds(items, new Set(["i1", "i2", "i3"])).sort()).toEqual(["a1", "b1", "b2"]);
  });
});
