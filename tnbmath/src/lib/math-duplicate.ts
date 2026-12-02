// 같은 문제가 문제은행에 두 번 들어가지 않게 하는 비교 규칙(순수 함수)
// AI가 같은 문제를 읽어도 띄어쓰기·수식 표기($, \dfrac/\frac, \left( 등)가 조금씩 달라서
// 그런 차이를 지운 "비교용 글자"로 비교한다.

// 비교용 글자: 수식 기호 차이와 띄어쓰기·문장부호를 지우고 소문자로
export function duplicateKey(problemLatex: string): string {
  return problemLatex
    .replace(/\\(d|t)frac/g, "\\frac")
    .replace(/\\(left|right|displaystyle|,|;|!|quad|qquad)/g, "")
    .replace(/\[\[그림\]\]|\[그림\]/g, "")
    .replace(/[\s${}()[\].,:;?!'"`~·…]/g, "")
    .toLowerCase();
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

// 두 비교용 글자가 얼마나 비슷한지(0~1). 두 글자씩 끊어 겹치는 비율(Dice 계수)
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a);
  const B = bigrams(b);
  let overlap = 0;
  for (const [g, n] of A) overlap += Math.min(n, B.get(g) ?? 0);
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

// 글자가 이 정도 이상 비슷하고, 들어 있는 숫자가 모두 같으면 같은 문제로 본다.
// 수학에서는 숫자 하나만 달라도 다른 문제라서(글자 유사도는 0.93 넘게 나온다) 숫자를 따로 비교한다.
export const DUPLICATE_THRESHOLD = 0.92;

// 문제에 나오는 숫자들(순서대로)
export function numbersIn(key: string): string {
  return (key.match(/\d+/g) ?? []).join(",");
}
// 너무 짧은 문제(예: "다음을 계산하시오")는 비슷해 보이기 쉬워서 거의 같을 때만 경고한다
const SHORT_KEY = 20;

export interface DuplicateCandidate {
  id: string;
  key: string;
  label: string; // 화면에 보여 줄 "출처 n번"
}

// 새 문제와 가장 비슷한 기존 문제(기준 이상일 때만)
export function findDuplicate(
  newKey: string,
  candidates: DuplicateCandidate[]
): { id: string; label: string; similarity: number } | null {
  let best: { id: string; label: string; similarity: number } | null = null;
  const nums = numbersIn(newKey);
  for (const c of candidates) {
    if (numbersIn(c.key) !== nums) continue;
    const s = similarity(newKey, c.key);
    const threshold = Math.min(newKey.length, c.key.length) < SHORT_KEY ? 0.99 : DUPLICATE_THRESHOLD;
    if (s >= threshold && (!best || s > best.similarity)) best = { id: c.id, label: c.label, similarity: s };
  }
  return best;
}
