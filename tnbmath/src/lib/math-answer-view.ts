// 저장된 정답을 화면·인쇄에 보여 줄 글(MathText에 넘김). 256/9cm² → 분수 + cm², 2√3 → 루트 모양.
// 예전에 LaTeX로 저장된 정답(\frac{256}{9}\text{cm}^2)도 같은 모양으로 보인다.
// 손으로 치는 모양으로 못 바꾸는 수식(\begin{cases} 등)은 원래 글을 그대로 넘긴다.
import { answerText, fracToSlash, plainAnswer } from "@/lib/math-answer";
import { answerDisplay } from "@/lib/math-preview";

export function answerView(raw: string | null | undefined): string {
  const src = (raw ?? "").trim();
  if (!src) return "";
  const t = fracToSlash(answerText(src));
  if (t.includes("\\")) {
    // 분수 안에 루트 같은 수식: 수식 그대로 그린다($…$로 감싸서). 여러 줄 수식·한글이 섞인 글은 원래대로
    if (src.includes("$") || /\\begin|[가-힣]/.test(src)) return src;
    return `$${plainAnswer(src)}$`;
  }
  // 해설과 같은 크기의 분수(\\dfrac)
  return answerDisplay(t).replace(/\\frac\{/g, "\\dfrac{");
}
