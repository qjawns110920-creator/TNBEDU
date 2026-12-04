// 화면에서 'AI로 유형 붙이기'를 끝까지 돌린다(서버가 한 번에 20문제씩 처리)
export interface AutoTypeResult {
  updated: number;
  failed: number;
}
export async function runAutoType(opts: { ids?: string[]; onProgress?: (done: number, left: number) => void } = {}): Promise<AutoTypeResult> {
  let updated = 0;
  const skipIds: string[] = [];
  for (let round = 0; round < 200; round++) {
    const res = await fetch("/api/math-problems/auto-type", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: opts.ids, skipIds }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "유형 붙이기에 실패했어요.");
    updated += d.updated ?? 0;
    skipIds.push(...(d.failedIds ?? []));
    opts.onProgress?.(updated, d.left ?? 0);
    if (!d.left || (!d.updated && !(d.failedIds ?? []).length)) break;
  }
  return { updated, failed: skipIds.length };
}
