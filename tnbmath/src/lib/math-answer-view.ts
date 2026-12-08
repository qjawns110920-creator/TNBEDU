// 저장된 정답을 화면·인쇄에 보여 줄 글(MathText에 넘김). 256/9cm² → 분수 + cm², 2√3 → 루트 모양.
// 예전에 LaTeX로 저장된 정답(\frac{256}{9}\text{cm}^2)도 같은 모양으로 보인다.
// 손으로 치는 모양으로 못 바꾸는 수식(\begin{cases} 등)은 원래 글을 그대로 넘긴다.
import { answerText } from "@/lib/math-answer";
import { answerDisplay } from "@/lib/math-preview";

export function answerView(raw: string | null | undefined): string {
  const src = (raw ?? "").trim();
  if (!src) return "";
  const t = answerText(src);
  if (t.includes("\\")) return src;
  return answerDisplay(t);
}
