// 입학테스트 공통 규칙(순수 함수 위주 — 테스트하기 쉽게 DB를 쓰지 않는다)
// - 학원에서만 응시: 선생님이 만든 1회용 코드로 /p/코드 화면에서 푼다. 코드는 3시간 뒤, 또는 제출하면 못 쓴다.
// - 채점은 숙제와 같은 규칙(객관식 번호, 주관식 값 비교, 애매하면 선생님 확인).
// - 등록하지 않은 응시자의 이름·연락처는 6개월(183일) 뒤 지운다(2026-12-04 원장님 결정).
import { randomInt } from "node:crypto";
import { isAnswerCorrect } from "@/lib/grading";
import { gradeFreeAnswer } from "@/lib/math-answer";

export const CODE_TTL_MS = 3 * 60 * 60 * 1000;
export const PII_RETENTION_DAYS = 183;

// 헷갈리는 글자(0/O, 1/I/L)를 뺀 32글자 × 8자리 ≈ 1조 가지
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newAccessCode(): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

// 주소에 적힌 코드를 표준 모양으로(소문자·빈칸·하이픈 허용)
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function codeUsable(
  p: { status: string; accessCode: string | null; codeExpiresAt: Date | null },
  now: Date
): boolean {
  return p.status !== "submitted" && !!p.accessCode && !!p.codeExpiresAt && p.codeExpiresAt.getTime() > now.getTime();
}

export interface PlacementItemMeta {
  id: string; // WorksheetItem.id
  number: number;
  answer: string;
  points: number;
  choicesCount: number | null;
}

export interface PlacementAnswerRow {
  worksheetItemId: string;
  selected: string;
  isCorrect: boolean;
  points: number;
  needsReview: boolean;
  feedback: string | null;
  timeSpentMs: number | null;
}

// 답을 채점한다. 비운 답은 틀림. 주관식에서 판단할 수 없는 답은 0점 + 선생님 확인
export function gradePlacement(
  items: PlacementItemMeta[],
  answers: Map<string, { selected: string; timeSpentMs?: number | null }>
): { rows: PlacementAnswerRow[]; score: number; totalPoints: number; correctCount: number } {
  let score = 0;
  let totalPoints = 0;
  let correctCount = 0;
  const rows = items.map((it) => {
    const a = answers.get(it.id);
    const selected = (a?.selected ?? "").trim().slice(0, 200);
    totalPoints += it.points;
    const grade = !selected
      ? "wrong"
      : it.choicesCount != null
        ? isAnswerCorrect(selected, it.answer)
          ? "correct"
          : "wrong"
        : gradeFreeAnswer(selected, it.answer);
    const isCorrect = grade === "correct";
    if (isCorrect) {
      score += it.points;
      correctCount++;
    }
    const t = a?.timeSpentMs;
    return {
      worksheetItemId: it.id,
      selected,
      isCorrect,
      points: isCorrect ? it.points : 0,
      needsReview: grade === "review",
      feedback: grade === "review" ? "선생님 확인 필요" : null,
      timeSpentMs: typeof t === "number" && Number.isFinite(t) && t >= 0 ? Math.min(Math.round(t), 6 * 60 * 60 * 1000) : null,
    };
  });
  return { rows, score, totalPoints, correctCount };
}

// 응시자 정보 검사(태블릿에서 학생이 적는 칸). 잘못이면 오류 문장
export function validateProfile(p: {
  name?: unknown;
  grade?: unknown;
  school?: unknown;
  parentPhone?: unknown;
  consent?: unknown;
}): { name: string; grade: string; school: string | null; parentPhone: string } | string {
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const name = str(p.name, 30);
  const grade = str(p.grade, 10);
  const school = str(p.school, 40) || null;
  const parentPhone = str(p.parentPhone, 20).replace(/[^\d-]/g, "");
  if (!name) return "이름을 적어 주세요";
  if (!grade) return "학년을 골라 주세요";
  if (parentPhone.replace(/-/g, "").length < 9) return "학부모 연락처를 확인해 주세요";
  if (p.consent !== true) return "개인정보 수집·이용에 동의해야 응시할 수 있어요";
  return { name, grade, school, parentPhone };
}

// 보관 기간이 지나 이름·연락처를 지울 대상인지(학생으로 등록한 응시자는 지우지 않는다)
export function piiExpired(
  p: { createdAt: Date; studentId: string | null; piiDeletedAt: Date | null },
  now: Date,
  days = PII_RETENTION_DAYS
): boolean {
  if (p.studentId || p.piiDeletedAt) return false;
  return now.getTime() - p.createdAt.getTime() > days * 24 * 60 * 60 * 1000;
}

export { CONSENT_TEXT } from "@/lib/placement-consent";

// ─── 결과 분석(4-4): 단원·유형·난이도별 정답률 ───
export interface AnalysisRow {
  number: number;
  isCorrect: boolean;
  needsReview: boolean;
  points: number;
  maxPoints: number;
  unit: string | null;
  type: string | null;
  difficulty: string | null;
  timeSpentMs: number | null;
}

export interface AnalysisGroup {
  key: string;
  correct: number;
  total: number;
  rate: number; // 정답률(%) = 맞힌 문항 수 / 문항 수
  numbers: number[]; // 이 묶음의 문항 번호
}

const DIFF_ORDER = ["하", "중", "상", "킬러"];

function group(rows: AnalysisRow[], keyOf: (r: AnalysisRow) => string | null, fallback: string | null): AnalysisGroup[] {
  const map = new Map<string, AnalysisGroup>();
  for (const r of rows) {
    const key = keyOf(r) ?? fallback;
    if (!key) continue;
    const g = map.get(key) ?? { key, correct: 0, total: 0, rate: 0, numbers: [] };
    g.total++;
    if (r.isCorrect) g.correct++;
    g.numbers.push(r.number);
    map.set(key, g);
  }
  return [...map.values()].map((g) => ({ ...g, rate: Math.round((g.correct / g.total) * 100) }));
}

export function analyzePlacement(rows: AnalysisRow[]) {
  const score = rows.reduce((n, r) => n + r.points, 0);
  const maxScore = rows.reduce((n, r) => n + r.maxPoints, 0);
  const correct = rows.filter((r) => r.isCorrect).length;
  const times = rows.map((r) => r.timeSpentMs).filter((t): t is number => t != null);
  const byUnit = group(rows, (r) => r.unit, "단원 미지정");
  const byType = group(rows, (r) => r.type, null).sort((a, b) => a.rate - b.rate || b.total - a.total);
  const byDifficulty = group(rows, (r) => r.difficulty, "난이도 미지정").sort(
    (a, b) => (DIFF_ORDER.indexOf(a.key) + 1 || 99) - (DIFF_ORDER.indexOf(b.key) + 1 || 99)
  );
  return {
    score,
    maxScore,
    scoreRate: maxScore ? Math.round((score / maxScore) * 100) : 0,
    correct,
    total: rows.length,
    reviewing: rows.filter((r) => r.needsReview).length,
    totalTimeMs: times.length ? times.reduce((a, b) => a + b, 0) : null,
    byUnit,
    byType,
    byDifficulty,
    // 보완이 필요한 단원: 정답률 60% 미만, 낮은 순(상담 때 먼저 짚을 곳)
    weakUnits: byUnit.filter((g) => g.rate < 60 && g.key !== "단원 미지정").sort((a, b) => a.rate - b.rate).map((g) => g.key),
  };
}
