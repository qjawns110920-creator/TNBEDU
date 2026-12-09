// 쌍둥이 문제 판별(순수 함수). 쌍둥이 = 글은 같고 숫자만 다른 문제(원장님 결정 2026-12-09: 자동 + AI 변형).
// - AI 변형(원본·형제)은 쌍둥이
// - 비교용 글자(dupKey)에서 숫자를 #로 바꾼 "틀"이 같고 숫자가 다르면 쌍둥이
// - 글이 완전히 같으면 보통 같은 문제지만, 둘 다 그림 문제이고 그림이 다르면 쌍둥이(숫자가 그림에만 있는 경우)
// - 숫자까지 같은데 글만 조금 다르면 같은 문제를 다르게 옮긴 것이라 쌍둥이가 아니다
import { numbersIn, similarity } from "@/lib/math-duplicate";
import { normalizeDifficulty } from "@/lib/difficulty";
import { sameFamily, similarScore, type SimilarTarget } from "@/lib/worksheet-compose";

// 숫자를 #로 바꾸고, 숫자 뒤 조사(12와/20과, 3은/4는)와 문장 끝(구하시오/구하여라)을 한 모양으로 맞춘다.
// 숫자가 바뀌면 받침에 따라 조사가 바뀌어서, 맞추지 않으면 진짜 쌍둥이가 0.87쯤으로 떨어진다(2026-12-09 실측).
export function twinKey(dupKey: string): string {
  return dupKey
    .replace(/\d+(?:\.\d+)?/g, "#")
    .replace(/#(와|과)/g, "#와")
    .replace(/#(은|는)/g, "#은")
    .replace(/#(이|가)/g, "#이")
    .replace(/#(을|를)/g, "#을")
    .replace(/#(으로|로)/g, "#로")
    .replace(/(구하시오|구하여라|구하라|구해라|구하세요|구하면\?)$/, "구하시오")
    .replace(/(고르시오|골라라|고르면\?)$/, "고르시오");
}

// 틀이 이 정도 이상 비슷하면 같은 틀로 본다. 실측(2026-12-09): 진짜 쌍둥이는 맞춘 뒤 0.92~1,
// 같은 유형의 다른 문제(기울기↔y절편, 최대공약수↔최소공배수, x+y+z↔x−y)는 0.73~0.78
export const TWIN_THRESHOLD = 0.9;
const SHORT_KEY = 20; // 이보다 짧은 틀은 완전히 같을 때만

export interface TwinTarget extends SimilarTarget {
  figureImageId?: string | null;
}

export function isTwin(t: TwinTarget, c: TwinTarget): boolean {
  if (c.id === t.id) return false;
  if (sameFamily(t, c)) return true;
  if (!t.dupKey || !c.dupKey) return false;
  if (t.dupKey === c.dupKey) return !!t.figureImageId && !!c.figureImageId && t.figureImageId !== c.figureImageId;
  if (numbersIn(t.dupKey) === numbersIn(c.dupKey)) return false;
  const a = twinKey(t.dupKey);
  const b = twinKey(c.dupKey);
  if (a === b) return true;
  if (Math.min(a.length, b.length) < SHORT_KEY) return false;
  return similarity(a, b) >= TWIN_THRESHOLD;
}

export interface TwinPanel<T> {
  twins: T[];
  similar: T[];
  moreSimilar: boolean; // 유사 문제가 더 있는지('더 불러오기')
}

// 담은 문제 하나의 쌍둥이·유사 목록. difficulty를 주면 그 난이도만. excludeIds(이미 담은 문제)는 뺀다.
// 쌍둥이는 같은 난이도 → AI 변형 순. 유사는 같은 유형(유형 코드가 똑같은 문제)과 AI 변형만, 같은 난이도 먼저.
export function twinPanel<T extends TwinTarget>(
  target: TwinTarget,
  candidates: T[],
  opts: { excludeIds?: string[]; difficulty?: string | null; similarLimit?: number } = {}
): TwinPanel<T> {
  const ex = new Set([target.id, ...(opts.excludeIds ?? [])]);
  const diff = opts.difficulty ? normalizeDifficulty(opts.difficulty) : null;
  const pool = candidates.filter((c) => !ex.has(c.id) && (!diff || normalizeDifficulty(c.difficulty) === diff));
  const td = normalizeDifficulty(target.difficulty);
  const twins = pool
    .filter((c) => isTwin(target, c))
    .map((c) => ({ c, s: (normalizeDifficulty(c.difficulty) === td ? 2 : 0) + (sameFamily(target, c) ? 1 : 0) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);
  const twinIds = new Set(twins.map((c) => c.id));
  const ranked = pool
    .filter((c) => !twinIds.has(c.id) && ((!!target.typeCode && c.typeCode === target.typeCode) || sameFamily(target, c)))
    .map((c) => ({ c, s: similarScore(target, c) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);
  const limit = opts.similarLimit ?? 10;
  return { twins, similar: ranked.slice(0, limit), moreSimilar: ranked.length > limit };
}

// 학습지 전체를 쌍둥이로: 문제마다 첫 쌍둥이(같은 난이도 우선)로 바꾼다. 한 쌍둥이를 두 번 쓰지 않는다.
export function swapAllToTwins<T extends TwinTarget>(targets: TwinTarget[], candidates: T[]): { picks: (T | null)[]; missing: number[] } {
  const used = new Set(targets.map((t) => t.id));
  const picks: (T | null)[] = [];
  const missing: number[] = [];
  targets.forEach((t, i) => {
    const { twins } = twinPanel(t, candidates, { excludeIds: [...used], similarLimit: 0 });
    const pick = twins[0] ?? null;
    if (pick) used.add(pick.id);
    else missing.push(i);
    picks.push(pick);
  });
  return { picks, missing };
}
