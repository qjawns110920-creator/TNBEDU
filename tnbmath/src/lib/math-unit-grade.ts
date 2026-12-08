// 단원 이름 → 학년·과정 찾기(서버 전용: 유형코드표가 커서 화면에서는 불러오지 않는다).
// 문제를 올릴 때 학년을 자동으로 정하고, 선생님이 고른 학년과 다르면 알려 주고,
// 유형을 붙일 때 후보를 맞는 학년·단원으로 좁히고, 이미 저장된 문제의 학년·유형이 맞는지 점검하는 데 쓴다.
import { MATH_TYPES } from "@/lib/math-types";

export const GRADE_LIST = ["초1", "초2", "초3", "초4", "초5", "초6", "중1", "중2", "중3", "고1", "고2", "고3"];

export interface UnitHit {
  grade: string;
  course: string; // 과정 짧은 이름(중2-2, 공통수학1)
  unitCode: string;
  unitName: string;
}

// "3. 도형의 닮음", "Ⅱ-1 도형의 닮음 (2)" → "도형의닮음"
function norm(s: string): string {
  return s
    .replace(/\(.*?\)/g, "")
    .replace(/^[\sⅠ-Ⅻ0-9.\-·:]+/, "")
    .replace(/[\s·,.]/g, "")
    .trim();
}

function bigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
}
function sim(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return (2 * n) / (A.size + B.size);
}

const ALL_UNITS: UnitHit[] = MATH_TYPES.courses.flatMap((c) =>
  c.units.map((u) => ({ grade: c.grade, course: c.name, unitCode: u.code, unitName: u.name }))
);

// 단원 이름과 맞는 유형코드표 단원들(같은 이름이 여러 과정에 있으면 모두). 못 찾으면 []
export function matchUnits(unit: string | null | undefined): UnitHit[] {
  const u = norm(unit ?? "");
  if (u.length < 2) return [];
  const exact = ALL_UNITS.filter((x) => norm(x.unitName) === u);
  if (exact.length) return exact;
  // 한쪽이 다른 쪽을 품으면("닮음" ⊂ "도형의닮음", "삼각형의닮음조건" ⊃ "닮음"은 3글자 이상만)
  const contain = ALL_UNITS.filter((x) => {
    const n = norm(x.unitName);
    return (u.length >= 3 && n.includes(u)) || (n.length >= 3 && u.includes(n));
  });
  if (contain.length) return contain;
  let best = 0;
  let hits: UnitHit[] = [];
  for (const x of ALL_UNITS) {
    const s = sim(u, norm(x.unitName));
    if (s > best + 1e-9) {
      best = s;
      hits = [x];
    } else if (Math.abs(s - best) < 1e-9) hits.push(x);
  }
  if (best >= 0.6) return hits;
  // 핵심 낱말: 단원 이름을 "의·과·와·띄어쓰기"로 나눈 2글자 이상 낱말이 들어 있으면("닮음의 활용" → 도형의 닮음).
  // 흔한 낱말이면 여러 학년이 나와 gradeFromUnit이 학년을 정하지 않는다.
  return ALL_UNITS.filter((x) =>
    x.unitName
      .split(/[\s,]+|의|과|와/)
      .map(norm)
      .some((w) => w.length >= 2 && u.includes(w))
  );
}

export const validGrade = (g: unknown): string | null => (typeof g === "string" && GRADE_LIST.includes(g.trim()) ? g.trim() : null);

// 단원 이름(+ AI가 본 학년)으로 학년 정하기. 단원이 한 학년에만 있으면 그 학년,
// 여러 학년에 있으면 AI가 본 학년이 그중 하나일 때 그 학년, 단원을 못 찾으면 AI가 본 학년. 모르면 null
export function gradeFromUnit(unit: string | null | undefined, aiGrade?: string | null): string | null {
  const ai = validGrade(aiGrade);
  const grades = [...new Set(matchUnits(unit).map((h) => h.grade))];
  if (grades.length === 1) return grades[0];
  if (grades.length > 1) return ai && grades.includes(ai) ? ai : null;
  return ai;
}

// 유형코드 → 그 과정의 학년·단원
export function typeInfo(code: string | null | undefined): { grade: string; course: string; unitCode: string; unitName: string } | null {
  if (!code) return null;
  for (const c of MATH_TYPES.courses)
    for (const u of c.units) if (code.startsWith(u.code + "-") && u.types.some((t) => t.code === code)) return { grade: c.grade, course: c.name, unitCode: u.code, unitName: u.name };
  return null;
}

// AI 문제 인식에 줄 단원 이름표(과정별 한 줄)
export function unitListForPrompt(): string {
  return MATH_TYPES.courses.map((c) => `${c.grade} ${c.name}: ${c.units.map((u) => u.name).join(" / ")}`).join("\n");
}

// 이미 저장된 문제의 학년·유형이 단원과 맞는지 점검. 맞으면 null.
// grade: 바꿀 학년, clearType: 유형을 지우고 AI로 다시 붙여야 하나, reasons: 화면에 보일 이유
export interface GradeFix {
  grade: string;
  clearType: boolean;
  reasons: string[];
}
export function checkGradeType(p: { grade: string | null; unit: string | null; typeCode: string | null }): GradeFix | null {
  const hits = matchUnits(p.unit);
  const unitGrades = [...new Set(hits.map((h) => h.grade))];
  const grade = (p.grade ?? "").trim();
  // 단원이 한 학년에만 있으면 그 학년이 맞다. 여러 학년이면 지금 학년이 그중 하나일 때만 그대로
  const want = unitGrades.length === 1 ? unitGrades[0] : unitGrades.includes(grade) ? grade : null;
  const reasons: string[] = [];
  const target = want ?? grade;
  if (want && want !== grade) reasons.push(`학년이 단원과 다름(${grade || "없음"} → ${want})`);
  let clearType = false;
  const t = typeInfo(p.typeCode);
  if (t && target && t.grade !== target) {
    clearType = true;
    reasons.push(`유형이 다른 학년(${t.course} · ${t.unitName})`);
  } else if (t && hits.length && !hits.some((h) => h.unitCode === t.unitCode)) {
    clearType = true;
    reasons.push(`유형이 다른 단원(${t.course} · ${t.unitName})`);
  }
  if (!reasons.length || !target) return null;
  return { grade: target, clearType, reasons };
}
