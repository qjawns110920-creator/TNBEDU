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

// 'AI로 정답 채우기'를 끝까지 돌린다(서버가 한 번에 5문제씩 두 번 풀어 비교)
export interface AutoAnswerResult {
  filled: number;
  failed: number; // 두 풀이가 달라 비워 둔 문제
  figure: number; // 그림이 있어 건너뛴 문제
  answers: Record<string, string>; // 채운 문제 id → 정답
}
export async function runAutoAnswer(opts: { ids?: string[]; onProgress?: (done: number, left: number) => void } = {}): Promise<AutoAnswerResult> {
  let filled = 0;
  let figure = 0;
  const answers: Record<string, string> = {};
  const skipIds: string[] = [];
  for (let round = 0; round < 400; round++) {
    const res = await fetch("/api/math-problems/auto-answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: opts.ids, skipIds }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "정답 채우기에 실패했어요.");
    filled += d.filled ?? 0;
    Object.assign(answers, d.answers ?? {});
    figure = (d.figureIds ?? []).length;
    const tried = [...(d.failedIds ?? [])];
    skipIds.push(...tried);
    opts.onProgress?.(filled, d.left ?? 0);
    if (!d.left || (!d.filled && !tried.length)) break;
  }
  return { filled, failed: skipIds.length, figure, answers };
}
