// 학습지 목록의 분류·요약 줄·학년 묶음(브라우저에서도 쓰는 순수 함수 — DB 없음)
// 요약 줄 예: "15문제 | 중 | 닮은 도형 ~ 삼각형의 무게중심"

import { DIFFICULTIES, difficultyRank } from "@/lib/difficulty";

// 분류(2026-12-04 원장님 결정: 정해진 목록에서 고르기)
export const WORKSHEET_CATEGORIES = ["내신대비", "연습문제", "모의고사", "수능", "테스트", "숙제"] as const;
export type WorksheetCategory = (typeof WORKSHEET_CATEGORIES)[number];
export function isCategory(v: unknown): v is WorksheetCategory {
  return typeof v === "string" && (WORKSHEET_CATEGORIES as readonly string[]).includes(v);
}

// 휴지통에 머무는 날 수(지나면 완전히 지움)
export const TRASH_DAYS = 30;

// 학년 묶음 버튼: 초·중·고 (학년 "중2" → "중")
export type SchoolLevel = "초" | "중" | "고";
export function schoolLevelOf(grade: string | null | undefined): SchoolLevel | null {
  const c = grade?.trim()[0];
  return c === "초" || c === "중" || c === "고" ? c : null;
}


export interface SummaryProblem {
  difficulty: string | null;
  typeCode: string | null; // 유형코드: 교육과정 순서대로 정렬된다(M1-1-01-07)
  unitName: string | null; // 유형코드표의 단원 이름(없으면 문제의 단원 칸)
}

// 난이도: 모두 같으면 그 하나, 섞여 있으면 "하~상"
export function difficultyLabel(problems: SummaryProblem[]): string | null {
  const idx = problems.map((p) => difficultyRank(p.difficulty)).filter((i) => i < 99);
  if (idx.length === 0) return null;
  const lo = Math.min(...idx);
  const hi = Math.max(...idx);
  return lo === hi ? DIFFICULTIES[lo] : `${DIFFICULTIES[lo]}~${DIFFICULTIES[hi]}`;
}

// 단원 범위: 유형코드 순서로 첫 단원 ~ 마지막 단원(유형코드가 없으면 담은 순서대로)
export function unitRange(problems: SummaryProblem[]): string | null {
  const withUnit = problems.filter((p) => p.unitName);
  if (withUnit.length === 0) return null;
  const coded = withUnit.filter((p) => p.typeCode).sort((a, b) => a.typeCode!.localeCompare(b.typeCode!, "en", { numeric: true }));
  const list = coded.length ? coded : withUnit;
  const first = list[0].unitName!;
  const last = list[list.length - 1].unitName!;
  return first === last ? first : `${first} ~ ${last}`;
}

export function worksheetSummary(itemCount: number, problems: SummaryProblem[]): string {
  return [`${itemCount}문제`, difficultyLabel(problems), unitRange(problems)].filter(Boolean).join(" | ");
}

// "26.12.04" (한국 날짜)
export function shortDate(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return `${String(d.getUTCFullYear()).slice(2)}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;
}

// 휴지통에서 완전히 지워지기까지 남은 날
export function daysLeftInTrash(deletedAt: string | Date, now = new Date()): number {
  const end = new Date(deletedAt).getTime() + TRASH_DAYS * 24 * 3600_000;
  return Math.max(0, Math.ceil((end - now.getTime()) / (24 * 3600_000)));
}
