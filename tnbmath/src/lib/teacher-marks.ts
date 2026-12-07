// 선생님 터치 채점(문항마다 O / X / 취소)의 순수 계산.
// 답 기록(Answer)이 없거나 needsReview(확인 전)면 아직 채점 안 한 문항으로 본다.

export type Mark = "O" | "X" | null;

export interface MarkMeta {
  refId: string;
  maxPoints: number;
}
export interface MarkAnswer {
  refId: string;
  isCorrect: boolean;
  points: number;
  needsReview: boolean;
}

// 문항 하나의 지금 상태
export function markOf(a: MarkAnswer | undefined): Mark {
  if (!a || a.needsReview) return null;
  return a.isCorrect ? "O" : "X";
}

export interface MarkSummary {
  score: number;
  totalPoints: number;
  correctCount: number;
  marked: number; // 채점한 문항 수
  itemCount: number;
  complete: boolean; // 모든 문항을 채점했나
}

export function summarizeMarks(metas: MarkMeta[], answers: MarkAnswer[]): MarkSummary {
  const byRef = new Map(answers.map((a) => [a.refId, a]));
  let score = 0;
  let correctCount = 0;
  let marked = 0;
  let totalPoints = 0;
  for (const m of metas) {
    totalPoints += m.maxPoints;
    const mark = markOf(byRef.get(m.refId));
    if (mark === null) continue;
    marked++;
    if (mark === "O") {
      correctCount++;
      score += m.maxPoints;
    }
  }
  return { score, totalPoints, correctCount, marked, itemCount: metas.length, complete: metas.length > 0 && marked === metas.length };
}

// 목록에 보일 채점 칸 글자
export function gradeLabel(s: { status: string; score: number; totalPoints: number; marked?: number; itemCount: number } | null): string {
  if (!s) return "채점";
  if (s.status === "grading") return `채점 중 ${s.marked ?? 0}/${s.itemCount}`;
  if (s.totalPoints === 100 || s.totalPoints === 0) return `${s.score}점`;
  return `${s.score}/${s.totalPoints}점`;
}
