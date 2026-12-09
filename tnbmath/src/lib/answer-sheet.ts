// 학습지 답안지(학생이 답만 표시하는 종이) 배치 규칙(순수 함수). 그리기는 app/worksheets/[id]/print.
// - 객관식: ①~⑤ 동그라미(표시용), 주관식: 빈 칸
// - 문항이 적으면 A4 한 장에 2부(위·아래, 가운데 자르는 선), 많으면 1부. 아주 많으면 다음 쪽으로 이어짐
// - 한 부 안에서는 2단(문항이 적으면 1단)

export const SHEET_PAGE_H_MM = 273; // 쓰는 면 높이(학습지 인쇄와 같음)
export const SHEET_HEAD_MM = 26; // 한 부 머리(제목·이름·날짜·점수)
export const SHEET_ROW_MM = 9; // 한 줄 높이
export const SHEET_CUT_MM = 10; // 2부일 때 가운데 자르는 선 자리
export const SHEET_FOOT_MM = 6;

const halfRows = Math.floor(((SHEET_PAGE_H_MM - SHEET_CUT_MM) / 2 - SHEET_HEAD_MM) / SHEET_ROW_MM); // 반쪽 한 단 줄 수
const fullRows = Math.floor((SHEET_PAGE_H_MM - SHEET_HEAD_MM - SHEET_FOOT_MM) / SHEET_ROW_MM); // 한 쪽 한 단 줄 수

export const SINGLE_COLUMN_MAX = 8; // 이보다 많으면 2단

export interface SheetPlan {
  perPage: 1 | 2; // 종이 한 장에 몇 부
  rowsPerColumn: number;
  pages: number[][][]; // 한 부의 쪽 → 단 → 문항 순번(0부터)
}

export function planAnswerSheet(count: number): SheetPlan {
  const n = Math.max(0, Math.floor(count));
  const cols = n <= SINGLE_COLUMN_MAX ? 1 : 2;
  const perPage: 1 | 2 = n <= halfRows * 2 ? 2 : 1;
  const cap = perPage === 2 ? halfRows : fullRows;
  // 2단이면 두 단 길이를 비슷하게(한 쪽에 다 들어가면 반씩)
  const rowsPerColumn = cols === 1 ? Math.max(1, n) : Math.min(cap, Math.ceil(n / 2));
  const perSheetPage = rowsPerColumn * cols;
  const pages: number[][][] = [];
  for (let start = 0; start < n || pages.length === 0; start += perSheetPage) {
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
  return { perPage, rowsPerColumn, pages };
}

export const SHEET_LIMITS = { halfRows, fullRows };
