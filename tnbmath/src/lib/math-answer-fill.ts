// 문제은행 정답 자동 채우기의 순수 로직
// 1) 정답지(인쇄된 정답·해설 쪽)에서 읽은 번호별 정답을 문제 번호에 맞춰 넣기
// 2) 정답지가 없으면 AI가 두 번 따로 풀어 답이 같을 때만 넣기
import { detectChoicesCount, normalizeAnswer } from "@/lib/math-worksheet";
import { sameAnswer } from "@/lib/math-variant";

export type AnswerSource = "정답지" | "AI풀이" | "선생님";
export const ANSWER_SOURCES: AnswerSource[] = ["정답지", "AI풀이", "선생님"];
export const ANSWER_SOURCE_LABEL: Record<AnswerSource, string> = { 정답지: "정답지", AI풀이: "AI 풀이 · 확인 권장", 선생님: "선생님" };

export interface PrintedAnswer {
  number: number;
  answer: string;
  solution?: string; // 정답·해설 쪽에 인쇄된 풀이(있을 때만)
}

// AI가 정답 쪽에서 읽은 목록 정리(번호·답이 온전한 것만, 같은 번호에 다른 답이 두 번이면 버림)
// 해설은 같은 번호가 여러 쪽에 걸치면 이어 붙인다(긴 해설이 다음 쪽으로 넘어가는 경우)
export function parsePrintedAnswers(raw: unknown): PrintedAnswer[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Map<number, { answer: string | null; solution: string }>();
  for (const it of list) {
    const n = typeof it?.number === "number" ? it.number : Number(it?.number);
    const a = typeof it?.answer === "string" ? it.answer.trim() : typeof it?.answer === "number" ? String(it.answer) : "";
    const sol = typeof it?.solution === "string" ? it.solution.trim() : "";
    if (!Number.isInteger(n) || n <= 0 || (!a && !sol)) continue;
    const prev = seen.get(n);
    if (!prev) {
      seen.set(n, { answer: a || "", solution: sol });
      continue;
    }
    if (a && prev.answer !== null) prev.answer = prev.answer && prev.answer !== a ? null : a;
    if (sol && !prev.solution.includes(sol)) prev.solution = prev.solution ? `${prev.solution}\n${sol}` : sol;
  }
  return [...seen]
    .filter(([, v]) => v.answer)
    .map(([number, v]) => (v.solution ? { number, answer: v.answer as string, solution: v.solution } : { number, answer: v.answer as string }));
}

// 문제 본문에 맞는 모양으로(객관식이면 ①~⑤)
export function fitAnswer(answer: string, problemLatex: string): string {
  return normalizeAnswer(answer, detectChoicesCount(problemLatex));
}

// 정답지 번호 → 문제. 같은 번호의 문제가 둘 이상이면(단원마다 번호가 다시 시작 등) 헷갈리니 넣지 않는다.
// 객관식인데 답이 ①~⑤가 아니면 넣지 않는다(그 번호의 해설도 다른 문제 것일 수 있어 같이 버림).
export function matchPrinted<T extends { key: string; number: number | null; problemLatex: string }>(
  problems: T[],
  answers: PrintedAnswer[]
): Map<string, { answer: string; solution?: string }> {
  const byNumber = new Map<number, T[]>();
  for (const p of problems) if (p.number != null) byNumber.set(p.number, [...(byNumber.get(p.number) ?? []), p]);
  const out = new Map<string, { answer: string; solution?: string }>();
  for (const a of answers) {
    const list = byNumber.get(a.number);
    if (!list || list.length !== 1) continue;
    const p = list[0];
    const fitted = fitAnswer(a.answer, p.problemLatex);
    if (detectChoicesCount(p.problemLatex) === 5 && !/^[①②③④⑤]$/.test(fitted)) continue;
    out.set(p.key, a.solution ? { answer: fitted, solution: a.solution } : { answer: fitted });
  }
  return out;
}

export function matchPrintedAnswers<T extends { key: string; number: number | null; problemLatex: string }>(
  problems: T[],
  answers: PrintedAnswer[]
): Map<string, string> {
  return new Map([...matchPrinted(problems, answers)].map(([k, v]) => [k, v.answer]));
}

// AI가 두 번 따로 푼 답이 같으면 그 답, 아니면 null
export function agreedAnswer(a: string | null, b: string | null, problemLatex: string): string | null {
  if (!a || !b) return null;
  const fa = fitAnswer(a, problemLatex);
  const fb = fitAnswer(b, problemLatex);
  if (detectChoicesCount(problemLatex) === 5) return /^[①②③④⑤]$/.test(fa) && fa === fb ? fa : null;
  if (fa === fb) return fa;
  return sameAnswer(fa, fb) === true ? fa : null;
}

// AI가 그림을 못 보므로 그림이 있는 문제는 풀게 하지 않는다
export function canAiSolve(p: { problemLatex: string; figureImageId?: string | null }): boolean {
  return !p.figureImageId && !/\[그림/.test(p.problemLatex) && p.problemLatex.trim().length > 0;
}
