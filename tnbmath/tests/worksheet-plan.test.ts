import { describe, expect, it } from "vitest";
import { pickByPlan, type PlanCandidate } from "@/lib/worksheet-compose";

const c = (id: string, typeCode: string, difficulty: string, dupKey: string | null = null): PlanCandidate => ({ id, typeCode, difficulty, dupKey });
const rand = () => 0.42;

describe("범위·조건으로 고르기", () => {
  const pool = [
    ...["1", "2", "3", "4", "5", "6"].map((n) => c(`a${n}`, "HC1-01-02", n < "4" ? "하" : "상")),
    c("b1", "HC1-01-10", "중"),
    c("b2", "HC1-01-10", "중"),
    c("c1", "HC1-02-01", "중하"),
  ];
  it("고른 유형마다 고르게 나눈다(모자란 유형 몫은 다른 유형으로)", () => {
    const r = pickByPlan(pool, { count: 6, typeCodes: ["HC1-01-02", "HC1-01-10", "HC1-02-01"] }, rand);
    expect(r.ids).toHaveLength(6);
    expect(r.perType).toEqual({ "HC1-01-02": 3, "HC1-01-10": 2, "HC1-02-01": 1 });
    expect(r.shortage).toEqual({});
  });
  it("결과는 유형코드 순(02가 10보다 앞), 같은 유형은 쉬운 것부터", () => {
    const r = pickByPlan(pool, { count: 9, typeCodes: [] }, rand);
    const types = r.ids.map((id) => pool.find((p) => p.id === id)!.typeCode);
    expect(types).toEqual([...types].sort((a, b) => a!.localeCompare(b!, "en", { numeric: true })));
    const a = r.ids.filter((id) => id.startsWith("a")).map((id) => pool.find((p) => p.id === id)!.difficulty);
    expect(a).toEqual(["하", "하", "하", "상", "상", "상"]);
  });
  it("고른 난이도만, 고르게 섞기", () => {
    const r = pickByPlan(pool, { count: 4, typeCodes: ["HC1-01-02"], difficulties: ["하", "상"] }, rand);
    const ds = r.ids.map((id) => pool.find((p) => p.id === id)!.difficulty);
    expect(ds.filter((d) => d === "하")).toHaveLength(2);
    expect(ds.filter((d) => d === "상")).toHaveLength(2);
    expect(pickByPlan(pool, { count: 3, typeCodes: [], difficulties: ["중"] }, rand).shortage).toEqual({ 전체: 1 });
  });
  it("예전 '킬러'는 최상으로 골라진다", () => {
    const r = pickByPlan([c("k", "X", "킬러"), c("m", "X", "중")], { count: 2, typeCodes: [], difficulties: ["최상"] }, rand);
    expect(r.ids).toEqual(["k"]);
  });
  it("뺄 문제·같은 문제(비교 글자)는 안 고른다", () => {
    const dup = [c("x1", "T", "중", "k1"), c("x2", "T", "중", "k1"), c("x3", "T", "중", "k2"), c("x4", "T", "중", "k3")];
    const r = pickByPlan(dup, { count: 4, typeCodes: [], excludeIds: ["x3"], excludeKeys: ["k3"] }, rand);
    expect(r.ids).toHaveLength(1);
    expect(r.shortage).toEqual({ 전체: 3 });
  });
});

import { parsePlanBody } from "@/lib/worksheet-plan";
describe("1단계 요청 정리", () => {
  it("문제 수 1~100, 모르는 난이도·형식은 버린다", () => {
    expect(parsePlanBody({ count: 0 })).toEqual({ error: "문제 수를 1 이상으로 정해 주세요" });
    expect(parsePlanBody({ count: 101 })).toEqual({ error: "한 번에 100문제까지 만들 수 있어요" });
    const p = parsePlanBody({ count: 20, typeCodes: ["A", "A", 3], difficulties: ["중하", "킬러", "x"], format: "choice", source: "weird" });
    expect(p).toEqual({ typeCodes: ["A"], count: 20, difficulties: ["중하"], format: "choice", source: "all", excludeClassId: null, excludeIds: [] });
  });
});
