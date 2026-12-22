// 운영 DB(Turso/libSQL)는 한 번에 넘길 수 있는 값 개수가 작다. `id in [수천 개]`로 물으면
// "The query parameter limit supported by your database is exceeded"(P2029)로 실패한다(2026-12-22 교재 1064문제에서 실제로 남).
// 많은 id로 물을 때는 이 함수로 나눠 묻는다.
export const IN_BATCH = 400;

export function batches<T>(items: T[], size = IN_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// ids를 나눠 차례로 묻고 결과를 합친다(빈 목록이면 묻지 않는다)
export async function findInBatches<R>(ids: string[], query: (chunk: string[]) => Promise<R[]>, size = IN_BATCH): Promise<R[]> {
  const out: R[] = [];
  for (const chunk of batches([...new Set(ids)], size)) out.push(...(await query(chunk)));
  return out;
}
