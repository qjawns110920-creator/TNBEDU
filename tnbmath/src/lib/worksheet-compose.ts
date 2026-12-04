// 학습지 구성 규칙(순수 함수: 서버·화면 공용, 테스트 대상)

import { DIFFICULTIES, normalizeDifficulty, type Difficulty } from "@/lib/difficulty";
export { DIFFICULTIES, type Difficulty };

export interface PickCandidate {
  id: string;
  difficulty: string | null;
  dupKey: string | null;
}

export interface PickOptions {
  count: number; // 난이도 비율이 없을 때 고를 문항 수
  ratio?: Partial<Record<Difficulty, number>>; // 난이도별 문항 수(있으면 count 대신 이 합계)
  excludeIds?: string[]; // 이미 담은 문제
  excludeKeys?: string[]; // 이미 담은 문제의 비교 글자(같은 문제가 두 번 들어가지 않게)
}

export interface PickResult {
  ids: string[];
  // 모자란 문항 수(조건에 맞는 문제가 부족할 때). 난이도별 또는 전체("전체")
  shortage: Partial<Record<Difficulty | "전체", number>>;
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 조건에 맞는 후보에서 문제를 고른다. 같은 문제(비교 글자가 같은 것)는 한 번만.
export function pickProblems(candidates: PickCandidate[], opts: PickOptions, rand: () => number = Math.random): PickResult {
  const excludeIds = new Set(opts.excludeIds ?? []);
  const usedKeys = new Set((opts.excludeKeys ?? []).filter(Boolean));
  const pool = shuffle(
    candidates.filter((c) => !excludeIds.has(c.id)),
    rand
  );
  const ids: string[] = [];
  const shortage: PickResult["shortage"] = {};

  const take = (list: PickCandidate[], n: number): number => {
    let got = 0;
    for (const c of list) {
      if (got >= n) break;
      if (ids.includes(c.id)) continue;
      if (c.dupKey && usedKeys.has(c.dupKey)) continue;
      ids.push(c.id);
      if (c.dupKey) usedKeys.add(c.dupKey);
      got++;
    }
    return got;
  };

  const ratio = opts.ratio ?? {};
  const ratioTotal = DIFFICULTIES.reduce((s, d) => s + Math.max(0, Math.floor(ratio[d] ?? 0)), 0);
  if (ratioTotal > 0) {
    // 쉬운 것부터 차례로(학습지 순서도 쉬운 문제가 앞에 오도록)
    for (const d of DIFFICULTIES) {
      const want = Math.max(0, Math.floor(ratio[d] ?? 0));
      if (want === 0) continue;
      const got = take(pool.filter((c) => normalizeDifficulty(c.difficulty) === d), want);
      if (got < want) shortage[d] = want - got;
    }
  } else {
    const want = Math.max(0, Math.floor(opts.count));
    const got = take(pool, want);
    if (got < want) shortage["전체"] = want - got;
  }
  return { ids, shortage };
}

export interface SimilarTarget {
  id: string;
  typeCode: string | null;
  unit: string | null;
  difficulty: string | null;
  grade: string | null;
  dupKey: string | null;
  variantOfId?: string | null; // AI 변형 문제면 원본 id
}

// 같은 원본에서 나온 문제인지(원본↔변형, 변형끼리)
export function sameFamily(t: SimilarTarget, c: SimilarTarget): boolean {
  return c.variantOfId === t.id || (!!t.variantOfId && (t.variantOfId === c.id || t.variantOfId === c.variantOfId));
}

// 비슷한 정도 점수: 같은 유형 > 같은 단원 > 같은 난이도 > 같은 학년. 0이면 비슷하지 않음
export function similarScore(t: SimilarTarget, c: SimilarTarget): number {
  if (c.id === t.id) return 0;
  if (t.dupKey && c.dupKey === t.dupKey) return 0; // 같은 문제는 "비슷한 문제"가 아니다
  // 이 문제의 AI 변형(또는 원본·형제 변형)이 가장 비슷하다
  if (sameFamily(t, c)) return 100 + (t.difficulty && normalizeDifficulty(c.difficulty) === normalizeDifficulty(t.difficulty) ? 2 : 0);
  let s = 0;
  if (t.typeCode && c.typeCode === t.typeCode) s += 8;
  else if (t.typeCode && c.typeCode && c.typeCode.split("-").slice(0, 3).join("-") === t.typeCode.split("-").slice(0, 3).join("-")) s += 4; // 같은 소단원
  if (t.unit && c.unit === t.unit) s += 3;
  if (s === 0) return 0; // 유형·단원이 하나도 안 맞으면 비슷하지 않다
  if (t.difficulty && normalizeDifficulty(c.difficulty) === normalizeDifficulty(t.difficulty)) s += 2;
  if (t.grade && c.grade === t.grade) s += 1;
  return s;
}

export function rankSimilar<T extends SimilarTarget>(target: SimilarTarget, candidates: T[], excludeIds: string[] = [], limit = 10): T[] {
  const ex = new Set(excludeIds);
  return candidates
    .filter((c) => !ex.has(c.id))
    .map((c) => ({ c, s: similarScore(target, c) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.c);
}

// 총점을 문항 수로 나눠 정수 배점으로(남는 점수는 뒤쪽 문항에 1점씩: 뒤가 보통 어려운 문제)
export function distributePoints(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i >= n - extra ? 1 : 0));
}
