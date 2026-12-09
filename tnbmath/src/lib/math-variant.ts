// AI 변형 문제(쌍둥이·응용) 만들기의 순수 로직 — AI 호출은 밖에서 넣어 준다(테스트에서 가짜로 바꿀 수 있게).
// 2026-12-04 원장님 결정: 숫자 변형 + 구조 변형, 한 번에 3개,
// 계산으로 확인할 수 없는 문제는 "검증 못 함"으로 표시하고 선생님이 확인하면 저장.
//
// 정답 확인 순서
//  1) 계산식 확인(공짜): AI가 함께 준 계산식(숫자만 있는 식)을 앱이 계산해 AI가 적은 정답과 같은지 본다.
//  2) 따로 풀어 보기(AI 한 번 더): 정답을 숨긴 채 변형 문제를 다시 풀게 하고, 처음 정답과 같은지 본다.
//  3) 판정: 검증됨 / 정답 불일치 / 검증 못 함
//
// 그림 문제(2026-12-09 원장님 결정): 숫자 변형만 3개. AI가 원본 그림을 보고 변형마다 "그림 설계도"를 내면
// 앱이 그 설계도로 새 그림을 그린다(figure-spec.ts). 설계도를 못 쓰면 그 변형은 뺀다.
// 다시 풀어 보기는 새 그림을 보여 주고 해야 해서, 선생님 브라우저가 그림을 PNG로 바꿔 /verify로 다시 보낸다
// (서버에는 글꼴이 없어 그림 속 글자가 빠질 수 있다).

import { answerText, gradeFreeAnswer } from "@/lib/math-answer";
import { duplicateKey, numbersIn } from "@/lib/math-duplicate";
import { detectChoicesCount, normalizeAnswer, parseChoiceTexts } from "@/lib/math-worksheet";
import { FIGURE_SPEC_GUIDE, type FigureSpec } from "@/lib/figure-spec";
import { RATIO_LIMIT, figureFromSpec, figureRatioDrift, figureShapeIssue } from "@/lib/figure-origin";

export type VariantKind = "number" | "structure";
export type VariantCheck = "verified" | "mismatch" | "unverifiable";

export const VARIANT_KIND_LABEL: Record<VariantKind, string> = { number: "숫자 변형", structure: "구조 변형" };
export const VARIANT_CHECK_LABEL: Record<VariantCheck, string> = {
  verified: "정답 검증됨",
  mismatch: "정답 불일치",
  unverifiable: "검증 못 함",
};

// 한 번에 만드는 개수와 종류(숫자 2 + 구조 1)
export const VARIANT_PLAN: VariantKind[] = ["number", "number", "structure"];
// 그림 문제는 숫자 변형만(구조를 바꾸면 그림 모양까지 달라져 확인할 게 많다)
export const FIGURE_VARIANT_PLAN: VariantKind[] = ["number", "number", "number"];

export function variantPlan(src: Pick<VariantSource, "figureImageId">): VariantKind[] {
  return src.figureImageId ? FIGURE_VARIANT_PLAN : VARIANT_PLAN;
}

export interface VariantSource {
  problemLatex: string;
  answer?: string | null;
  solution?: string | null;
  unit?: string | null;
  difficulty?: string | null;
  typeName?: string | null; // 유형 이름(유형코드표)
  figureImageId?: string | null;
  figureSpec?: unknown; // 원본 그림 설계도(있으면 변형은 이것을 복사해 숫자만 고친다)
}

// AI가 돌려준 변형 한 개(정리 뒤)
export interface RawVariant {
  kind: VariantKind;
  problemLatex: string;
  answer: string; // 객관식이면 ①~⑤
  answerFormula: string | null; // 숫자만 있는 계산식, 없으면 null
  solution: string;
  change: string; // 무엇을 바꿨는지 한 줄
  figure?: FigureSpec | null; // 그림 문제: 새 그림 설계도
  figureSvg?: string | null; // 그 설계도로 그린 그림(화면 표시·PNG 변환용)
  figureIssue?: string | null; // 다시 풀어 볼 때 "새 그림이 원본과 다르거나 글과 안 맞음"으로 본 이유
  figureNote?: string | null; // 원본 설계도와 비교한 알림(예: 길이 비율이 많이 바뀜)
}

export interface VariantDraft extends RawVariant {
  formulaCheck: "ok" | "fail" | "none";
  solvedAnswer: string | null; // 따로 풀어 본 답
  check: VariantCheck;
  reasons: string[]; // 선생님께 보여 줄 판정 이유
}

// ───────── 만들 수 있는 문제인지 ─────────
export function canMakeVariant(p: Pick<VariantSource, "problemLatex" | "figureImageId">): { ok: true } | { ok: false; reason: string } {
  if (!p.problemLatex?.trim()) return { ok: false, reason: "문제 본문이 비어 있어요." };
  if (!p.figureImageId && /\[그림/.test(p.problemLatex)) {
    return { ok: false, reason: "본문에 [그림] 표시가 있는데 그림이 연결돼 있지 않아요. 문제를 고쳐 그림을 넣어 주세요." };
  }
  return { ok: true };
}

// ───────── AI에게 보낼 글 ─────────
const LATEX_RULES = `- 수식은 LaTeX로 적고 인라인은 $...$, 블록은 $$...$$ 로 감싼다.
- $...$ 밖에서는 LaTeX 명령을 쓰지 않는다(\\textbf, \\begin{...}, \\quad, \\\\ 금지). 줄바꿈은 진짜 줄바꿈으로 한다.
- <보기>가 있으면 첫 줄 "<보기>", 그다음 줄마다 "ㄱ. ", "ㄴ. ", "ㄷ. " 로 시작한다.`;

export function buildVariantPrompt(src: VariantSource): string {
  const plan = variantPlan(src);
  const hasFigure = !!src.figureImageId;
  const isChoice = detectChoicesCount(src.problemLatex) === 5;
  const meta = [
    src.unit && `단원: ${src.unit}`,
    src.typeName && `유형: ${src.typeName}`,
    src.difficulty && `난이도: ${src.difficulty}`,
    src.answer && `원본 정답: ${src.answer}`,
  ]
    .filter(Boolean)
    .join("\n");
  return `당신은 한국 고등학교 수학 선생님입니다. 아래 원본 문제로 학원 학습지에 쓸 변형 문제를 만드세요.

[원본 문제]
${src.problemLatex}
${src.solution ? `\n[원본 풀이]\n${src.solution}\n` : ""}${meta ? `\n${meta}\n` : ""}
${hasFigure ? `[원본 그림] 함께 보낸 이미지가 이 문제의 그림이다(가장자리에 잘려 들어온 글자는 그림이 아니다).\n` : ""}
[만들 것] 정확히 ${plan.length}개, 순서대로 kind를 ${plan.map((k) => `"${k}"`).join(", ")}로 한다.
- "number"(숫자 변형): 문장 구조와 묻는 것은 그대로, 숫자·계수만 바꾼다. 원본과 숫자가 반드시 달라야 하고, 정답이 깔끔한 값(정수나 간단한 분수·근호)이 되게 숫자를 고른다.
- "structure"(구조 변형): 같은 단원·같은 개념을 쓰되 조건이나 묻는 것을 바꾼 응용 문제. 난이도는 원본과 비슷하게.
- 모든 문제는 답이 하나로 정해져야 하고, 조건이 모순되면 안 된다. 만든 뒤 직접 다시 풀어 정답을 확인한다.
${isChoice ? `- 원본이 5지선다이므로 변형도 ①~⑤ 선지를 본문(problemLatex) 끝에 넣고, 정답 선지는 하나만 있게 한다. 오답 선지는 실수했을 때 나올 만한 값으로. answer에는 "③"처럼 선지 기호를 적고, answerValue에 정답 선지의 내용(예: "12")을 적는다.` : `- answer에는 최종 답만 적는다(예: "12", "\\\\frac{3}{2}", "2\\\\sqrt{3}", "x=1 또는 x=3").`}
- answerFormula: 정답 값을 문제 속 숫자로 바로 계산하는 식을 숫자와 + - * / ^ ( ) sqrt 만으로 적는다(문자 x 등 금지). 예: "(12+4)/2", "sqrt(48)". 답이 수 하나가 아니면(식, 범위, 여러 개, ㄱㄴㄷ 고르기, 증명) null.
- solution: 학생이 읽을 풀이를 짧게.
- change: 원본에서 무엇을 바꿨는지 한 줄(예: "계수 3→5, 상수 2→-4").
${hasFigure ? (src.figureSpec ? figureFromOriginRules(src.figureSpec) : FIGURE_VARIANT_RULES) : ""}${LATEX_RULES}

반드시 아래 JSON만 출력:
\`\`\`json
{"variants":[{"kind":"number","problemLatex":"...","answer":"...",${isChoice ? `"answerValue":"...",` : ""}"answerFormula":"...","solution":"...","change":"..."${hasFigure ? `,"figure":{...}` : ""}}]}
\`\`\``;
}

export function buildSolvePrompt(problems: string[], withFigures = false, withOriginal = false): string {
  return `아래 한국 고등학교 수학 문제들을 각각 풀어 최종 답을 구하세요. 계산을 꼼꼼히 다시 확인하세요.
${withFigures ? `- 그림이 있는 문제는 앞에 "[문제 n 그림]"으로 붙인 이미지를 보고 푼다. 그림의 숫자와 글의 숫자가 서로 맞지 않으면 answer를 null로 하고 note에 이유를 적는다.\n` : ""}${
    withOriginal
      ? `- 이 문제들은 "[원본 그림]" 문제의 숫자를 바꾼 변형이다. 문제마다 그림이 원본과 같은 종류·배치(숫자·길이만 바뀜)이고, 그림의 숫자·이름이 글과 맞고, 선이 엉키거나 빠진 데 없이 알아볼 수 있으면 figureOk를 true, 아니면 false로 하고 figureNote에 무엇이 이상한지 한 줄로 적는다.\n`
      : ""
  }- 객관식(①~⑤)이면 답에 선지 기호(예: "③")를 적는다.
- 주관식이면 최종 답만 적는다(예: "12", "\\\\frac{3}{2}", "x=1 또는 x=3").
- 문제 조건이 모순되거나 답이 하나로 정해지지 않으면 answer를 null로 하고 note에 이유를 적는다.
- solution: 학생이 읽을 해설. 핵심 식과 계산을 줄마다 짧게(수식은 $...$, $ 밖에서는 LaTeX 명령 금지, 줄바꿈은 진짜 줄바꿈). 답이 null이면 생략.
풀이 과정은 짧게 쓴 뒤, 마지막에 아래 JSON 블록을 출력한다.

${problems.map((p, i) => `[문제 ${i + 1}]\n${p}`).join("\n\n")}

\`\`\`json
{"answers":[{"i":1,"answer":"...","solution":"...","note":""${withOriginal ? `,"figureOk":true,"figureNote":""` : ""}}]}
\`\`\``;
}

// 그림 문제일 때 덧붙이는 규칙
// 원본 설계도가 있을 때: 처음부터 그리지 말고 원본 설계도를 복사해 숫자만 고친다(점 이름·배치·표시 그대로)
function figureFromOriginRules(spec: unknown): string {
  return `- 그림 문제다. 글과 그림의 숫자는 반드시 서로 맞아야 한다.
- 아래 [원본 설계도]는 원본 그림을 그대로 옮긴 것이다. 변형마다 이것을 그대로 복사한 뒤 숫자만 고쳐 "figure"에 적는다.
  · 점 이름(′ 포함)·items의 개수와 종류·순서·표시(길이 표시, 각 표시, 점선)는 바꾸지 않는다.
  · 바꾼 숫자에 맞게 좌표·길이·글자(text, label)의 숫자만 고친다.
  · 숫자는 그림 모양이 원본과 비슷하게 남도록 고른다: 선분 길이끼리의 비율이 원본의 ±${Math.round(RATIO_LIMIT * 100)}% 안에 들게(예: 원본 16:20이면 12:20~20:20 사이).
- 본문(problemLatex)에 원본처럼 "[그림]" 한 줄을 남기고, 그림을 글로 설명하지 않는다.
- 설계도 작성법(참고):
${FIGURE_SPEC_GUIDE}

[원본 설계도]
${JSON.stringify(spec).slice(0, 12000)}
`;
}

const FIGURE_VARIANT_RULES = `- 그림 문제다. 그림 속 숫자(길이·각도·좌표·눈금·함수식)도 바꿀 수 있고, 글과 그림의 숫자는 반드시 서로 맞아야 한다.
- 그림의 모양·배치·점 이름은 원본과 같게 두고, 바뀐 숫자에 맞게 좌표·길이·곡선만 고친다(실제 비율도 새 숫자에 맞게).
- 본문(problemLatex)에 원본처럼 "[그림]" 한 줄을 남기고, 그림을 글로 설명하지 않는다.
- 변형마다 "figure"에 새 그림의 설계도를 적는다. 설계도 작성법:
${FIGURE_SPEC_GUIDE}
`;

export { figureFromSpec };

// ───────── AI 답 정리 ─────────
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

// 원본과 사실상 같은 문제(표기만 다르고 글자·숫자가 같음)는 버린다
function sameAsOriginal(original: string, candidate: string): boolean {
  return duplicateKey(original) === duplicateKey(candidate);
}

// 숫자 변형인데 숫자가 하나도 안 바뀌었는지
export function numbersUnchanged(original: string, candidate: string): boolean {
  return numbersIn(duplicateKey(original)) === numbersIn(duplicateKey(candidate));
}

// drops: 빼 버린 변형의 이유(선생님께 보여 줌)
export function parseVariants(raw: unknown, src: VariantSource, drops: string[] = []): RawVariant[] {
  const plan = variantPlan(src);
  const hasFigure = !!src.figureImageId;
  const list = raw && typeof raw === "object" && Array.isArray((raw as { variants?: unknown }).variants) ? (raw as { variants: unknown[] }).variants : [];
  const srcChoice = detectChoicesCount(src.problemLatex) === 5;
  const out: RawVariant[] = [];
  list.forEach((v, i) => {
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    const problemLatex = str(o.problemLatex);
    let answer = str(o.answer);
    if (!problemLatex || !answer) return;
    let figure: FigureSpec | null = null;
    let figureSvg: string | null = null;
    let figureNote: string | null = null;
    if (hasFigure) {
      const fig = figureFromSpec(o.figure);
      if ("error" in fig) {
        drops.push(`변형 ${i + 1}: 새 그림을 그리지 못해 뺐어요(${fig.error}).`);
        return;
      }
      figure = fig.spec;
      figureSvg = fig.svg;
      if (src.figureSpec) {
        const shape = figureShapeIssue(src.figureSpec, figure);
        if (shape) {
          drops.push(`변형 ${i + 1}: 새 그림이 원본과 모양이 달라 뺐어요(${shape}).`);
          return;
        }
        const drift = figureRatioDrift(src.figureSpec, figure);
        if (drift > RATIO_LIMIT) figureNote = `그림의 길이 비율이 원본과 ${Math.round(drift * 100)}% 달라요(모양이 꽤 바뀌었을 수 있어요).`;
      }
    }
    const figKey = figure ? JSON.stringify(figure) : "";
    // 그림 문제는 숫자가 그림에만 있을 수 있어, 글이 같아도 그림이 있으면 받는다(선생님이 원본과 나란히 확인)
    if (!hasFigure && sameAsOriginal(src.problemLatex, problemLatex)) return;
    if (out.some((x) => duplicateKey(x.problemLatex) === duplicateKey(problemLatex) && (x.figure ? JSON.stringify(x.figure) : "") === figKey)) return;
    const kind: VariantKind = hasFigure ? "number" : o.kind === "structure" || o.kind === "number" ? o.kind : (plan[i] ?? "number");
    if (kind === "number" && !hasFigure && numbersUnchanged(src.problemLatex, problemLatex)) return;
    const isChoice = detectChoicesCount(problemLatex) === 5;
    if (srcChoice && !isChoice) return; // 객관식 원본인데 선지가 빠진 변형
    if (isChoice) {
      answer = normalizeAnswer(answer, 5);
      if (!/^[①②③④⑤]$/.test(answer)) return;
    } else answer = answerText(answer);
    const f = str(o.answerFormula);
    out.push({
      kind,
      problemLatex,
      answer,
      answerFormula: f && f.toLowerCase() !== "null" ? f : null,
      solution: str(o.solution),
      change: str(o.change),
      ...(hasFigure ? { figure, figureSvg, figureNote } : {}),
    });
  });
  return out;
}

export function parseSolved(raw: unknown, n: number): (string | null)[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { answers?: unknown }).answers) ? (raw as { answers: unknown[] }).answers : [];
  const out: (string | null)[] = Array.from({ length: n }, () => null);
  list.forEach((a, idx) => {
    if (!a || typeof a !== "object") return;
    const o = a as Record<string, unknown>;
    const i = typeof o.i === "number" ? o.i - 1 : idx;
    const ans = str(o.answer);
    if (i >= 0 && i < n && ans && ans.toLowerCase() !== "null") out[i] = ans;
  });
  return out;
}

// 같은 응답에서 문제별 그림 검사(figureOk=false면 이유, 아니면 null)
export function parseFigureIssues(raw: unknown, n: number): (string | null)[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { answers?: unknown }).answers) ? (raw as { answers: unknown[] }).answers : [];
  const out: (string | null)[] = Array.from({ length: n }, () => null);
  list.forEach((a, idx) => {
    if (!a || typeof a !== "object") return;
    const o = a as Record<string, unknown>;
    const i = typeof o.i === "number" ? o.i - 1 : idx;
    if (i >= 0 && i < n && (o.figureOk === false || o.figureOk === "false")) out[i] = str(o.figureNote) || "새 그림이 원본과 다르거나 글과 맞지 않아요.";
  });
  return out;
}

// 같은 응답에서 문제별 해설(없으면 null)
export function parseSolvedSolutions(raw: unknown, n: number): (string | null)[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { answers?: unknown }).answers) ? (raw as { answers: unknown[] }).answers : [];
  const out: (string | null)[] = Array.from({ length: n }, () => null);
  list.forEach((a, idx) => {
    if (!a || typeof a !== "object") return;
    const o = a as Record<string, unknown>;
    const i = typeof o.i === "number" ? o.i - 1 : idx;
    const sol = str(o.solution);
    if (i >= 0 && i < n && sol) out[i] = sol;
  });
  return out;
}

// ───────── 확인·판정 ─────────
// 계산식(sqrt 표기)을 채점기가 읽는 모양으로
function formulaToExpr(f: string): string {
  return f.replace(/\bsqrt\s*\(/gi, "√(").replace(/\*\*/g, "^");
}

// 정답의 "값": 객관식은 정답 선지의 내용, 주관식은 답 그대로
export function answerValue(v: Pick<RawVariant, "problemLatex" | "answer">): string | null {
  const idx = "①②③④⑤".indexOf(v.answer);
  if (idx >= 0) return parseChoiceTexts(v.problemLatex)[idx] || null;
  return v.answer;
}

export function checkFormula(v: Pick<RawVariant, "problemLatex" | "answer" | "answerFormula">): "ok" | "fail" | "none" {
  if (!v.answerFormula) return "none";
  const value = answerValue(v);
  if (!value) return "none";
  const g = gradeFreeAnswer(formulaToExpr(v.answerFormula), value);
  return g === "correct" ? "ok" : g === "wrong" ? "fail" : "none";
}

// 따로 풀어 본 답이 정답과 같은지: true / false / null(비교할 수 없음)
export function sameAnswer(answer: string, solved: string): boolean | null {
  if (/^[①②③④⑤]$/.test(answer)) {
    const s = normalizeAnswer(solved, 5);
    return /^[①②③④⑤]$/.test(s) ? s === answer : null;
  }
  const g = gradeFreeAnswer(solved, answer);
  return g === "correct" ? true : g === "wrong" ? false : null;
}

export function judgeVariant(v: RawVariant, solved: string | null): VariantDraft {
  const formulaCheck = checkFormula(v);
  const reasons: string[] = [];
  let check: VariantCheck;
  const same = solved == null ? null : sameAnswer(v.answer, solved);
  if (formulaCheck === "fail") {
    check = "mismatch";
    reasons.push("AI가 적은 정답과 계산식으로 구한 값이 달라요.");
  } else if (same === false) {
    check = "mismatch";
    reasons.push(`다시 풀어 보니 답이 ${solved}(으)로 나왔어요.`);
  } else if (same === true) {
    check = "verified";
    reasons.push(formulaCheck === "ok" ? "계산식 확인과 다시 풀어 보기 모두 정답과 같아요." : "다시 풀어 본 답이 정답과 같아요.");
  } else {
    check = "unverifiable";
    reasons.push(solved == null ? "다시 풀어 보기에서 답을 정하지 못했어요." : "답의 모양이 달라 자동으로 비교하지 못했어요.");
    if (formulaCheck === "ok") reasons.push("계산식으로 구한 값은 정답과 같아요.");
  }
  if (v.kind === "structure") reasons.push("구조를 바꾼 문제라 조건이 맞는지 꼭 직접 확인해 주세요.");
  return { ...v, formulaCheck, solvedAnswer: solved, check, reasons };
}

// ───────── 전체 흐름(AI 함수는 밖에서 넣는다) ─────────
export interface VariantImage {
  base64: string;
  mediaType: "image/png" | "image/jpeg" | "image/webp";
}
export interface VariantAi {
  generate(prompt: string, image?: VariantImage): Promise<unknown>; // JSON 결과
  solve(prompt: string, images?: (VariantImage | null)[], original?: VariantImage | null): Promise<unknown>; // JSON 결과. images[i]는 문제 i의 그림, original은 원본 그림
}

export async function makeVariantDrafts(src: VariantSource, ai: VariantAi): Promise<VariantDraft[]> {
  const can = canMakeVariant(src);
  if (!can.ok) throw new Error(can.reason);
  const variants = parseVariants(await ai.generate(buildVariantPrompt(src)), src);
  if (variants.length === 0) throw new Error("AI가 쓸 만한 변형 문제를 만들지 못했어요. 다시 시도해 주세요.");
  // 계산식부터 틀린 것은 다시 풀어 볼 필요 없이 불일치
  const toSolve = variants.filter((v) => checkFormula(v) !== "fail");
  let solved: (string | null)[] = [];
  if (toSolve.length) {
    try {
      solved = parseSolved(await ai.solve(buildSolvePrompt(toSolve.map((v) => v.problemLatex))), toSolve.length);
    } catch {
      solved = toSolve.map(() => null); // 다시 풀기가 실패해도 만든 문제는 보여 준다(검증 못 함)
    }
  }
  return variants.map((v) => {
    const k = toSolve.indexOf(v);
    return judgeVariant(v, k >= 0 ? (solved[k] ?? null) : null);
  });
}

// ───────── 그림 문제(2단계로 나눔) ─────────
// 1) 만들기: 원본 그림을 보여 주고 숫자 변형 + 새 그림 설계도를 받는다. 정답 확인은 아직(pending).
export async function makeFigureVariants(src: VariantSource, ai: VariantAi, image: VariantImage): Promise<{ pending: RawVariant[]; dropped: string[] }> {
  const can = canMakeVariant(src);
  if (!can.ok) throw new Error(can.reason);
  if (!src.figureImageId) throw new Error("그림이 없는 문제예요.");
  const dropped: string[] = [];
  const pending = parseVariants(await ai.generate(buildVariantPrompt(src), image), src, dropped);
  if (pending.length === 0)
    throw new Error(`AI가 쓸 만한 변형 문제를 만들지 못했어요. 다시 시도해 주세요.${dropped.length ? ` (${dropped.join(" ")})` : ""}`);
  return { pending, dropped };
}

// 2) 확인: 브라우저가 새 그림을 PNG로 바꿔 보내면, 그림과 함께 따로 풀어 보고 판정한다.
export async function verifyFigureVariants(
  variants: RawVariant[],
  pngs: (VariantImage | null)[],
  ai: VariantAi,
  original: VariantImage | null = null
): Promise<VariantDraft[]> {
  const toSolve = variants.map((v, i) => ({ v, i })).filter(({ v }) => checkFormula(v) !== "fail");
  let solved: (string | null)[] = [];
  let issues: (string | null)[] = [];
  if (toSolve.length) {
    try {
      const raw = await ai.solve(
        buildSolvePrompt(toSolve.map(({ v }) => v.problemLatex), true, !!original),
        toSolve.map(({ i }) => pngs[i] ?? null),
        original
      );
      solved = parseSolved(raw, toSolve.length);
      issues = original ? parseFigureIssues(raw, toSolve.length) : [];
    } catch {
      solved = toSolve.map(() => null);
    }
  }
  return variants.map((v, i) => {
    const k = toSolve.findIndex((x) => x.i === i);
    const d = judgeVariant(v, k >= 0 ? (solved[k] ?? null) : null);
    if (k >= 0 && !pngs[i]) d.reasons.push("새 그림을 보여 주지 못하고 글만으로 풀어 봤어요.");
    if (v.figureNote) d.reasons.push(v.figureNote);
    const issue = k >= 0 ? (issues[k] ?? null) : null;
    if (issue) {
      // 정답 판정은 그대로 두고 그림 문제만 따로 표시한다(저장은 선생님이 확인해야 됨)
      d.figureIssue = issue;
      d.reasons.unshift(`그림 이상: ${issue}`);
    } else d.reasons.push("새 그림을 원본과 나란히 보고 글의 숫자와 맞는지 확인해 주세요.");
    return d;
  });
}

// 브라우저가 보낸 PNG(data URL) → AI에 보낼 이미지. PNG가 아니거나 너무 크면 null
const MAX_PNG_BYTES = 3_000_000;
export function pngFromDataUrl(v: unknown): VariantImage | null {
  if (typeof v !== "string") return null;
  const m = v.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[1].length > (MAX_PNG_BYTES * 4) / 3) return null;
  return { base64: m[1], mediaType: "image/png" };
}

// 화면에서 돌려받은 변형(확인 요청용)을 다시 믿을 수 있는 모양으로. 설계도는 서버가 다시 읽는다.
export function rawVariantFrom(input: unknown): RawVariant | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const problemLatex = str(o.problemLatex);
  const answer = str(o.answer);
  if (!problemLatex || !answer) return null;
  const fig = o.figure == null ? null : figureFromSpec(o.figure);
  if (fig && "error" in fig) return null;
  const f = str(o.answerFormula);
  return {
    kind: o.kind === "structure" ? "structure" : "number",
    problemLatex,
    answer,
    answerFormula: f && f.toLowerCase() !== "null" ? f : null,
    solution: str(o.solution),
    change: str(o.change),
    figure: fig ? fig.spec : null,
    figureSvg: fig ? fig.svg : null,
    figureNote: str(o.figureNote).slice(0, 200) || null,
  };
}

// ───────── 저장 ─────────
// 저장할 때의 확인 표시: AI 검증을 그대로 통과(verified) / 선생님이 확인·수정(teacher)
export type SavedVariantCheck = "verified" | "teacher";
export const SAVED_CHECK_LABEL: Record<SavedVariantCheck, string> = { verified: "정답 검증됨", teacher: "선생님 확인" };

export interface VariantSaveInput {
  kind: unknown;
  check: unknown; // 화면에서 받은 판정
  edited: unknown; // 선생님이 고쳤는지
  confirmed: unknown; // 검증되지 않은 것을 선생님이 확인했다고 눌렀는지
  problemLatex: unknown;
  answer: unknown;
  solution: unknown;
  figure?: unknown; // 그림 문제: 새 그림 설계도(서버가 다시 읽고 다시 그린다)
  figureIssue?: unknown; // 정답 확인 때 "그림 이상"이 나왔는지(나왔으면 확인 체크가 있어야 저장)
}

export interface VariantOriginal {
  id: string;
  source: string | null;
  sourceType: string | null;
  grade: string | null;
  unit: string | null;
  difficulty: string | null;
  typeCode: string | null;
  figureImageId?: string | null;
}

// 화면이 보낸 저장 요청을 확인해 문제은행에 넣을 값으로 바꾼다. 문제가 있으면 오류 문구.
export function variantRecord(original: VariantOriginal, input: VariantSaveInput) {
  const t = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const problemLatex = t(input.problemLatex);
  let answer = t(input.answer);
  if (!problemLatex) return { error: "문제 본문이 비어 있어요." } as const;
  if (!answer) return { error: "정답을 적어 주세요." } as const;
  let figureSvg: string | null = null;
  if (original.figureImageId) {
    const fig = figureFromSpec(input.figure);
    if ("error" in fig) return { error: `새 그림을 그리지 못했어요(${fig.error}). 변형을 다시 만들어 주세요.` } as const;
    figureSvg = fig.svg;
  }
  const can = canMakeVariant({ problemLatex, figureImageId: figureSvg ? "new" : null });
  if (!can.ok) return { error: can.reason } as const;
  if (detectChoicesCount(problemLatex) === 5) {
    answer = normalizeAnswer(answer, 5);
    if (!/^[①②③④⑤]$/.test(answer)) return { error: "객관식 정답은 ①~⑤ 중 하나로 적어 주세요." } as const;
  }
  const kind: VariantKind = input.kind === "structure" && !figureSvg ? "structure" : "number";
  const passed = input.check === "verified" && input.edited !== true && !input.figureIssue;
  if (!passed && input.confirmed !== true) {
    return {
      error: input.figureIssue
        ? "새 그림에 이상이 있다고 나온 문제예요. 그림과 글을 직접 확인하고 '확인했어요'를 눌러 주세요."
        : "자동 검증을 통과하지 못한 문제예요. 직접 풀어 보고 '확인했어요'를 눌러 주세요.",
    } as const;
  }
  return {
    data: {
      source: `${original.source ?? "문제은행"} · AI ${VARIANT_KIND_LABEL[kind]}`,
      sourceType: original.sourceType, // 교재 문제의 변형은 교재와 똑같이 학생 앱에 본문을 보이지 않는다
      grade: original.grade,
      unit: original.unit,
      difficulty: original.difficulty,
      typeCode: original.typeCode,
      problemLatex,
      answer,
      solution: t(input.solution) || null,
      dupKey: duplicateKey(problemLatex),
      variantOfId: original.id,
      variantKind: kind,
      variantCheck: (passed ? "verified" : "teacher") as SavedVariantCheck,
    },
    figureSvg, // 있으면 저장 API가 그림으로 저장해 figureImageId에 넣는다
  } as const;
}
