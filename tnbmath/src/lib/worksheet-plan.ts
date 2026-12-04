// 학습지 만들기 1단계(범위·조건) 요청 정리 — 브라우저·서버 공용 순수 함수
import { isDifficulty, type Difficulty } from "@/lib/difficulty";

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
