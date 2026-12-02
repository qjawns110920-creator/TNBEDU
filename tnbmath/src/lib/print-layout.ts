// 시험지형 2단 배치(순수 함수): 문제를 왼쪽 단 → 오른쪽 단 → 다음 쪽 순서로 채운다.
// 문제는 단이나 쪽 경계에서 나누지 않는다. 자리가 모자라면 통째로 다음 단으로 넘긴다.

export interface PackedPage {
  columns: number[][]; // 단마다 문제 순번(0부터)
}

export interface PackResult {
  pages: PackedPage[];
  tooTall: number[]; // 한 단보다 긴 문제(혼자 한 단을 쓰고 넘친다)
}

/**
 * @param heights 문제마다 높이(mm)
 * @param columnHeight 한 단의 높이(mm)
 * @param gap 문제 사이 여백(mm, 풀이 공간)
 * @param firstPageColumnHeight 첫 쪽 단 높이(머리말이 커서 더 짧다). 없으면 columnHeight
 * @param columnsPerPage 한 쪽의 단 수(기본 2)
 */
export function packColumns(
  heights: number[],
  columnHeight: number,
  gap: number,
  firstPageColumnHeight = columnHeight,
  columnsPerPage = 2
): PackResult {
  const pages: PackedPage[] = [];
  const tooTall: number[] = [];
  if (heights.length === 0) return { pages, tooTall };

  let page: PackedPage = { columns: [[]] };
  pages.push(page);
  let used = 0;
  const cap = () => (pages.length === 1 ? firstPageColumnHeight : columnHeight);

  const nextColumn = () => {
    if (page.columns.length < columnsPerPage) {
      page.columns.push([]);
    } else {
      page = { columns: [[]] };
      pages.push(page);
    }
    used = 0;
  };

  heights.forEach((h, i) => {
    const col = page.columns[page.columns.length - 1];
    // 단이 비어 있지 않으면 앞 문제와의 여백도 들어가야 한다
    const need = col.length === 0 ? h : gap + h;
    if (col.length > 0 && used + need > cap()) {
      nextColumn();
    }
    const cur = page.columns[page.columns.length - 1];
    if (h > cap()) tooTall.push(i);
    used += cur.length === 0 ? h : gap + h;
    cur.push(i);
  });
  return { pages, tooTall };
}
