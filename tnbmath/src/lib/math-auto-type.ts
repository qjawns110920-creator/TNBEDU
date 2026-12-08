// AI가 문제은행 문제에 유형코드를 붙이는 일 중 '순수 로직'(후보 고르기·글 만들기·답 검사).
// AI 호출은 src/lib/claude.ts 의 classifyMathTypes, 저장은 /api/math-problems/auto-type
import { MATH_TYPES } from "@/lib/math-types";
import { matchUnits } from "@/lib/math-unit-grade";

export interface TypeCandidate {
  code: string;
  label: string; // "공통수학2 · 3. 유리함수와 무리함수 · [영역] 유형 이름"
}
export interface AutoTypeProblem {
  id: string;
  grade: string | null;
  unit: string | null;
  problemLatex: string;
}

// "고1", "고등 1학년", "중2-1" → 고1/중2. 모르면 null
export function normalizeGrade(g: string | null | undefined): string | null {
  const m = (g ?? "").match(/([초중고])[^0-9]*(\d)/);
  return m ? `${m[1]}${m[2]}` : null;
}

function allCandidates(): (TypeCandidate & { grade: string })[] {
  const out: (TypeCandidate & { grade: string })[] = [];
  for (const c of MATH_TYPES.courses)
    for (const u of c.units)
      for (const t of u.types) out.push({ code: t.code, grade: c.grade, label: `${c.name} · ${u.no}. ${u.name} · [${t.area}] ${t.name}` });
  return out;
}

// 글자 두 개씩 묶어 얼마나 겹치는지(학년을 모를 때 후보를 줄이는 데만 쓴다)
function bigrams(s: string): Set<string> {
  const t = s.replace(/\s+/g, "");
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}
export function similarity(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / Math.min(A.size, B.size);
}

// 학년을 알면 그 학년 과정 전체, 모르면 단원 이름·문제와 글자가 많이 겹치는 유형 limit개
export function candidatesFor(grade: string | null, hint: string, limit = 150): TypeCandidate[] {
  const all = allCandidates();
  const g = normalizeGrade(grade);
  const byGrade = g ? all.filter((c) => c.grade === g) : [];
  const pool = byGrade.length
    ? byGrade
    : all
        .map((c) => ({ c, s: similarity(hint, c.label) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, limit)
        .map((x) => x.c);
  return pool.map(({ code, label }) => ({ code, label }));
}

// 유형 후보를 고를 학년: 저장된 학년에 그 단원이 있으면 그 학년. 저장된 학년엔 없는데 단원이 한 학년에만 있으면
// 단원의 학년(예: 학년 칸이 '고1'로 잘못 저장된 중2 '도형의 닮음' 문제 → 중2 유형에서 고른다). 모르면 저장된 학년
export function typeGradeFor(p: Pick<AutoTypeProblem, "grade" | "unit">): string | null {
  const g = normalizeGrade(p.grade);
  const grades = [...new Set(matchUnits(p.unit).map((h) => h.grade))];
  if (g && (grades.includes(g) || !grades.length)) return g;
  if (grades.length === 1) return grades[0];
  return g;
}

export function autoTypeSystem(cands: TypeCandidate[]): string {
  return `너는 한국 수학 문제를 유형코드표에 따라 분류하는 선생님이다.
아래 '유형 목록'에서 각 문제에 가장 잘 맞는 유형 코드를 하나씩 고른다.
- 문제 내용(무엇을 묻는지)을 가장 중요하게 보고, '단원 이름'은 참고만 한다.
- 반드시 목록에 있는 코드만 쓴다. 정말 맞는 것이 없으면 code를 null로 둔다.
- 답은 JSON만: {"items":[{"id":"문제 id","code":"코드 또는 null"}]}

유형 목록(코드 | 과정 · 단원 · [영역] 유형):
${cands.map((c) => `${c.code} | ${c.label}`).join("\n")}`;
}

export function autoTypeUser(problems: AutoTypeProblem[]): string {
  return problems
    .map((p) => `[id: ${p.id}]\n단원 이름: ${p.unit ?? "(없음)"}\n문제: ${p.problemLatex.slice(0, 700)}`)
    .join("\n\n");
}

// AI 답에서 목록에 있는 코드만 받아들인다
export function readAutoTypeAnswer(raw: unknown, ids: string[], allowed: Set<string>): Map<string, string> {
  const out = new Map<string, string>();
  const items = (raw as { items?: unknown })?.items;
  if (!Array.isArray(items)) return out;
  const want = new Set(ids);
  for (const it of items) {
    const id = typeof it?.id === "string" ? it.id.trim() : "";
    const code = typeof it?.code === "string" ? it.code.trim() : "";
    if (want.has(id) && allowed.has(code)) out.set(id, code);
  }
  return out;
}
