// 학습지 답안지(학생이 답만 표시하는 종이) 배치 규칙(순수 함수). 그리기는 components/print/AnswerSheet.tsx.
// - 객관식: 1~5 동그라미(칠하거나 동그라미), 주관식: 빈 칸
// - 종이 한 장에 1부(원장님 결정: 칸을 크게 해 사진 읽기를 정확하게). 아주 많으면 다음 쪽으로 이어짐
// - 주관식 줄은 더 높게(분수를 위아래로, log₂·지수 같은 작은 글자도 또렷하게 쓰도록)
// - 한 단에 다 들어가면 1단(주관식 칸이 넓음), 넘치면 2단(두 단 높이를 비슷하게)

export const SHEET_PAGE_H_MM = 273; // 쓰는 면 높이(학습지 인쇄와 같음)
export const SHEET_HEAD_MM = 28; // 머리(제목·이름·날짜·맞은 개수)
export const SHEET_ROW_MM = 14; // 객관식 한 줄
export const SHEET_FREE_ROW_MM = 22; // 주관식 한 줄
export const SHEET_FOOT_MM = 6;

export const SHEET_COLUMN_MM = SHEET_PAGE_H_MM - SHEET_HEAD_MM - SHEET_FOOT_MM; // 한 단에 쓸 수 있는 높이

export const rowHeight = (free: boolean) => (free ? SHEET_FREE_ROW_MM : SHEET_ROW_MM);

export interface SheetPlan {
  pages: number[][][]; // 쪽 → 단 → 문항 순번(0부터)
}

// free[i] = i번째 문항이 주관식인지
export function planAnswerSheet(free: boolean[]): SheetPlan {
  const h = free.map(rowHeight);
  const total = h.reduce((a, b) => a + b, 0);
  const all = h.map((_, i) => i);
  if (total <= SHEET_COLUMN_MM) return { pages: [[all]] };

  // 한 쪽 2단에 다 들어가면: 두 단 중 높은 쪽이 가장 낮아지는 곳에서 나눈다
  if (total <= SHEET_COLUMN_MM * 2) {
    let best = -1;
    let bestMax = Infinity;
    let left = 0;
    for (let k = 1; k < h.length; k++) {
      left += h[k - 1];
      const right = total - left;
      if (left > SHEET_COLUMN_MM || right > SHEET_COLUMN_MM) continue;
      const m = Math.max(left, right);
      if (m < bestMax) {
        bestMax = m;
        best = k;
      }
    }
    if (best > 0) return { pages: [[all.slice(0, best), all.slice(best)]] };
  }

  // 여러 쪽: 단마다 꽉 채우고, 한 쪽에 2단
  const columns: number[][] = [];
  let col: number[] = [];
  let used = 0;
  for (const i of all) {
    if (used + h[i] > SHEET_COLUMN_MM && col.length) {
      columns.push(col);
      col = [];
      used = 0;
    }
    col.push(i);
    used += h[i];
  }
  if (col.length) columns.push(col);
  const pages: number[][][] = [];
  for (let c = 0; c < columns.length; c += 2) pages.push(columns.slice(c, c + 2));
  return { pages };
}
