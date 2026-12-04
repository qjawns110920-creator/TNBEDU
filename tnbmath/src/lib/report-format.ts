// 학부모 리포트(주간·월간)의 형식·계산(브라우저에서도 쓰는 부분 — DB 없음)
// - 기간은 한국 시간 기준. 주간은 월요일 0시 ~ 다음 월요일 0시(2026-12-04 원장님 결정: 월~일).
// - 정답률은 문항 수 기준(맞힌 문항 / 푼 문항).
import { difficultyRank, normalizeDifficulty } from "@/lib/difficulty";

const KST = 9 * 3600_000;
const DAY = 24 * 3600_000;

export type PeriodKind = "week" | "month";
// key: 주간은 그 주 월요일 날짜("2026-11-30"), 월간은 "2026-12"
export interface Period {
  kind: PeriodKind;
  key: string;
}

// ─── 달 ───
// "2026-10" → 그 달 한국 시간 1일 0시 ~ 다음 달 1일 0시
export function monthRange(month: string): { start: Date; end: Date } {
  const [y, m] = month.split("-").map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1) - KST), end: new Date(Date.UTC(y, m, 1) - KST) };
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthOf(date: Date): string {
  const k = new Date(date.getTime() + KST);
  return `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function isValidMonth(month: unknown): month is string {
  return typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

// ─── 주(월~일) ───
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return ymd(new Date(Date.UTC(y, m - 1, d + n)));
};

// 이 시각이 속한 주의 월요일(한국 날짜)
export function weekOf(date: Date): string {
  const k = new Date(date.getTime() + KST);
  const dow = (k.getUTCDay() + 6) % 7; // 월=0 … 일=6
  return ymd(new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() - dow)));
}

export function weekRange(monday: string): { start: Date; end: Date } {
  const [y, m, d] = monday.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d) - KST);
  return { start, end: new Date(start.getTime() + 7 * DAY) };
}

export function shiftWeek(monday: string, delta: number): string {
  return addDays(monday, delta * 7);
}

export function isValidWeek(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return ymd(t) === v && t.getUTCDay() === 1; // 실제 있는 날짜이고 월요일
}

// ─── 기간 공통 ───
export function isValidPeriod(kind: unknown, key: unknown): boolean {
  return (kind === "week" && isValidWeek(key)) || (kind === "month" && isValidMonth(key));
}
export function periodRange(p: Period) {
  return p.kind === "week" ? weekRange(p.key) : monthRange(p.key);
}
export function shiftPeriod(p: Period, delta: number): Period {
  return { kind: p.kind, key: p.kind === "week" ? shiftWeek(p.key, delta) : shiftMonth(p.key, delta) };
}
export function periodOf(kind: PeriodKind, date: Date): Period {
  return { kind, key: kind === "week" ? weekOf(date) : monthOf(date) };
}
// 선생님 한마디를 기간에 묶는 표시("week:2026-11-30")
export function periodTag(p: Period): string {
  return `${p.kind}:${p.key}`;
}

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
// "2026년 12월" / "2026년 11/30~12/6"
export function periodLabel(p: Period): string {
  if (p.kind === "month") return `${p.key.slice(0, 4)}년 ${Number(p.key.slice(5))}월`;
  return `${p.key.slice(0, 4)}년 ${md(p.key)}~${md(addDays(p.key, 6))}`;
}
// 추이 그래프 아래 짧은 이름: "12월" / "11/30"
export function periodShortLabel(p: Period): string {
  return p.kind === "month" ? `${Number(p.key.slice(5))}월` : md(p.key);
}
export const PERIOD_WORD = {
  week: { cur: "이번 주", prev: "지난주", title: "주간 학습 리포트", file: "주간리포트", trend: "최근 6주" },
  month: { cur: "이번 달", prev: "지난달", title: "월간 학습 리포트", file: "월간리포트", trend: "최근 6개월" },
} as const;

const rate = (c: number, t: number) => (t > 0 ? Math.round((c / t) * 100) : null);

// 최근 n개 기간의 정답률(문항 기준), 답이 없으면 null
export function periodRates(
  answers: { isCorrect: boolean; submittedAt: Date }[],
  last: Period,
  n: number
): { key: string; label: string; rate: number | null; total: number }[] {
  const periods = Array.from({ length: n }, (_, i) => shiftPeriod(last, i - n + 1));
  const agg = new Map(periods.map((p) => [p.key, { c: 0, t: 0 }]));
  for (const a of answers) {
    const cur = agg.get(periodOf(last.kind, a.submittedAt).key);
    if (!cur) continue;
    cur.t++;
    if (a.isCorrect) cur.c++;
  }
  return periods.map((p) => {
    const g = agg.get(p.key)!;
    return { key: p.key, label: periodShortLabel(p), rate: rate(g.c, g.t), total: g.t };
  });
}

// ─── 단원·유형·난이도별 정답률 ───
export interface RateGroup {
  name: string;
  correct: number;
  total: number;
  rate: number; // 0~100
}


// 묶음별 정답률. key가 없으면 fallback 묶음(fallback도 없으면 뺀다)
export function rateGroups(rows: { key: string | null; ok: boolean }[], fallback: string | null = null): RateGroup[] {
  const map = new Map<string, { correct: number; total: number }>();
  for (const r of rows) {
    const k = r.key ?? fallback;
    if (!k) continue;
    const g = map.get(k) ?? { correct: 0, total: 0 };
    g.total++;
    if (r.ok) g.correct++;
    map.set(k, g);
  }
  return [...map.entries()].map(([name, g]) => ({ name, ...g, rate: Math.round((g.correct / g.total) * 100) }));
}

export interface AnswerFacts {
  isCorrect: boolean;
  unit: string | null;
  type: string | null;
  difficulty: string | null;
}

// 한 기간 답들의 수학 분석: 단원(낮은 순)·유형(낮은 순)·난이도(하→최상, 예전 "킬러"는 최상), 보완·강점 단원, 자주 틀린 유형 3개
export function analyzeAnswers(answers: AnswerFacts[]) {
  const byRate = (a: RateGroup, b: RateGroup) => a.rate - b.rate || b.total - a.total;
  const units = rateGroups(answers.map((a) => ({ key: a.unit, ok: a.isCorrect })), "단원 미지정").sort(byRate);
  const types = rateGroups(answers.map((a) => ({ key: a.type, ok: a.isCorrect }))).sort(byRate);
  const difficulties = rateGroups(answers.map((a) => ({ key: normalizeDifficulty(a.difficulty) ?? a.difficulty, ok: a.isCorrect }))).sort(
    (a, b) => difficultyRank(a.name) - difficultyRank(b.name)
  );
  // 2문항 이상 푼 단원만 판단(1문항으로 약하다·강하다 하지 않는다)
  const judged = units.filter((u) => u.total >= 2 && u.name !== "단원 미지정");
  return {
    units,
    types,
    difficulties,
    weak: judged.filter((u) => u.rate < 60),
    strong: judged.filter((u) => u.rate >= 80).sort((a, b) => b.rate - a.rate),
    // 틀린 문항이 많은 유형 순(같으면 많이 푼 쪽)
    frequentWrong: types
      .map((t) => ({ name: t.name, wrong: t.total - t.correct, total: t.total }))
      .filter((t) => t.wrong > 0)
      .sort((a, b) => b.wrong - a.wrong || b.total - a.total)
      .slice(0, 3),
  };
}

export interface StudentReport {
  period: Period;
  student: { id: string; name: string; grade: string; classes: string[] };
  assignments: {
    assigned: number;
    submitted: number;
    rate: number | null;
    list: { title: string; dueAt: string | null; submitted: boolean; score: number | null; totalPoints: number | null }[];
  };
  // reviewing: 선생님 확인을 기다리는 답 수(그동안 틀림으로 셈)
  accuracy: { rate: number | null; correct: number; total: number; prevRate: number | null; reviewing: number };
  trend: { key: string; label: string; rate: number | null; total: number }[];
  units: RateGroup[];
  types: RateGroup[];
  difficulties: RateGroup[];
  weak: RateGroup[];
  strong: RateGroup[];
  frequentWrong: { name: string; wrong: number; total: number }[];
  videos: { assigned: number; completed: number; watchedThisPeriod: number };
  wrongNotes: { created: number; resolved: number };
  comments: string[];
}

// 반 전체 CSV(엑셀에서 한글이 깨지지 않게 BOM)
export function reportsToCsv(reports: StudentReport[]): string {
  const head = [
    "이름", "학년", "반", "기간", "과제 배정", "과제 제출", "제출률(%)", "정답률(%)", "직전 정답률(%)",
    "보완할 단원", "잘하는 단원", "자주 틀린 유형", "영상 완료/배정", "새 오답", "복습 완료", "선생님 한마디",
  ];
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = reports.map((r) => [
    r.student.name,
    r.student.grade,
    r.student.classes.join(" / "),
    periodLabel(r.period),
    r.assignments.assigned,
    r.assignments.submitted,
    r.assignments.rate ?? "",
    r.accuracy.rate ?? "",
    r.accuracy.prevRate ?? "",
    r.weak.map((a) => `${a.name} ${a.rate}%`).join(" · "),
    r.strong.map((a) => `${a.name} ${a.rate}%`).join(" · "),
    r.frequentWrong.map((t) => `${t.name}(${t.wrong}/${t.total})`).join(" · "),
    `${r.videos.completed}/${r.videos.assigned}`,
    r.wrongNotes.created,
    r.wrongNotes.resolved,
    r.comments.join(" / "),
  ]);
  return "﻿" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

// ─── 선생님 화면: 주의가 필요한 학생 ───
// 숙제를 안 냈거나, 정답률이 직전 기간보다 15%p 이상 떨어졌거나, 정답률이 50% 미만이면 표시한다.
export const ATTENTION_DROP = 15;
export const ATTENTION_LOW = 50;
export function attentionFlags(r: Pick<StudentReport, "assignments" | "accuracy">, prevWord = "직전"): string[] {
  const flags: string[] = [];
  const missing = r.assignments.assigned - r.assignments.submitted;
  if (missing > 0) flags.push(`미제출 ${missing}개`);
  const { rate, prevRate } = r.accuracy;
  if (rate != null && prevRate != null && prevRate - rate >= ATTENTION_DROP) flags.push(`정답률 ${prevWord}보다 ${prevRate - rate}%p 떨어짐`);
  else if (rate != null && rate < ATTENTION_LOW) flags.push(`정답률 ${rate}%`);
  return flags;
}

// 주의 표시가 많은 학생부터, 같으면 이름 순
export function sortByAttention<T extends { report: StudentReport; flags: string[] }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.flags.length - a.flags.length || a.report.student.name.localeCompare(b.report.student.name, "ko"));
}
