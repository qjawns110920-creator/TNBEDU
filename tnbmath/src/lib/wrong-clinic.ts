// 오답 클리닉 학습지(원장님 결정 2026-12-09) — 순수 함수(브라우저·서버 공용)
// - 복습 안 한 오답(기간 안)을 모아, 오답마다 쌍둥이·AI 변형을 먼저, 모자라면 같은 유형·비슷한 난이도 문제로 1~3개 넣는다.
// - 그 학생이 이미 푼 문제, 정답이 없는 문제(채점 불가)는 넣지 않는다. 한 문제를 두 오답에 겹쳐 쓰지 않는다.
// - 같은 문제를 여러 번 틀렸으면 한 번만 넣고, 복습 완료 처리할 오답(answerIds)은 모두 기억한다.
import { twinPanel, type TwinTarget } from "@/lib/math-twin";

export const CLINIC_PERIODS = [
  { value: "7", label: "최근 1주" },
  { value: "14", label: "최근 2주" },
  { value: "30", label: "최근 1달" },
  { value: "all", label: "전체" },
] as const;
export type ClinicPeriod = (typeof CLINIC_PERIODS)[number]["value"];
export const DEFAULT_CLINIC_PERIOD: ClinicPeriod = "14";
export const DEFAULT_PER_WRONG = 2;
export const MAX_CLINIC_PROBLEMS = 60; // 한 클리닉 학습지 최대 문제 수

export function isClinicPeriod(v: unknown): v is ClinicPeriod {
  return CLINIC_PERIODS.some((p) => p.value === v);
}
export function clampPerWrong(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(3, Math.max(1, n)) : DEFAULT_PER_WRONG;
}
// 기간 → 이 시각 이후의 오답만(전체면 null)
export function clinicSince(period: ClinicPeriod, now = new Date()): Date | null {
  if (period === "all") return null;
  return new Date(now.getTime() - Number(period) * 24 * 60 * 60 * 1000);
}

export interface ClinicCandidate extends TwinTarget {
  hasAnswer: boolean; // 정답이 있어야 채점할 수 있다
}

export interface ClinicWrong {
  answerId: string; // 오답(Answer) id — 클리닉에서 다 맞히면 이 오답노트를 복습 완료로
  problem: TwinTarget; // 틀린 원래 문제
  wrongAt: number; // 틀린 때(정렬용, ms)
}

export interface ClinicGroup {
  sourceId: string; // 틀린 원래 문제
  answerIds: string[]; // 이 문제로 생긴 오답들
  picks: { id: string; kind: "twin" | "similar" }[];
  short: number; // 원하는 개수보다 모자란 수
}

// 같은 유형끼리 모이게(유형코드 순), 같은 유형 안에서는 먼저 틀린 것부터
function order(a: ClinicWrong, b: ClinicWrong): number {
  const ta = a.problem.typeCode ?? "~";
  const tb = b.problem.typeCode ?? "~";
  return ta < tb ? -1 : ta > tb ? 1 : a.wrongAt - b.wrongAt;
}

export function planClinic(
  wrongs: ClinicWrong[],
  candidates: ClinicCandidate[],
  opts: { perWrong: number; seenIds: Iterable<string>; maxProblems?: number }
): ClinicGroup[] {
  const per = clampPerWrong(opts.perWrong);
  const max = opts.maxProblems ?? MAX_CLINIC_PROBLEMS;
  // 같은 문제를 여러 번 틀렸으면 한 묶음으로
  const bySource = new Map<string, { w: ClinicWrong; answerIds: string[] }>();
  for (const w of [...wrongs].sort(order)) {
    const g = bySource.get(w.problem.id);
    if (g) g.answerIds.push(w.answerId);
    else bySource.set(w.problem.id, { w, answerIds: [w.answerId] });
  }
  const usable = candidates.filter((c) => c.hasAnswer);
  const used = new Set<string>([...opts.seenIds, ...bySource.keys()]);
  let total = 0;
  const groups: ClinicGroup[] = [];
  for (const { w, answerIds } of bySource.values()) {
    const room = Math.max(0, Math.min(per, max - total));
    const panel = twinPanel(w.problem, usable, { excludeIds: [...used], similarLimit: per });
    const picks: ClinicGroup["picks"] = [
      ...panel.twins.map((c) => ({ id: c.id, kind: "twin" as const })),
      ...panel.similar.map((c) => ({ id: c.id, kind: "similar" as const })),
    ].slice(0, room);
    for (const p of picks) used.add(p.id);
    total += picks.length;
    groups.push({ sourceId: w.problem.id, answerIds, picks, short: per - picks.length });
  }
  return groups;
}

// 학습지 문항에 적어 둘 "이 문항이 어느 오답의 클리닉인지"(JSON 글자) 읽기·쓰기
export function clinicRefText(answerIds: string[]): string | null {
  const ids = [...new Set(answerIds.filter((x) => typeof x === "string" && x))];
  return ids.length ? JSON.stringify(ids) : null;
}
export function readClinicRef(text: string | null | undefined): string[] {
  if (!text) return [];
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// 채점 뒤: 오답마다 그 오답의 클리닉 문항을 모두 맞혔으면 복습 완료할 오답 id
// items: 이 학습지 문항(클리닉 표시 포함), correct: 이번 제출에서 맞힌 문항 id
export function clinicResolvedAnswerIds(items: { id: string; clinicOf: string | null }[], correct: Set<string>): string[] {
  const all = new Map<string, boolean>(); // 오답 id → 지금까지 모두 맞혔는지
  for (const it of items) {
    for (const a of readClinicRef(it.clinicOf)) all.set(a, (all.get(a) ?? true) && correct.has(it.id));
  }
  return [...all.entries()].filter(([, ok]) => ok).map(([a]) => a);
}
