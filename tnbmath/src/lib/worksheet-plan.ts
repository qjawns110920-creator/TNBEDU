// 학습지 만들기 1단계(범위·조건) 요청 정리 — 브라우저·서버 공용 순수 함수
import { isDifficulty, normalizeDifficulty, type Difficulty } from "@/lib/difficulty";

export const PLAN_MAX = 100; // 한 번에 고를 수 있는 문제 수
export const PLAN_QUICK_COUNTS = [10, 20, 30, 50] as const;
export type PlanFormat = "all" | "choice" | "free";
export type PlanSource = "all" | "no-past" | "past-only";
export const FORMAT_LABEL: Record<PlanFormat, string> = { all: "전체", choice: "객관식", free: "주관식" };
export const SOURCE_LABEL: Record<PlanSource, string> = { all: "기출 포함", "no-past": "기출 제외", "past-only": "기출만" };

export interface PlanBody {
  typeCodes: string[];
  count: number;
  difficulties: Difficulty[];
  format: PlanFormat;
  source: PlanSource;
  excludeClassId: string | null;
  excludeIds: string[];
}

export function parsePlanBody(b: unknown): PlanBody | { error: string } {
  if (!b || typeof b !== "object") return { error: "잘못된 요청" };
  const o = b as Record<string, unknown>;
  const strs = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, max) : []);
  const count = Math.floor(Number(o.count));
  if (!Number.isFinite(count) || count < 1) return { error: "문제 수를 1 이상으로 정해 주세요" };
  if (count > PLAN_MAX) return { error: `한 번에 ${PLAN_MAX}문제까지 만들 수 있어요` };
  const format: PlanFormat = o.format === "choice" || o.format === "free" ? o.format : "all";
  const source: PlanSource = o.source === "no-past" || o.source === "past-only" ? o.source : "all";
  return {
    typeCodes: [...new Set(strs(o.typeCodes, 1000))],
    count,
    difficulties: [...new Set(strs(o.difficulties, 10).filter(isDifficulty))],
    format,
    source,
    excludeClassId: typeof o.excludeClassId === "string" && o.excludeClassId ? o.excludeClassId : null,
    excludeIds: strs(o.excludeIds, 500),
  };
}

// 조건을 하나씩 적용하며 남는 문제 수(문제가 모자랄 때 "어느 조건에서 줄었는지" 보여 주기)
export interface FunnelRow {
  sourceType: string | null;
  difficulty: string | null;
  isChoice: boolean;
  excluded: boolean; // 반이 받은 문제·이미 담은 문제
}
export interface FunnelStep {
  label: string;
  count: number;
}
export function planFunnel(rows: FunnelRow[], plan: Pick<PlanBody, "source" | "format" | "difficulties" | "excludeClassId">): FunnelStep[] {
  const steps: FunnelStep[] = [{ label: "고른 유형의 문제", count: rows.length }];
  let left = rows;
  if (plan.source !== "all") {
    left = left.filter((r) => (plan.source === "past-only" ? r.sourceType === "기출" : r.sourceType !== "기출"));
    steps.push({ label: `출처: ${SOURCE_LABEL[plan.source]}`, count: left.length });
  }
  if (plan.format !== "all") {
    left = left.filter((r) => (plan.format === "choice" ? r.isChoice : !r.isChoice));
    steps.push({ label: `형식: ${FORMAT_LABEL[plan.format]}`, count: left.length });
  }
  if (plan.difficulties.length) {
    const blank = left.filter((r) => !normalizeDifficulty(r.difficulty)).length;
    left = left.filter((r) => plan.difficulties.includes(normalizeDifficulty(r.difficulty) as Difficulty));
    steps.push({ label: `난이도: ${plan.difficulties.join("·")}${blank ? `(난이도가 비어 있는 ${blank}문제는 빠짐)` : ""}`, count: left.length });
  }
  if (left.some((r) => r.excluded)) {
    left = left.filter((r) => !r.excluded);
    steps.push({ label: plan.excludeClassId ? "반이 받은 문제·담은 문제 빼기" : "이미 담은 문제 빼기", count: left.length });
  }
  return steps;
}

// "고른 유형 24 → 난이도: 중하 0"처럼 처음 0이 된(또는 마지막) 단계까지 한 줄로
export function funnelText(steps: FunnelStep[]): string {
  const zero = steps.findIndex((s) => s.count === 0);
  const upto = zero >= 0 ? steps.slice(0, zero + 1) : steps;
  return upto.map((s) => `${s.label} ${s.count}개`).join(" → ");
}
