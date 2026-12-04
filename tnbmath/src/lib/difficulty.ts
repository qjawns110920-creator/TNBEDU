// 난이도 5단계(2026-12-04 원장님 결정): 하 · 중하 · 중 · 상 · 최상
// 예전 4단계의 "킬러"는 DB를 고치지 않고 앱이 "최상"으로 읽는다(원장님 결정). 고치기로 저장하면 그때 "최상"이 된다.
// 브라우저·서버 공용 순수 함수.

export const DIFFICULTIES = ["하", "중하", "중", "상", "최상"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

const LEGACY: Record<string, Difficulty> = { 킬러: "최상" };

// 저장된 값 → 5단계 중 하나(모르는 값·빈 값은 null)
export function normalizeDifficulty(v: string | null | undefined): Difficulty | null {
  const s = v?.trim();
  if (!s) return null;
  if ((DIFFICULTIES as readonly string[]).includes(s)) return s as Difficulty;
  return LEGACY[s] ?? null;
}

export function isDifficulty(v: unknown): v is Difficulty {
  return typeof v === "string" && (DIFFICULTIES as readonly string[]).includes(v);
}

// 쉬운 순서(모르는 값은 맨 뒤)
export function difficultyRank(v: string | null | undefined): number {
  const d = normalizeDifficulty(v);
  return d ? DIFFICULTIES.indexOf(d) : 99;
}

// DB에서 이 난이도의 문제를 찾는 조건(최상은 예전 "킬러"도 함께)
export function difficultyWhere(d: Difficulty): string | { in: string[] } {
  const olds = Object.entries(LEGACY).filter(([, v]) => v === d).map(([k]) => k);
  return olds.length ? { in: [d, ...olds] } : d;
}

// 화면에 보일 이름(예전 "킬러" → "최상", 모르는 값은 그대로)
export function difficultyLabelOf(v: string | null | undefined): string {
  return normalizeDifficulty(v) ?? v ?? "";
}
