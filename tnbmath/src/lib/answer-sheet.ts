// 학습지 답안지(학생이 답만 표시하는 종이) 배치 규칙(순수 함수). 그리기는 components/print/AnswerSheet.tsx.
// - 객관식: 1~5 동그라미(칠하거나 동그라미), 주관식: 빈 칸
// - 종이 한 장에 1부(원장님 결정: 칸을 크게 해 사진 읽기를 정확하게). 아주 많으면 다음 쪽으로 이어짐
// - 문항이 적으면 1단(칸이 넓음), 많으면 2단

export const SHEET_PAGE_H_MM = 273; // 쓰는 면 높이(학습지 인쇄와 같음)
export const SHEET_HEAD_MM = 28; // 머리(제목·이름·날짜·맞은 개수)
export const SHEET_ROW_MM = 14; // 한 줄 높이(손글씨·사진 읽기용으로 넉넉히)
export const SHEET_FOOT_MM = 6;

const rowsPerPage = Math.floor((SHEET_PAGE_H_MM - SHEET_HEAD_MM - SHEET_FOOT_MM) / SHEET_ROW_MM); // 한 단 줄 수

export const SINGLE_COLUMN_MAX = rowsPerPage; // 한 단에 다 들어가면 1단(주관식 칸이 넓게), 넘으면 2단

export interface SheetPlan {
  rowsPerColumn: number;
  pages: number[][][]; // 쪽 → 단 → 문항 순번(0부터)
}

export function planAnswerSheet(count: number): SheetPlan {
  const n = Math.max(0, Math.floor(count));
  const cols = n <= SINGLE_COLUMN_MAX ? 1 : 2;
  // 2단이면 두 단 길이를 비슷하게(한 쪽에 다 들어가면 반씩)
  const rowsPerColumn = cols === 1 ? Math.max(1, n) : Math.min(rowsPerPage, Math.ceil(n / 2));
  const perPage = rowsPerColumn * cols;
  const pages: number[][][] = [];
  for (let start = 0; start < n || pages.length === 0; start += perPage) {
    const columns: number[][] = [];
    for (let c = 0; c < cols; c++) {
      const from = start + c * rowsPerColumn;
      const col: number[] = [];
      for (let i = from; i < Math.min(n, from + rowsPerColumn); i++) col.push(i);
      columns.push(col);
    }
    pages.push(columns);
    if (n === 0) break;
  }
  return { rowsPerColumn, pages };
}

export const SHEET_LIMITS = { rowsPerPage, perPage: rowsPerPage * 2 };
