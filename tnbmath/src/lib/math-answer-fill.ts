// 문제은행 정답 자동 채우기의 순수 로직
// 1) 정답지(인쇄된 정답·해설 쪽)에서 읽은 번호별 정답을 문제 번호에 맞춰 넣기
// 2) 정답지가 없으면 AI가 두 번 따로 풀어 답이 같을 때만 넣기
import { detectChoicesCount, normalizeAnswer } from "@/lib/math-worksheet";
import { sameAnswer } from "@/lib/math-variant";
import { answerText } from "@/lib/math-answer";

export type AnswerSource = "정답지" | "AI풀이" | "선생님";
export const ANSWER_SOURCES: AnswerSource[] = ["정답지", "AI풀이", "선생님"];
export const ANSWER_SOURCE_LABEL: Record<AnswerSource, string> = { 정답지: "정답지", AI풀이: "AI 풀이 · 확인 권장", 선생님: "선생님" };

export interface PrintedAnswer {
  number: number;
  answer?: string; // 정답(해설만 있고 답을 못 읽은 번호는 없음)
  solution?: string; // 정답·해설 쪽에 인쇄된 풀이(있을 때만)
  answerCheck?: boolean; // 빠른정답과 해설의 답이 달라 빠른정답으로 넣음(선생님 확인 필요)
}

// 문항 번호: 9, "9", "09", "9번", "[9]" 모두 9로. 못 읽으면 null
export function parseNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v > 0 ? v : null;
  if (typeof v !== "string") return null;
  const m = v.match(/\d+/);
  const n = m ? Number(m[0]) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

const asText = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

// 한 쪽에서 AI가 읽은 목록을 그대로 정리(합치지 않음): 번호가 있고 답이나 해설 중 하나라도 있는 것.
// 해설만 있는 번호(다음 쪽으로 이어진 해설, 빠른정답에만 답이 있는 문제의 해설)도 버리지 않는다.
export function cleanPrinted(raw: unknown): PrintedAnswer[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: PrintedAnswer[] = [];
  for (const it of list) {
    const number = parseNumber(it?.number);
    const answer = asText(it?.answer);
    const solution = asText(it?.solution);
    if (number == null || (!answer && !solution)) continue;
    out.push({ number, ...(answer ? { answer } : {}), ...(solution ? { solution } : {}) });
  }
  return out;
}

const CIRCLE = "①②③④⑤";
// 표기만 다른 같은 답인가: 띄어쓰기·$·"정답:"·끝 마침표, ③과 3, 그리고 수식으로 같은 값
export function sameLoose(a: string, b: string): boolean {
  const n = (s: string) =>
    s
      .replace(/^\s*(정답|답)\s*[:：]?/, "")
      .replace(/\$/g, "")
      .replace(/\\[,;! ]/g, "")
      .replace(/\s+/g, "")
      .replace(/[.。]+$/, "")
      .replace(/^\(([1-5])\)$/, "$1")
      .replace(/^([1-5])번$/, "$1")
      .replace(/^[①②③④⑤]$/, (c) => String(CIRCLE.indexOf(c) + 1));
  const x = n(a);
  const y = n(b);
  if (x === y) return true;
  if (!x || !y || /^[1-5]$/.test(x) || /^[1-5]$/.test(y)) return false;
  try {
    return sameAnswer(x, y) === true;
  } catch {
    return false;
  }
}

// 모든 쪽에서 읽은 것을 번호별로 합친다.
// - 해설: 같은 번호가 여러 쪽에 걸치면 이어 붙인다(긴 해설이 다음 쪽으로 넘어가는 경우)
// - 정답: 표기만 다르면 같은 답. 값이 정말 다르면 빠른정답(해설 없이 답만 있는 줄) 답을 넣고 answerCheck 표시
//   (2026-12-08 원장님 결정). 빠른정답이 없으면 처음 읽은 답 + answerCheck.
// - 답 없이 해설만 있는 번호도 남긴다(해설만 넣고 답은 비워 둠)
export function parsePrintedAnswers(raw: unknown): PrintedAnswer[] {
  const seen = new Map<number, { quick: string[]; other: string[]; solution: string }>();
  for (const it of cleanPrinted(raw)) {
    const cur = seen.get(it.number) ?? { quick: [], other: [], solution: "" };
    seen.set(it.number, cur);
    if (it.answer) (it.solution ? cur.other : cur.quick).push(it.answer);
    if (it.solution && !cur.solution.includes(it.solution)) cur.solution = cur.solution ? `${cur.solution}\n${it.solution}` : it.solution;
  }
  const out: PrintedAnswer[] = [];
  for (const [number, v] of seen) {
    const all = [...v.quick, ...v.other];
    const answer = v.quick[0] ?? v.other[0];
    const answerCheck = !!answer && all.some((x) => !sameLoose(x, answer));
    out.push({
      number,
      ...(answer ? { answer } : {}),
      ...(v.solution ? { solution: v.solution } : {}),
      ...(answerCheck ? { answerCheck } : {}),
    });
  }
  return out.sort((a, b) => a.number - b.number);
}

// 문제 본문에 맞는 모양으로(객관식이면 ①~⑤). keepAll이면 정답 여러 개("④, ⑤")를 모두 남긴다("④⑤")
export function fitAnswer(answer: string, problemLatex: string, keepAll = false): string {
  return normalizeAnswer(answerText(answer), detectChoicesCount(problemLatex), keepAll);
}

export interface PrintedHit {
  answer?: string;
  solution?: string;
  answerCheck?: boolean;
}

// 정답지 번호 → 문제. 같은 번호의 문제가 둘 이상이면(단원마다 번호가 다시 시작 등) 헷갈리니 넣지 않는다.
// 객관식인데 답이 ①~⑤가 아니면 넣지 않는다(번호가 어긋났을 수 있어 그 번호의 해설도 같이 버림).
// 답 없이 해설만 있으면 해설만 넣는다.
export function matchPrinted<T extends { key: string; number: number | null; problemLatex: string }>(
  problems: T[],
  answers: PrintedAnswer[]
): Map<string, PrintedHit> {
  const byNumber = new Map<number, T[]>();
  for (const p of problems) if (p.number != null) byNumber.set(p.number, [...(byNumber.get(p.number) ?? []), p]);
  const out = new Map<string, PrintedHit>();
  for (const a of answers) {
    const list = byNumber.get(a.number);
    if (!list || list.length !== 1) continue;
    const p = list[0];
    const hit: PrintedHit = {};
    if (a.answer) {
      const fitted = fitAnswer(a.answer, p.problemLatex);
      if (detectChoicesCount(p.problemLatex) === 5 && !/^[①②③④⑤]$/.test(fitted)) continue;
      hit.answer = fitted;
      if (a.answerCheck) hit.answerCheck = true;
    }
    if (a.solution) hit.solution = a.solution;
    if (hit.answer || hit.solution) out.set(p.key, hit);
  }
  return out;
}

export function matchPrintedAnswers<T extends { key: string; number: number | null; problemLatex: string }>(
  problems: T[],
  answers: PrintedAnswer[]
): Map<string, string> {
  return new Map([...matchPrinted(problems, answers)].flatMap(([k, v]) => (v.answer ? [[k, v.answer] as [string, string]] : [])));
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
